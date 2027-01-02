import { create } from "zustand";
import {
  createLocalRoomServer,
  createLocalRoomTransport,
  type LocalRoomServer,
} from "../adapters/local/localAdapter.ts";
import {
  clearRejoinToken,
  readRejoinToken,
  writeRejoinToken,
  type RoomConnectionStatus,
  type RoomTransport,
  type TokenStorageKind,
} from "../adapters/transport.ts";
import {
  createRemoteRoom,
  createWsRoomTransport,
} from "../adapters/wsClient.ts";
import type { AuctionBidding, AuctionRosterSize, TwoBucketId } from "../engine/types.ts";
import {
  getRoomServerUrl,
  isLocalRoomTransportRequested,
} from "../lib/roomConfig.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import { generateRoomCode, type ClientMessage } from "../protocol/messages.ts";
import type {
  AuctionClientAction,
  Phase4ClientAction,
  RoomMode,
  RoomView,
  TurnTimerSec,
} from "../room-core/types.ts";
import type { Pack } from "../schemas/pack.ts";
import { useGameStore } from "./gameStore.ts";

// >>> STORE TYPES
interface RoomStoreState {
  code: string | null;
  status: RoomConnectionStatus;
  playerId: string | null;
  hasSavedToken: boolean;
  seq: number;
  view: RoomView | null;
  error: string | null;
  creating: boolean;
  tokenStorageKind: TokenStorageKind;

  createRoom: (
    search?: string,
    initialConfig?: { mode?: RoomMode; packSlug?: string },
  ) => Promise<{ ok: true; code: string } | { ok: false; error: string }>;
  connectToRoom: (code: string, search?: string) => void;
  disconnectRoom: () => void;
  joinWithName: (name: string) => void;
  toggleReady: () => void;
  configure: (config: {
    mode?: RoomMode;
    packSlug?: string;
    turnTimerSec?: TurnTimerSec;
    bidding?: AuctionBidding;
    rosterSize?: AuctionRosterSize;
    auctionSeatIds?: [string, string] | null;
    tierDeckSize?: 12 | 15;
    budgetLimit?: number;
  }) => void;
  uploadCustomPack: (pack: Pack) => void;
  startGame: () => void;
  submitChoice: (bucket: TwoBucketId) => void;
  submitAuctionAction: (turn: number, action: AuctionClientAction) => void;
  submitPhase4Action: (turn: number, action: Phase4ClientAction) => void;
  advanceShowdown: () => void;
  castVote: (targetPlayerId: string) => void;
  rematch: () => void;
  leaveRoom: () => void;
  clearError: () => void;
}

// >>> ACTIVE TRANSPORT HANDLES
let activeTransport: RoomTransport | null = null;
let unsubMessage: (() => void) | null = null;
let unsubStatus: (() => void) | null = null;
let localServer: LocalRoomServer | null = null;
let pendingInitialConfig: {
  code: string;
  mode?: RoomMode;
  packSlug?: string;
} | null = null;

function teardownTransport(): void {
  unsubMessage?.();
  unsubMessage = null;
  unsubStatus?.();
  unsubStatus = null;
  activeTransport?.disconnect();
  activeTransport = null;
}

function sendClientMessage(message: ClientMessage): void {
  activeTransport?.send(message);
}

// >>> ZUSTAND STORE
export const useRoomStore = create<RoomStoreState>((set, get) => ({
  code: null,
  status: "closed",
  playerId: null,
  hasSavedToken: false,
  seq: -1,
  view: null,
  error: null,
  creating: false,
  tokenStorageKind: "local",

  clearError: () => set({ error: null }),

  createRoom: async (search = "", initialConfig) => {
    set({ creating: true, error: null });
    pendingInitialConfig = null;
    const serverUrl = getRoomServerUrl();

    if (serverUrl !== null) {
      try {
        const code = await createRemoteRoom(serverUrl, {
          onWaking: () => set({ status: "waking" }),
        });
        if (initialConfig !== undefined) {
          pendingInitialConfig = {
            code: code.toUpperCase(),
            ...(initialConfig.mode !== undefined ? { mode: initialConfig.mode } : {}),
            ...(initialConfig.packSlug !== undefined ? { packSlug: initialConfig.packSlug } : {}),
          };
        }
        set({ creating: false });
        return { ok: true, code };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Could not create room";
        set({ creating: false, error: message });
        return { ok: false, error: message };
      }
    }

    if (isLocalRoomTransportRequested(search)) {
      const code = generateRoomCode();
      localServer?.stop();
      localServer = createLocalRoomServer({
        code,
        config: {
          mode: "keep_cut",
          packSlug: "ipl-legends",
          packTitle: "IPL Legends",
          packVersion: 2,
          packBasis: "taste",
          turnTimerSec: 20,
        },
      });
      if (initialConfig !== undefined) {
        pendingInitialConfig = {
          code: code.toUpperCase(),
          ...(initialConfig.mode !== undefined ? { mode: initialConfig.mode } : {}),
          ...(initialConfig.packSlug !== undefined ? { packSlug: initialConfig.packSlug } : {}),
        };
      }
      set({ creating: false });
      return { ok: true, code };
    }

    const msg = "Rooms are not enabled on this deployment.";
    set({ creating: false, error: msg });
    return { ok: false, error: msg };
  },

  connectToRoom: (rawCode, search = "") => {
    const code = rawCode.toUpperCase();
    const serverUrl = getRoomServerUrl();
    const useLocal = serverUrl === null && isLocalRoomTransportRequested(search);

    if (serverUrl === null && !useLocal) {
      set({
        code,
        status: "closed",
        error: "Rooms are not enabled on this deployment.",
      });
      return;
    }

    teardownTransport();
    const tokenStorageKind: TokenStorageKind = useLocal ? "session" : "local";
    const savedToken = readRejoinToken(code, tokenStorageKind);

    set({
      code,
      status: "connecting",
      playerId: null,
      hasSavedToken: savedToken !== null,
      seq: -1,
      view: null,
      error: null,
      tokenStorageKind,
    });

    const transport = useLocal
      ? createLocalRoomTransport({ code })
      : createWsRoomTransport({
          serverUrl: serverUrl!, // guarded above
          code,
          getRejoinToken: () => readRejoinToken(code, tokenStorageKind),
        });

    activeTransport = transport;

    unsubStatus = transport.onStatus((status) => {
      set({ status });
    });

    unsubMessage = transport.onMessage((msg) => {
      if (msg.type === "welcome") {
        writeRejoinToken(code, msg.rejoinToken, tokenStorageKind);
        set({
          playerId: msg.playerId,
          hasSavedToken: true,
          error: null,
        });
        return;
      }

      if (msg.type === "error") {
        // Stale rejoin token from an expired room clears so the user can re-enter cleanly.
        if (msg.code === "ROOM_DELETED") {
          clearRejoinToken(code, tokenStorageKind);
        }
        set({ error: msg.message });
        return;
      }

      if (msg.type === "snapshot") {
        const prev = get();
        if (msg.seq < prev.seq) {
          return;
        }
        const prevPhase = prev.view?.phase;
        const soundEnabled = useGameStore.getState().soundEnabled;

        set({
          seq: msg.seq,
          view: msg.view,
          error: msg.view.deleted ? "This room has expired." : prev.error,
        });

        // Apply host's requested pack/mode once right after joining a newly created room.
        if (
          pendingInitialConfig !== null &&
          pendingInitialConfig.code === msg.view.code &&
          msg.view.phase === "lobby" &&
          msg.view.viewerId === msg.view.hostId
        ) {
          const cfg = pendingInitialConfig;
          pendingInitialConfig = null;
          sendClientMessage({
            type: "configure",
            ...(cfg.mode !== undefined ? { mode: cfg.mode } : {}),
            ...(cfg.packSlug !== undefined ? { packSlug: cfg.packSlug } : {}),
          });
        }

        if (prevPhase !== msg.view.phase) {
          if (msg.view.phase === "collecting") {
            playCue("flip", soundEnabled);
          } else if (msg.view.phase === "reveal") {
            const isForced = msg.view.viewerForcedBanner !== null;
            playCue(isForced ? "forced" : "lock", soundEnabled);
            vibrate(isForced ? [24, 30, 24] : 18, soundEnabled);
          }
        }
      }
    });

    transport.connect();

    // Under local transport, immediately resend saved token if present.
    if (useLocal && savedToken !== null) {
      transport.send({ type: "join", rejoinToken: savedToken });
    }
  },

  disconnectRoom: () => {
    teardownTransport();
    set({ status: "closed" });
  },

  joinWithName: (name) => {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      set({ error: "Enter a name (1-16 characters)." });
      return;
    }
    set({ error: null });
    sendClientMessage({ type: "join", name: trimmed });
  },

  toggleReady: () => {
    const view = get().view;
    const playerId = get().playerId;
    if (view === null || playerId === null || view.phase !== "lobby") {
      return;
    }
    const me = view.participants.find((p) => p.id === playerId);
    if (me === undefined) return;
    sendClientMessage({ type: "ready", ready: !me.ready });
  },

  configure: (config) => {
    sendClientMessage({
      type: "configure",
      ...(config.mode !== undefined ? { mode: config.mode } : {}),
      ...(config.packSlug !== undefined ? { packSlug: config.packSlug } : {}),
      ...(config.turnTimerSec !== undefined ? { turnTimerSec: config.turnTimerSec } : {}),
      ...(config.bidding !== undefined ? { bidding: config.bidding } : {}),
      ...(config.rosterSize !== undefined ? { rosterSize: config.rosterSize } : {}),
      ...(config.auctionSeatIds !== undefined ? { auctionSeatIds: config.auctionSeatIds } : {}),
      ...(config.tierDeckSize !== undefined ? { tierDeckSize: config.tierDeckSize } : {}),
      ...(config.budgetLimit !== undefined ? { budgetLimit: config.budgetLimit } : {}),
    });
  },

  uploadCustomPack: (pack) => {
    sendClientMessage({ type: "uploadPack", pack });
  },

  startGame: () => {
    sendClientMessage({ type: "start" });
  },

  submitChoice: (bucket) => {
    const view = get().view;
    if (view === null || view.phase !== "collecting" || view.viewerLocked) {
      return;
    }
    sendClientMessage({
      type: "action",
      turn: view.turn,
      action: { type: "place", bucket },
    });
  },

  submitAuctionAction: (turn, action) => {
    sendClientMessage({
      type: "action",
      turn,
      action,
    });
  },

  submitPhase4Action: (turn, action) => {
    sendClientMessage({
      type: "action",
      turn,
      action,
    });
  },

  advanceShowdown: () => {
    sendClientMessage({ type: "advance" });
  },

  castVote: (targetPlayerId) => {
    sendClientMessage({ type: "vote", targetPlayerId });
  },

  rematch: () => {
    sendClientMessage({ type: "rematch" });
  },

  leaveRoom: () => {
    const { code, tokenStorageKind } = get();
    pendingInitialConfig = null;
    sendClientMessage({ type: "leave" });
    if (code !== null) {
      clearRejoinToken(code, tokenStorageKind);
    }
    teardownTransport();
    set({
      code: null,
      status: "closed",
      playerId: null,
      hasSavedToken: false,
      seq: -1,
      view: null,
      error: null,
    });
  },
}));
