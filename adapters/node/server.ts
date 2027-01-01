import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import {
  MAX_MESSAGES_PER_SECOND,
  MAX_MESSAGE_BYTES,
  RoomCodeSchema,
  type ServerMessage,
} from "../../src/protocol/messages.ts";
import type { RoomConfig } from "../../src/room-core/types.ts";
import type { RoomHostTimers } from "../../src/adapters/host/roomHost.ts";
import {
  createGeneratePackService,
  DEFAULT_GLOBAL_DAILY_CAP,
  type GeneratePackService,
} from "./generatePack.ts";
import { createLlmClientFromEnv } from "./llmClient.ts";
import { createServerPackStore } from "./packStore.ts";
import { createRateLimiter } from "./rateLimit.ts";
import { createRoomManager } from "./roomManager.ts";
import { createPackStoresFromEnv } from "./upstashStore.ts";

// >>> SERVER OPTIONS
export interface RoomServerOptions {
  port?: number;
  host?: string;
  nodeEnv?: string;
  allowedOrigins?: string[];
  trustProxy?: boolean;
  packsDir?: string;
  heartbeatMs?: number;
  maxRooms?: number;
  timers?: RoomHostTimers<unknown>;
  generatePackService?: GeneratePackService;
}

export interface RunningRoomServer {
  readonly port: number;
  readonly host: string;
  readonly manager: ReturnType<typeof createRoomManager>;
  close: () => Promise<void>;
}

// >>> CONFIG HELPERS
export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === "") {
    return [];
  }
  return raw
    .split(",")
    .map((entry) => entry.trim().replace(/\/+$/, ""))
    .filter((entry) => entry.length > 0);
}

export function isOriginAllowed(
  originHeader: string | undefined,
  allowedOrigins: readonly string[],
  isProduction: boolean,
): boolean {
  if (allowedOrigins.length === 0) {
    return !isProduction;
  }
  if (originHeader === undefined || originHeader.trim() === "") {
    return false;
  }
  const normalized = originHeader.trim().replace(/\/+$/, "");
  return allowedOrigins.includes(normalized);
}

export function resolveClientIp(
  req: Pick<IncomingMessage, "headers" | "socket">,
  trustProxy: boolean,
): string {
  if (trustProxy) {
    const cfIp = req.headers["cf-connecting-ip"];
    if (typeof cfIp === "string" && cfIp.trim().length > 0) {
      return cfIp.trim();
    }
    const xff = req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.trim().length > 0) {
      // Take the rightmost hop appended by the proxy (avoids leftmost client spoofing).
      const parts = xff
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
      const rightmost = parts[parts.length - 1];
      if (rightmost !== undefined) {
        return rightmost;
      }
    }
  }
  return req.socket.remoteAddress ?? "unknown";
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  originHeader: string | undefined,
  allowedOrigins: readonly string[],
  isProduction: boolean,
): void {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  if (originHeader !== undefined && isOriginAllowed(originHeader, allowedOrigins, isProduction)) {
    headers["Access-Control-Allow-Origin"] = originHeader;
    headers["Vary"] = "Origin";
  } else if (!isProduction && allowedOrigins.length === 0) {
    headers["Access-Control-Allow-Origin"] = "*";
  }

  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(body));
}

function rejectUpgrade(socket: { write: (s: string) => void; destroy: () => void }, statusLine: string): void {
  socket.write(`HTTP/1.1 ${statusLine}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

function readJsonBody(
  req: IncomingMessage,
  maxBytes: number,
): Promise<{ ok: true; data: unknown } | { ok: false; status: 400 | 413; message: string }> {
  return new Promise((resolveBody) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    req.on("data", (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        resolveBody({ ok: false, status: 413, message: `Body exceeds ${maxBytes} byte limit` });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolveBody({ ok: true, data: JSON.parse(text) as unknown });
      } catch {
        resolveBody({ ok: false, status: 400, message: "Request body must be valid JSON" });
      }
    });

    req.on("error", () => {
      if (settled) return;
      settled = true;
      resolveBody({ ok: false, status: 400, message: "Could not read request body" });
    });
  });
}

// >>> SERVER FACTORY
export async function createRoomServer(
  options: RoomServerOptions = {},
): Promise<RunningRoomServer> {
  const port = options.port ?? 8787;
  const host = options.host ?? "0.0.0.0";
  const nodeEnv = options.nodeEnv ?? process.env["NODE_ENV"] ?? "development";
  const isProduction = nodeEnv === "production";
  const allowedOrigins =
    options.allowedOrigins ?? parseAllowedOrigins(process.env["ALLOWED_ORIGINS"]);
  const trustProxy = options.trustProxy ?? process.env["TRUST_PROXY"] === "1";
  const heartbeatMs = options.heartbeatMs ?? 10_000;

  // Fail closed in production if ALLOWED_ORIGINS is not explicitly configured.
  if (isProduction && allowedOrigins.length === 0) {
    throw new Error(
      "ALLOWED_ORIGINS must be set in production to restrict CORS and WebSocket upgrades.",
    );
  }

  const packStore = createServerPackStore(options.packsDir);
  const manager = createRoomManager({
    loadPack: (slug) => packStore.loadEntityPack(slug),
    loadAnyPack: (slug) => packStore.loadAnyPack(slug),
    ...(options.maxRooms !== undefined ? { maxRooms: options.maxRooms } : {}),
    ...(options.timers !== undefined ? { timers: options.timers } : {}),
    getDefaultConfig: async (): Promise<RoomConfig> => {
      const index = await packStore.loadIndex();
      const first = index.packs.find(
        (entry) =>
          entry.modeType === "entity_pool" &&
          entry.compatibleModes.includes("keep_cut"),
      );
      if (first === undefined) {
        throw new Error("No keep_cut-compatible packs found in index.json");
      }
      return {
        mode: "keep_cut",
        packSlug: first.slug,
        packTitle: first.title,
        packVersion: first.version,
        packBasis: first.basis,
        turnTimerSec: 20,
      };
    },
  });

  const connRateLimiter = createRateLimiter(MAX_MESSAGES_PER_SECOND, 1_000);
  // Higher per-IP ceiling so multiple phones sharing one Wi-Fi NAT do not throttle each other.
  const ipMessageLimiter = createRateLimiter(MAX_MESSAGES_PER_SECOND * 4, 1_000);
  const roomCreateLimiter = createRateLimiter(12, 60_000);
  const reportLimiter = createRateLimiter(20, 60_000);

  const rawGlobalCap = Number.parseInt(process.env["LLM_GLOBAL_DAILY_CAP"] ?? "", 10);
  const globalDailyCap =
    Number.isInteger(rawGlobalCap) && rawGlobalCap >= 1
      ? rawGlobalCap
      : DEFAULT_GLOBAL_DAILY_CAP;
  let persistentStore = false;
  let generatePackService: GeneratePackService;
  if (options.generatePackService !== undefined) {
    generatePackService = options.generatePackService;
  } else {
    const llmClient = createLlmClientFromEnv();
    const stores = createPackStoresFromEnv(process.env, {
      nodeEnv,
      hasLlmKey: llmClient !== null,
    });
    persistentStore = stores.persistent;
    generatePackService = createGeneratePackService({
      llmClient,
      cache: stores.cache,
      counters: stores.counters,
      globalDailyCap,
    });
  }

  const aliveSockets = new WeakMap<WebSocket, boolean>();

  const httpServer = createServer((req, res) => {
    const method = req.method ?? "GET";
    const originHeader =
      typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    const reqUrl = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    if (method === "OPTIONS") {
      if (
        originHeader !== undefined &&
        !isOriginAllowed(originHeader, allowedOrigins, isProduction)
      ) {
        sendJson(res, 403, { error: "ORIGIN_NOT_ALLOWED" }, originHeader, allowedOrigins, isProduction);
        return;
      }
      const headers: Record<string, string> = {
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      };
      if (originHeader !== undefined) {
        headers["Access-Control-Allow-Origin"] = originHeader;
        headers["Vary"] = "Origin";
      } else if (!isProduction && allowedOrigins.length === 0) {
        headers["Access-Control-Allow-Origin"] = "*";
      }
      res.writeHead(204, headers);
      res.end();
      return;
    }

    if (method === "GET" && reqUrl.pathname === "/health") {
      sendJson(
        res,
        200,
        { ok: true, rooms: manager.getRoomCount(), persistentStore },
        originHeader,
        allowedOrigins,
        isProduction,
      );
      return;
    }

    if (method === "POST" && reqUrl.pathname === "/api/rooms") {
      if (
        allowedOrigins.length > 0 &&
        originHeader !== undefined &&
        !isOriginAllowed(originHeader, allowedOrigins, isProduction)
      ) {
        sendJson(res, 403, { code: "ORIGIN_NOT_ALLOWED", message: "Origin denied" }, originHeader, allowedOrigins, isProduction);
        return;
      }

      const clientIp = resolveClientIp(req, trustProxy);
      if (!roomCreateLimiter.allow(clientIp, Date.now())) {
        sendJson(
          res,
          429,
          { code: "RATE_LIMITED", message: "Too many rooms created recently" },
          originHeader,
          allowedOrigins,
          isProduction,
        );
        return;
      }

      void manager.createRoom().then((result) => {
        if (!result.ok) {
          const status = result.code === "TOO_MANY_ROOMS" ? 503 : 500;
          sendJson(res, status, { code: result.code, message: result.message }, originHeader, allowedOrigins, isProduction);
          return;
        }
        sendJson(res, 201, { code: result.code }, originHeader, allowedOrigins, isProduction);
      });
      return;
    }

    if (method === "POST" && reqUrl.pathname === "/api/generate-pack") {
      if (
        allowedOrigins.length > 0 &&
        originHeader !== undefined &&
        !isOriginAllowed(originHeader, allowedOrigins, isProduction)
      ) {
        sendJson(res, 403, { code: "ORIGIN_NOT_ALLOWED", message: "Origin denied" }, originHeader, allowedOrigins, isProduction);
        return;
      }

      const clientIp = resolveClientIp(req, trustProxy);
      void readJsonBody(req, MAX_MESSAGE_BYTES).then(async (body) => {
        if (!body.ok) {
          sendJson(res, body.status, { code: "INVALID_BODY", message: body.message }, originHeader, allowedOrigins, isProduction);
          return;
        }
        let outcome: Awaited<ReturnType<GeneratePackService["generate"]>>;
        try {
          outcome = await generatePackService.generate(body.data, clientIp);
        } catch {
          sendJson(
            res,
            503,
            {
              code: "STORE_UNAVAILABLE",
              message: "AI pack store is temporarily unavailable.",
            },
            originHeader,
            allowedOrigins,
            isProduction,
          );
          return;
        }
        if (!outcome.ok) {
          sendJson(
            res,
            outcome.status,
            {
              code: outcome.code,
              message: outcome.message,
              ...(outcome.errors !== undefined ? { errors: outcome.errors } : {}),
            },
            originHeader,
            allowedOrigins,
            isProduction,
          );
          return;
        }
        sendJson(
          res,
          200,
          { pack: outcome.pack, cached: outcome.cached, regenerated: outcome.regenerated },
          originHeader,
          allowedOrigins,
          isProduction,
        );
      });
      return;
    }

    if (method === "POST" && reqUrl.pathname === "/api/report-pack") {
      if (
        allowedOrigins.length > 0 &&
        originHeader !== undefined &&
        !isOriginAllowed(originHeader, allowedOrigins, isProduction)
      ) {
        sendJson(res, 403, { code: "ORIGIN_NOT_ALLOWED", message: "Origin denied" }, originHeader, allowedOrigins, isProduction);
        return;
      }

      const clientIp = resolveClientIp(req, trustProxy);
      if (!reportLimiter.allow(clientIp, Date.now())) {
        sendJson(res, 429, { code: "RATE_LIMITED", message: "Too many reports" }, originHeader, allowedOrigins, isProduction);
        return;
      }

      void readJsonBody(req, MAX_MESSAGE_BYTES).then((body) => {
        if (!body.ok) {
          sendJson(res, body.status, { code: "INVALID_BODY", message: body.message }, originHeader, allowedOrigins, isProduction);
          return;
        }
        const outcome = generatePackService.report(body.data);
        if (!outcome.ok) {
          sendJson(res, outcome.status, { code: "INVALID_REQUEST", message: outcome.message }, originHeader, allowedOrigins, isProduction);
          return;
        }
        console.log(JSON.stringify({ event: "pack_reported", slug: outcome.slug, count: outcome.count }));
        sendJson(res, 200, { ok: true, slug: outcome.slug, count: outcome.count }, originHeader, allowedOrigins, isProduction);
      });
      return;
    }

    sendJson(res, 404, { code: "NOT_FOUND", message: "Endpoint not found" }, originHeader, allowedOrigins, isProduction);
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
  });

  httpServer.on("upgrade", (req, socket, head) => {
    const originHeader =
      typeof req.headers.origin === "string" ? req.headers.origin : undefined;

    if (!isOriginAllowed(originHeader, allowedOrigins, isProduction)) {
      rejectUpgrade(socket, "403 Forbidden");
      return;
    }

    const reqUrl = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    if (reqUrl.pathname !== "/ws") {
      rejectUpgrade(socket, "404 Not Found");
      return;
    }

    const rawCode = (reqUrl.searchParams.get("code") ?? "").toUpperCase();
    if (!RoomCodeSchema.safeParse(rawCode).success) {
      rejectUpgrade(socket, "400 Bad Request");
      return;
    }

    const room = manager.getRoom(rawCode);
    if (room === null) {
      rejectUpgrade(socket, "404 Not Found");
      return;
    }

    const clientIp = resolveClientIp(req, trustProxy);
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, room, clientIp);
    });
  });

  wss.on("connection", (ws: WebSocket, room: NonNullable<ReturnType<typeof manager.getRoom>>, clientIp: string) => {
    const connectionId = `ws_${randomBytes(12).toString("hex")}`;
    aliveSockets.set(ws, true);

    const sendMessage = (message: ServerMessage) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(message));
      }
    };

    manager.registerConnection(connectionId, {
      send: sendMessage,
      close: (closeCode, reason) => {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(closeCode, reason);
        }
      },
    });

    ws.on("pong", () => {
      aliveSockets.set(ws, true);
    });

    ws.on("message", (data, isBinary) => {
      if (isBinary) {
        sendMessage({
          type: "error",
          code: "INVALID_MESSAGE",
          message: "Binary messages are not supported",
        });
        return;
      }

      const now = Date.now();
      if (!connRateLimiter.allow(connectionId, now) || !ipMessageLimiter.allow(clientIp, now)) {
        sendMessage({
          type: "error",
          code: "RATE_LIMITED",
          message: "Too many messages sent. Slow down.",
        });
        return;
      }

      const raw = data.toString("utf8");
      void room.handleRawMessage(connectionId, raw);
    });

    const cleanup = () => {
      connRateLimiter.remove(connectionId);
      manager.unregisterConnection(connectionId);
      room.handleDisconnect(connectionId);
    };

    ws.on("close", cleanup);
    ws.on("error", () => {
      cleanup();
    });
  });

  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    ipMessageLimiter.prune(now);
    roomCreateLimiter.prune(now);

    for (const client of wss.clients) {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      try {
        client.ping();
      } catch {
        client.terminate();
      }
    }
  }, heartbeatMs);
  heartbeatInterval.unref();

  await new Promise<void>((resolveListen, rejectListen) => {
    httpServer.once("error", rejectListen);
    httpServer.listen(port, host, () => {
      httpServer.off("error", rejectListen);
      resolveListen();
    });
  });

  const address = httpServer.address();
  const actualPort =
    typeof address === "object" && address !== null ? address.port : port;

  return {
    port: actualPort,
    host,
    manager,
    async close(): Promise<void> {
      clearInterval(heartbeatInterval);
      manager.disposeAll();
      await new Promise<void>((resolveWss) => wss.close(() => resolveWss()));
      await new Promise<void>((resolveHttp) => httpServer.close(() => resolveHttp()));
    },
  };
}

// >>> CLI ENTRYPOINT
const entryArg = process.argv[1];
if (entryArg !== undefined && import.meta.url === pathToFileURL(resolve(entryArg)).href) {
  const port = Number.parseInt(process.env["PORT"] ?? "8787", 10);
  const host = process.env["HOST"] ?? "0.0.0.0";

  void createRoomServer({ port: Number.isNaN(port) ? 8787 : port, host })
    .then((server) => {
      console.log(`Room server listening on http://${server.host}:${server.port}`);
      const shutdown = () => {
        void server.close().then(() => process.exit(0));
      };
      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
