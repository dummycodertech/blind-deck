import { loadAnyPack, loadEntityPack } from "../../lib/packs.ts";
import { generateSeed } from "../../lib/seed.ts";
import {
  generateToken,
  parseClientMessage,
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
} from "../../protocol/messages.ts";
import type { RoomConfig, RoomState } from "../../room-core/types.ts";
import type { EntityPoolPack, Pack } from "../../schemas/pack.ts";
import { createRoomHost, type RoomHost, type RoomHostTimers } from "../host/roomHost.ts";
import type { RoomConnectionStatus, RoomTransport } from "../transport.ts";

// >>> CHANNEL ABSTRACTION
export interface BroadcastChannelLike {
  postMessage: (data: unknown) => void;
  addEventListener: (
    type: "message",
    listener: (event: { data: unknown }) => void,
  ) => void;
  removeEventListener: (
    type: "message",
    listener: (event: { data: unknown }) => void,
  ) => void;
  close: () => void;
}

interface LocalEnvelope {
  direction: "c2s" | "s2c";
  connectionId: string;
  event?: "disconnect";
  payload?: string;
}

const ROOM_STATE_KEY_PREFIX = "blind-deck:local-room:v1:";

function channelName(code: string): string {
  return `blind-deck-room:${code}`;
}

function defaultCreateChannel(name: string): BroadcastChannelLike {
  return new BroadcastChannel(name);
}

function defaultTimers(): RoomHostTimers<ReturnType<typeof setTimeout>> {
  return {
    now: () => Date.now(),
    setTimer: (cb, delayMs) => setTimeout(cb, delayMs),
    clearTimer: (handle) => clearTimeout(handle),
  };
}

function readStoredRoomState(code: string): RoomState | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(`${ROOM_STATE_KEY_PREFIX}${code}`);
    if (raw === null) return undefined;
    return JSON.parse(raw) as RoomState;
  } catch {
    return undefined;
  }
}

function writeStoredRoomState(state: RoomState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${ROOM_STATE_KEY_PREFIX}${state.code}`,
      JSON.stringify(state),
    );
  } catch {
    // Ignore storage errors in private mode.
  }
}

function deleteStoredRoomState(code: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${ROOM_STATE_KEY_PREFIX}${code}`);
  } catch {
    // Ignore storage errors.
  }
}

function isLocalEnvelope(data: unknown): data is LocalEnvelope {
  if (typeof data !== "object" || data === null) return false;
  const candidate = data as Record<string, unknown>;
  return (
    (candidate["direction"] === "c2s" || candidate["direction"] === "s2c") &&
    typeof candidate["connectionId"] === "string"
  );
}

// >>> LOCAL HOST SERVER (THIN WRAPPER OVER SHARED ROOMHOST)
export interface LocalRoomServer {
  readonly code: string;
  readonly host: RoomHost;
  stop: () => void;
}

export function createLocalRoomServer(options: {
  code: string;
  config: RoomConfig;
  createChannel?: (name: string) => BroadcastChannelLike;
  loadPack?: (slug: string) => Promise<EntityPoolPack>;
  loadAnyPack?: (slug: string) => Promise<Pack>;
  timers?: RoomHostTimers<unknown>;
  generateSeed?: () => string;
  persistState?: boolean;
}): LocalRoomServer {
  const createChannel = options.createChannel ?? defaultCreateChannel;
  const channel = createChannel(channelName(options.code));
  const persist = options.persistState ?? true;

  const initialState = persist ? readStoredRoomState(options.code) : undefined;

  const host = createRoomHost(
    {
      code: options.code,
      config: options.config,
      ...(initialState !== undefined ? { initialState } : {}),
    },
    {
      timers: (options.timers ?? defaultTimers()) as RoomHostTimers<unknown>,
      loadPack: options.loadPack ?? loadEntityPack,
      loadAnyPack: options.loadAnyPack ?? options.loadPack ?? loadAnyPack,
      generateSeed: options.generateSeed ?? generateSeed,
      send: (connectionId, message) => {
        const envelope: LocalEnvelope = {
          direction: "s2c",
          connectionId,
          payload: JSON.stringify(message),
        };
        channel.postMessage(envelope);
      },
      onStateChange: (state) => {
        if (persist) {
          writeStoredRoomState(state);
        }
      },
      onDelete: (code) => {
        if (persist) {
          deleteStoredRoomState(code);
        }
      },
    },
  );

  const onMessage = (event: { data: unknown }) => {
    if (!isLocalEnvelope(event.data) || event.data.direction !== "c2s") {
      return;
    }
    const { connectionId, event: kind, payload } = event.data;
    if (kind === "disconnect") {
      host.handleDisconnect(connectionId);
      return;
    }
    if (typeof payload !== "string") {
      return;
    }
    const parsed = parseClientMessage(payload);
    if (!parsed.ok) {
      const errorMsg: ServerMessage = {
        type: "error",
        code: parsed.code,
        message: parsed.message,
      };
      channel.postMessage({
        direction: "s2c",
        connectionId,
        payload: JSON.stringify(errorMsg),
      } satisfies LocalEnvelope);
      return;
    }
    void host.handleClientMessage(connectionId, parsed.message);
  };

  channel.addEventListener("message", onMessage);

  return {
    code: options.code,
    host,
    stop: () => {
      channel.removeEventListener("message", onMessage);
      host.dispose();
      channel.close();
    },
  };
}

// >>> LOCAL CLIENT TRANSPORT
export function createLocalRoomTransport(options: {
  code: string;
  createChannel?: (name: string) => BroadcastChannelLike;
  connectionId?: string;
}): RoomTransport {
  const createChannel = options.createChannel ?? defaultCreateChannel;
  const connectionId = options.connectionId ?? `local_${generateToken(8)}`;
  const messageHandlers = new Set<(message: ServerMessage) => void>();
  const statusHandlers = new Set<(status: RoomConnectionStatus) => void>();

  let channel: BroadcastChannelLike | null = null;
  let closed = false;

  const emitStatus = (status: RoomConnectionStatus) => {
    for (const handler of statusHandlers) {
      handler(status);
    }
  };

  const onMessage = (event: { data: unknown }) => {
    if (
      !isLocalEnvelope(event.data) ||
      event.data.direction !== "s2c" ||
      event.data.connectionId !== connectionId ||
      typeof event.data.payload !== "string"
    ) {
      return;
    }
    const parsed = parseServerMessage(event.data.payload);
    if (!parsed.ok) {
      return;
    }
    for (const handler of messageHandlers) {
      handler(parsed.message);
    }
  };

  return {
    connect: () => {
      if (channel !== null) {
        return;
      }
      closed = false;
      emitStatus("connecting");
      channel = createChannel(channelName(options.code));
      channel.addEventListener("message", onMessage);
      emitStatus("connected");
    },
    send: (message: ClientMessage) => {
      if (channel === null || closed) {
        return;
      }
      const envelope: LocalEnvelope = {
        direction: "c2s",
        connectionId,
        payload: JSON.stringify(message),
      };
      channel.postMessage(envelope);
    },
    disconnect: () => {
      if (channel === null) {
        return;
      }
      closed = true;
      channel.postMessage({
        direction: "c2s",
        connectionId,
        event: "disconnect",
      } satisfies LocalEnvelope);
      channel.removeEventListener("message", onMessage);
      channel.close();
      channel = null;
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
