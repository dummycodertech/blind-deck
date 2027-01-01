import {
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
} from "../protocol/messages.ts";
import type { RoomConnectionStatus, RoomTransport } from "./transport.ts";

// >>> URL DERIVATION
export interface DerivedServerUrls {
  httpBase: string;
  wsBase: string;
}

export function deriveServerUrls(rawServerUrl: string): DerivedServerUrls {
  const trimmed = rawServerUrl.trim().replace(/\/+$/, "");
  if (trimmed.startsWith("wss://")) {
    return {
      wsBase: trimmed,
      httpBase: `https://${trimmed.slice("wss://".length)}`,
    };
  }
  if (trimmed.startsWith("ws://")) {
    return {
      wsBase: trimmed,
      httpBase: `http://${trimmed.slice("ws://".length)}`,
    };
  }
  if (trimmed.startsWith("https://")) {
    return {
      httpBase: trimmed,
      wsBase: `wss://${trimmed.slice("https://".length)}`,
    };
  }
  if (trimmed.startsWith("http://")) {
    return {
      httpBase: trimmed,
      wsBase: `ws://${trimmed.slice("http://".length)}`,
    };
  }
  return {
    httpBase: `https://${trimmed}`,
    wsBase: `wss://${trimmed}`,
  };
}

// >>> ROOM CREATION OVER HTTP
export async function createRemoteRoom(
  serverUrl: string,
  options?: {
    fetchFn?: typeof fetch;
    onWaking?: () => void;
    wakeDelayMs?: number;
  },
): Promise<string> {
  const { httpBase } = deriveServerUrls(serverUrl);
  const fetchFn = options?.fetchFn ?? fetch;
  const wakeDelayMs = options?.wakeDelayMs ?? 1_500;

  let wakeTimer: ReturnType<typeof setTimeout> | null = null;
  if (options?.onWaking !== undefined) {
    wakeTimer = setTimeout(() => {
      options.onWaking?.();
    }, wakeDelayMs);
  }

  try {
    const response = await fetchFn(`${httpBase}/api/rooms`, {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { message?: string };
        if (typeof body.message === "string" && body.message.length > 0) {
          detail = body.message;
        }
      } catch {
        // Use HTTP status fallback.
      }
      throw new Error(`Could not create room: ${detail}`);
    }
    const data = (await response.json()) as { code?: unknown };
    if (typeof data.code !== "string" || data.code.length !== 5) {
      throw new Error("Server returned an invalid room code");
    }
    return data.code;
  } finally {
    if (wakeTimer !== null) {
      clearTimeout(wakeTimer);
    }
  }
}

// >>> WEBSOCKET ABSTRACTION
export interface WebSocketLike {
  readonly readyState: number;
  send: (data: string) => void;
  close: (code?: number, reason?: string) => void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

const WS_OPEN = 1;
const INITIAL_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 8_000;
const WAKE_THRESHOLD_MS = 1_500;

export interface WsClientOptions {
  serverUrl: string;
  code: string;
  getRejoinToken?: () => string | null;
  createWebSocket?: (url: string) => WebSocketLike;
  fetchFn?: typeof fetch;
  wakeDelayMs?: number;
  setTimer?: (cb: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  listenVisibility?: (onVisible: () => void) => () => void;
  listenOnline?: (onOnline: () => void) => () => void;
}

function defaultListenVisibility(onVisible: () => void): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }
  const handler = () => {
    if (document.visibilityState === "visible") {
      onVisible();
    }
  };
  document.addEventListener("visibilitychange", handler);
  return () => document.removeEventListener("visibilitychange", handler);
}

function defaultListenOnline(onOnline: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener("online", onOnline);
  return () => window.removeEventListener("online", onOnline);
}

// >>> WEBSOCKET CLIENT TRANSPORT
export function createWsRoomTransport(options: WsClientOptions): RoomTransport {
  const { httpBase, wsBase } = deriveServerUrls(options.serverUrl);
  const fetchFn = options.fetchFn ?? fetch;
  const createWebSocket =
    options.createWebSocket ?? ((url: string) => new WebSocket(url) as unknown as WebSocketLike);
  const setTimer = options.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
  const clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  const listenVisibility = options.listenVisibility ?? defaultListenVisibility;
  const listenOnline = options.listenOnline ?? defaultListenOnline;
  const wakeDelayMs = options.wakeDelayMs ?? WAKE_THRESHOLD_MS;

  const messageHandlers = new Set<(message: ServerMessage) => void>();
  const statusHandlers = new Set<(status: RoomConnectionStatus) => void>();

  let socket: WebSocketLike | null = null;
  let intentionalClose = false;
  let started = false;
  let backoffMs = INITIAL_BACKOFF_MS;
  let reconnectTimer: unknown | null = null;
  let wakeTimer: unknown | null = null;
  let unsubVisibility: (() => void) | null = null;
  let unsubOnline: (() => void) | null = null;
  let connectAttempt = 0;

  const emitStatus = (status: RoomConnectionStatus) => {
    for (const handler of statusHandlers) {
      handler(status);
    }
  };

  const emitMessage = (message: ServerMessage) => {
    for (const handler of messageHandlers) {
      handler(message);
    }
  };

  const clearTimers = () => {
    if (reconnectTimer !== null) {
      clearTimer(reconnectTimer);
      reconnectTimer = null;
    }
    if (wakeTimer !== null) {
      clearTimer(wakeTimer);
      wakeTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (intentionalClose || reconnectTimer !== null) {
      return;
    }
    emitStatus("reconnecting");
    const delay = backoffMs;
    backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2);
    reconnectTimer = setTimer(() => {
      reconnectTimer = null;
      void openConnection(false);
    }, delay);
  };

  async function openConnection(pingHealth: boolean): Promise<void> {
    if (intentionalClose) {
      return;
    }
    const attempt = ++connectAttempt;
    clearTimers();

    if (pingHealth) {
      emitStatus("connecting");
      wakeTimer = setTimer(() => {
        wakeTimer = null;
        if (attempt === connectAttempt && !intentionalClose) {
          emitStatus("waking");
        }
      }, wakeDelayMs);

      try {
        await fetchFn(`${httpBase}/health`, { method: "GET" });
      } catch {
        // Proceed to WS attempt or let reconnect handle temporary outage.
      } finally {
        if (wakeTimer !== null) {
          clearTimer(wakeTimer);
          wakeTimer = null;
        }
      }
    }

    if (intentionalClose || attempt !== connectAttempt) {
      return;
    }

    const wsUrl = `${wsBase}/ws?code=${encodeURIComponent(options.code.toUpperCase())}`;
    const ws = createWebSocket(wsUrl);
    socket = ws;

    ws.onopen = () => {
      if (socket !== ws || intentionalClose) {
        return;
      }
      backoffMs = INITIAL_BACKOFF_MS;
      emitStatus("connected");
      const token = options.getRejoinToken?.() ?? null;
      if (token !== null && token.length > 0) {
        ws.send(JSON.stringify({ type: "join", rejoinToken: token }));
      }
    };

    ws.onmessage = (event) => {
      if (socket !== ws || typeof event.data !== "string") {
        return;
      }
      const parsed = parseServerMessage(event.data);
      if (parsed.ok) {
        emitMessage(parsed.message);
      }
    };

    ws.onerror = () => {
      // Close event handles reconnect scheduling cleanly.
    };

    ws.onclose = () => {
      if (socket !== ws) {
        return;
      }
      socket = null;
      if (intentionalClose) {
        emitStatus("closed");
      } else {
        scheduleReconnect();
      }
    };
  }

  const reconnectNow = () => {
    if (!started || intentionalClose) {
      return;
    }
    if (socket !== null && socket.readyState === WS_OPEN) {
      return;
    }
    clearTimers();
    backoffMs = INITIAL_BACKOFF_MS;
    if (socket !== null) {
      const old = socket;
      socket = null;
      try {
        old.close();
      } catch {
        // Ignore close error on dead socket.
      }
    }
    void openConnection(false);
  };

  return {
    connect: () => {
      if (started) {
        return;
      }
      started = true;
      intentionalClose = false;
      unsubVisibility = listenVisibility(reconnectNow);
      unsubOnline = listenOnline(reconnectNow);
      void openConnection(true);
    },
    send: (message: ClientMessage) => {
      if (socket === null || socket.readyState !== WS_OPEN) {
        return;
      }
      socket.send(JSON.stringify(message));
    },
    disconnect: () => {
      intentionalClose = true;
      started = false;
      connectAttempt += 1;
      clearTimers();
      unsubVisibility?.();
      unsubVisibility = null;
      unsubOnline?.();
      unsubOnline = null;
      if (socket !== null) {
        const current = socket;
        socket = null;
        try {
          current.close(1000, "Client left");
        } catch {
          // Ignore close errors.
        }
      }
      emitStatus("closed");
    },
    onMessage: (handler) => {
      messageHandlers.add(handler);
      return () => {
        messageHandlers.delete(handler);
      };
    },
    onStatus: (handler) => {
      statusHandlers.add(handler);
      return () => {
        statusHandlers.delete(handler);
      };
    },
  };
}
