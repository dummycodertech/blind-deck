import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import {
  MAX_MESSAGE_BYTES,
  type ServerMessage,
} from "../../../src/protocol/messages.ts";
import { createGeneratePackService } from "../generatePack.ts";
import {
  createRoomServer,
  resolveClientIp,
  type RunningRoomServer,
} from "../server.ts";

// >>> HELPERS
const servers: RunningRoomServer[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    if (server !== undefined) {
      await server.close();
    }
  }
});

interface WsHarness {
  ws: WebSocket;
  messages: ServerMessage[];
  waitFor: (predicate: (msg: ServerMessage) => boolean, timeoutMs?: number) => Promise<ServerMessage>;
  sendJson: (payload: unknown) => void;
  close: () => Promise<void>;
}

async function connectClient(url: string, origin?: string): Promise<WsHarness> {
  const ws = new WebSocket(url, origin !== undefined ? { headers: { Origin: origin } } : undefined);
  const messages: ServerMessage[] = [];
  const waiters: Array<{ predicate: (msg: ServerMessage) => boolean; resolve: (msg: ServerMessage) => void }> = [];

  ws.on("message", (data) => {
    const parsed = JSON.parse(data.toString("utf8")) as ServerMessage;
    messages.push(parsed);
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      const w = waiters[i]!; // loop bounds
      if (w.predicate(parsed)) {
        waiters.splice(i, 1);
        w.resolve(parsed);
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });

  return {
    ws,
    messages,
    waitFor(predicate, timeoutMs = 4_000) {
      const existing = messages.find(predicate);
      if (existing !== undefined) {
        return Promise.resolve(existing);
      }
      return new Promise<ServerMessage>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Timed out waiting for message (saw ${messages.map((m) => m.type).join(",")})`));
        }, timeoutMs);
        waiters.push({
          predicate,
          resolve: (msg) => {
            clearTimeout(timer);
            resolve(msg);
          },
        });
      });
    },
    sendJson(payload: unknown) {
      ws.send(JSON.stringify(payload));
    },
    async close() {
      if (ws.readyState === WebSocket.CLOSED) return;
      await new Promise<void>((resolve) => {
        ws.once("close", () => resolve());
        ws.close();
      });
    },
  };
}

// >>> CONFIG AND PROXY IP TESTS
describe("Node server config and proxy IP resolution", () => {
  it("fails closed in production when ALLOWED_ORIGINS is unset", async () => {
    await expect(
      createRoomServer({ port: 0, nodeEnv: "production", allowedOrigins: [] }),
    ).rejects.toThrow("ALLOWED_ORIGINS must be set in production");
  });

  it("resolves client IP safely behind Render proxy without trusting leftmost XFF spoofing", () => {
    const baseReq = {
      socket: { remoteAddress: "10.0.0.5" },
    };

    // Without TRUST_PROXY, ignore forwarded headers entirely.
    expect(
      resolveClientIp(
        {
          ...baseReq,
          headers: {
            "cf-connecting-ip": "203.0.113.10",
            "x-forwarded-for": "1.2.3.4, 203.0.113.10",
          },
        },
        false,
      ),
    ).toBe("10.0.0.5");

    // With TRUST_PROXY, prefer CF-Connecting-IP over client-spoofed leftmost XFF.
    expect(
      resolveClientIp(
        {
          ...baseReq,
          headers: {
            "cf-connecting-ip": "203.0.113.10",
            "x-forwarded-for": "1.2.3.4, 203.0.113.10",
          },
        },
        true,
      ),
    ).toBe("203.0.113.10");

    // Without CF-Connecting-IP, use rightmost XFF hop rather than spoofable leftmost.
    expect(
      resolveClientIp(
        {
          ...baseReq,
          headers: {
            "x-forwarded-for": "1.2.3.4, 198.51.100.7",
          },
        },
        true,
      ),
    ).toBe("198.51.100.7");
  });
});

// >>> END-TO-END HTTP + WS TESTS
describe("Node ws room server", () => {
  it("enforces Origin check on WS upgrade, /health, POST /api/rooms cap, 64 KB limit, and 10 msg/s rate limit", async () => {
    const server = await createRoomServer({
      port: 0,
      host: "127.0.0.1",
      nodeEnv: "production",
      allowedOrigins: ["https://allowed.example"],
      maxRooms: 1,
    });
    servers.push(server);

    const baseHttp = `http://127.0.0.1:${server.port}`;
    const healthRes = await fetch(`${baseHttp}/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true, rooms: 0, persistentStore: false });

    const createRes = await fetch(`${baseHttp}/api/rooms`, {
      method: "POST",
      headers: { Origin: "https://allowed.example" },
    });
    expect(createRes.status).toBe(201);
    const { code } = (await createRes.json()) as { code: string };
    expect(code).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}$/);

    // Room cap hit (maxRooms: 1).
    const capRes = await fetch(`${baseHttp}/api/rooms`, {
      method: "POST",
      headers: { Origin: "https://allowed.example" },
    });
    expect(capRes.status).toBe(503);

    // Disallowed Origin rejected with 403 before upgrade.
    await expect(
      connectClient(`ws://127.0.0.1:${server.port}/ws?code=${code}`, "https://evil.example"),
    ).rejects.toThrow(/403/);

    // Missing Origin rejected with 403 in production.
    await expect(
      connectClient(`ws://127.0.0.1:${server.port}/ws?code=${code}`),
    ).rejects.toThrow(/403/);

    // Allowed Origin connects, tests rate limit, and oversized payload closes socket.
    const client = await connectClient(
      `ws://127.0.0.1:${server.port}/ws?code=${code}`,
      "https://allowed.example",
    );
    client.sendJson({ type: "join", name: "Flooder" });
    await client.waitFor((m) => m.type === "welcome");

    for (let i = 0; i < 15; i += 1) {
      client.sendJson({ type: "ready", ready: i % 2 === 0 });
    }
    const rateLimited = await client.waitFor(
      (m) => m.type === "error" && m.code === "RATE_LIMITED",
    );
    expect(rateLimited.type).toBe("error");

    const closeCodePromise = new Promise<number>((resolve) => {
      client.ws.once("close", (closeCode) => resolve(closeCode));
    });
    client.ws.send("x".repeat(MAX_MESSAGE_BYTES + 256));
    expect(await closeCodePromise).toBe(1009);
  });

  it("lets 3 real WS clients finish a game and lets 1 disconnect and rejoin with rejoinToken", async () => {
    let nowMs = 1_000;
    const timers = {
      now: () => nowMs,
      setTimer: (_cb: () => void, _delayMs: number) => 0,
      clearTimer: (_h: unknown) => {},
    };
    const server = await createRoomServer({
      port: 0,
      host: "127.0.0.1",
      nodeEnv: "development",
      allowedOrigins: [],
      timers,
    });
    servers.push(server);

    const createRes = await fetch(`http://127.0.0.1:${server.port}/api/rooms`, {
      method: "POST",
    });
    const { code } = (await createRes.json()) as { code: string };
    const wsUrl = `ws://127.0.0.1:${server.port}/ws?code=${code}`;

    const c1 = await connectClient(wsUrl);
    const c2 = await connectClient(wsUrl);
    const c3 = await connectClient(wsUrl);

    c1.sendJson({ type: "join", name: "Alice" });
    c2.sendJson({ type: "join", name: "Bob" });
    c3.sendJson({ type: "join", name: "Carol" });

    const w1 = await c1.waitFor((m) => m.type === "welcome");
    const w2 = await c2.waitFor((m) => m.type === "welcome");
    const w3 = await c3.waitFor((m) => m.type === "welcome");
    if (w1.type !== "welcome" || w2.type !== "welcome" || w3.type !== "welcome") return;

    c1.sendJson({ type: "start" });

    // Disconnect Bob mid-countdown, rejoin with Bob's rejoinToken on a new socket.
    await c2.close();
    const c2Back = await connectClient(wsUrl);
    c2Back.sendJson({ type: "join", rejoinToken: w2.rejoinToken });
    const w2Back = await c2Back.waitFor((m) => m.type === "welcome");
    expect(w2Back).toMatchObject({
      type: "welcome",
      playerId: w2.playerId,
      rejoinToken: w2.rejoinToken,
    });

    const room = server.manager.getRoom(code);
    expect(room).not.toBeNull();
    if (room === null) return;

    // Fast-forward countdown -> collecting -> play all 10 turns via real WS actions.
    await c1.waitFor((m) => m.type === "snapshot" && m.view.phase === "countdown");
    nowMs = room.getAlarmAt()!; // countdown deadline is active
    room.triggerAlarm();
    expect(room.getState().phase).toBe("collecting");

    for (let turn = 0; turn < 10; turn += 1) {
      if (room.getState().phase === "collecting") {
        const bucket = turn < 5 ? "keep" : "cut";
        c1.sendJson({ type: "action", turn, action: { type: "place", bucket } });
        c2Back.sendJson({ type: "action", turn, action: { type: "place", bucket } });
        c3.sendJson({ type: "action", turn, action: { type: "place", bucket } });
        await c1.waitFor((m) => m.type === "snapshot" && m.view.phase === "reveal" && m.view.turn === turn);
      }
      nowMs = room.getAlarmAt()!; // reveal deadline is active
      room.triggerAlarm();
    }

    expect(room.getState().phase).toBe("showdown");
    c1.sendJson({ type: "advance" });
    await c1.waitFor((m) => m.type === "snapshot" && m.view.phase === "voting");

    c1.sendJson({ type: "vote", targetPlayerId: w2.playerId });
    c2Back.sendJson({ type: "vote", targetPlayerId: w1.playerId });
    c3.sendJson({ type: "vote", targetPlayerId: w2.playerId });

    const finalSnap = await c1.waitFor((m) => m.type === "snapshot" && m.view.phase === "results");
    if (finalSnap.type === "snapshot" && finalSnap.view.phase === "results") {
      expect(finalSnap.view.results.winnerIds).toEqual([w2.playerId]);
      expect(finalSnap.view.results.seed).toHaveLength(8);
    }

    await c1.close();
    await c2Back.close();
    await c3.close();
  });

  it("serves POST /api/generate-pack (200, cache hit, 429, 403, 503) and /api/report-pack", async () => {
    const items = [
      ...Array.from({ length: 6 }, (_, i) => ({ id: `t5-${i}`, name: `E${i}`, tier: 5 as const, tags: [] })),
      ...Array.from({ length: 8 }, (_, i) => ({ id: `t4-${i}`, name: `S${i}`, tier: 4 as const, tags: [] })),
      ...Array.from({ length: 8 }, (_, i) => ({ id: `t3-${i}`, name: `M${i}`, tier: 3 as const, tags: [] })),
      ...Array.from({ length: 4 }, (_, i) => ({ id: `t2-${i}`, name: `W${i}`, tier: 2 as const, tags: [] })),
      ...Array.from({ length: 4 }, (_, i) => ({ id: `tr-${i}`, name: `T${i}`, tier: 1 as const, sabotage: true, tags: [] })),
    ];
    let calls = 0;
    const service = createGeneratePackService({
      perIpDailyCap: 1,
      globalDailyCap: 10,
      llmClient: {
        async generatePackJson(input) {
          calls += 1;
          return JSON.stringify({
            schema: 1,
            id: input.slug,
            slug: input.slug,
            version: 1,
            title: input.topic,
            description: "Generated deck.",
            basis: "taste",
            source: "ai_cached",
            modeType: "entity_pool",
            compatibleModes: ["keep_cut"],
            items,
          });
        },
      },
    });

    const server = await createRoomServer({
      port: 0,
      host: "127.0.0.1",
      nodeEnv: "production",
      allowedOrigins: ["https://app.example"],
      generatePackService: service,
    });
    servers.push(server);

    const baseHttp = `http://127.0.0.1:${server.port}`;

    // Blocked origin rejected.
    const badOrigin = await fetch(`${baseHttp}/api/generate-pack`, {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Pizza", modeType: "entity_pool" }),
    });
    expect(badOrigin.status).toBe(403);

    // Valid call generates and caches.
    const first = await fetch(`${baseHttp}/api/generate-pack`, {
      method: "POST",
      headers: { Origin: "https://app.example", "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Pizza Styles", modeType: "entity_pool" }),
    });
    expect(first.status).toBe(200);
    const firstJson = (await first.json()) as { pack: { source: string }; cached: boolean };
    expect(firstJson.pack.source).toBe("ai_cached");
    expect(firstJson.cached).toBe(false);
    expect(calls).toBe(1);

    // Repeat returns cache hit without calling LLM.
    const hit = await fetch(`${baseHttp}/api/generate-pack`, {
      method: "POST",
      headers: { Origin: "https://app.example", "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Pizza Styles", modeType: "entity_pool" }),
    });
    expect(hit.status).toBe(200);
    expect(((await hit.json()) as { cached: boolean }).cached).toBe(true);
    expect(calls).toBe(1);

    // Second unique topic hits per-IP cap (1) -> 429 "Try a ready-made pack".
    const capped = await fetch(`${baseHttp}/api/generate-pack`, {
      method: "POST",
      headers: { Origin: "https://app.example", "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Coffee Drinks", modeType: "entity_pool" }),
    });
    expect(capped.status).toBe(429);
    expect(((await capped.json()) as { message: string }).message).toBe("Try a ready-made pack");

    // Report endpoint accepts valid non-PII report.
    const reportRes = await fetch(`${baseHttp}/api/report-pack`, {
      method: "POST",
      headers: { Origin: "https://app.example", "Content-Type": "application/json" },
      body: JSON.stringify({ slug: "pizza-styles", reason: "Funny duplicate" }),
    });
    expect(reportRes.status).toBe(200);
    expect(await reportRes.json()).toEqual({ ok: true, slug: "pizza-styles", count: 1 });

    // Unconfigured server returns 503 cleanly.
    const unconfServer = await createRoomServer({
      port: 0,
      host: "127.0.0.1",
      nodeEnv: "development",
      allowedOrigins: [],
      generatePackService: createGeneratePackService({ llmClient: null }),
    });
    servers.push(unconfServer);
    const res503 = await fetch(`http://127.0.0.1:${unconfServer.port}/api/generate-pack`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: "Tea", modeType: "entity_pool" }),
    });
    expect(res503.status).toBe(503);

    // Store outage returns 503 cleanly instead of an unhandled rejection.
    const failingStoreServer = await createRoomServer({
      port: 0,
      host: "127.0.0.1",
      nodeEnv: "development",
      allowedOrigins: [],
      generatePackService: {
        generate: async () => {
          throw new Error("Upstash down");
        },
        report: () => ({ ok: true, slug: "x", count: 1 }),
        getReportCount: () => 0,
      },
    });
    servers.push(failingStoreServer);
    const storeErrRes = await fetch(
      `http://127.0.0.1:${failingStoreServer.port}/api/generate-pack`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: "Tea", modeType: "entity_pool" }),
      },
    );
    expect(storeErrRes.status).toBe(503);
    expect(((await storeErrRes.json()) as { code: string }).code).toBe("STORE_UNAVAILABLE");
  });
});
