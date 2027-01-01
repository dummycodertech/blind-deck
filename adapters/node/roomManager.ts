import { randomBytes } from "node:crypto";
import {
  createRoomHost,
  type RoomHost,
  type RoomHostTimers,
} from "../../src/adapters/host/roomHost.ts";
import { SEED_ALPHABET, SEED_LENGTH } from "../../src/lib/seed.ts";
import {
  generateRoomCode,
  type ServerMessage,
} from "../../src/protocol/messages.ts";
import {
  DEFAULT_TURN_TIMER_SEC,
  type RoomConfig,
} from "../../src/room-core/types.ts";
import type { EntityPoolPack, Pack } from "../../src/schemas/pack.ts";

// >>> CONSTANTS AND TYPES
export const MAX_ACTIVE_ROOMS = 200;

export interface ConnectionSink {
  send: (message: ServerMessage) => void;
  close: (code?: number, reason?: string) => void;
}

export type CreateRoomResult =
  | { ok: true; code: string; host: RoomHost }
  | { ok: false; code: "TOO_MANY_ROOMS" | "CODE_ALLOCATION_FAILED" | "NO_PACKS"; message: string };

export interface RoomManagerDeps {
  timers?: RoomHostTimers<unknown>;
  loadPack: (slug: string) => Promise<EntityPoolPack>;
  loadAnyPack?: (slug: string) => Promise<Pack>;
  getDefaultConfig: () => Promise<RoomConfig>;
  generateCode?: () => string;
  generateSeed?: () => string;
  maxRooms?: number;
}

// >>> NODE RANDOM HELPERS
function fillNodeBytes(buf: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const bytes = randomBytes(buf.length);
  buf.set(bytes);
  return buf;
}

function generateNodeSeed(): string {
  const bytes = randomBytes(SEED_LENGTH);
  let out = "";
  for (let i = 0; i < SEED_LENGTH; i += 1) {
    out += SEED_ALPHABET.charAt((bytes[i] ?? 0) & 31);
  }
  return out;
}

function generateNodeToken(byteLength = 16): string {
  return randomBytes(byteLength).toString("hex");
}

function defaultTimers(): RoomHostTimers<ReturnType<typeof setTimeout>> {
  return {
    now: () => Date.now(),
    setTimer: (cb, delayMs) => setTimeout(cb, delayMs),
    clearTimer: (handle) => clearTimeout(handle),
  };
}

// >>> ROOM MANAGER (THIN REGISTRY OVER SHARED ROOMHOST)
export function createRoomManager(deps: RoomManagerDeps) {
  const maxRooms = deps.maxRooms ?? MAX_ACTIVE_ROOMS;
  const timers = (deps.timers ?? defaultTimers()) as RoomHostTimers<unknown>;
  const makeCode = deps.generateCode ?? (() => generateRoomCode(fillNodeBytes));
  const makeSeed = deps.generateSeed ?? generateNodeSeed;

  const rooms = new Map<string, RoomHost>();
  const connections = new Map<string, ConnectionSink>();

  function allocateCode(): string | null {
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const candidate = makeCode();
      if (!rooms.has(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  return {
    getRoomCount: () => rooms.size,
    getRoom: (code: string) => rooms.get(code.toUpperCase()) ?? null,

    async createRoom(): Promise<CreateRoomResult> {
      if (rooms.size >= maxRooms) {
        return {
          ok: false,
          code: "TOO_MANY_ROOMS",
          message: "Server is at active room capacity. Try again shortly.",
        };
      }

      const code = allocateCode();
      if (code === null) {
        return {
          ok: false,
          code: "CODE_ALLOCATION_FAILED",
          message: "Could not allocate a unique room code.",
        };
      }

      let config: RoomConfig;
      try {
        config = await deps.getDefaultConfig();
      } catch (err) {
        return {
          ok: false,
          code: "NO_PACKS",
          message: err instanceof Error ? err.message : "No curated packs available.",
        };
      }

      // Re-check cap after awaiting default pack config.
      if (rooms.size >= maxRooms) {
        return {
          ok: false,
          code: "TOO_MANY_ROOMS",
          message: "Server is at active room capacity. Try again shortly.",
        };
      }

      const host = createRoomHost(
        { code, config: { ...config, turnTimerSec: config.turnTimerSec ?? DEFAULT_TURN_TIMER_SEC } },
        {
          timers,
          loadPack: deps.loadPack,
          ...(deps.loadAnyPack !== undefined ? { loadAnyPack: deps.loadAnyPack } : {}),
          generateSeed: makeSeed,
          generatePlayerId: () => `p_${generateNodeToken(8)}`,
          generateRejoinToken: () => generateNodeToken(16),
          send: (connectionId, message) => {
            connections.get(connectionId)?.send(message);
          },
          onReplacedConnection: (oldConnectionId) => {
            const oldSink = connections.get(oldConnectionId);
            connections.delete(oldConnectionId);
            oldSink?.close(4001, "Replaced by a newer connection");
          },
          onDelete: (deletedCode) => {
            rooms.delete(deletedCode);
          },
        },
      );

      rooms.set(code, host);
      return { ok: true, code, host };
    },

    registerConnection(connectionId: string, sink: ConnectionSink): void {
      connections.set(connectionId, sink);
    },

    unregisterConnection(connectionId: string): void {
      connections.delete(connectionId);
    },

    disposeAll(): void {
      for (const host of rooms.values()) {
        host.dispose();
      }
      rooms.clear();
      for (const sink of connections.values()) {
        sink.close(1001, "Server shutting down");
      }
      connections.clear();
    },
  };
}
