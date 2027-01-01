import {
  sampleBriefcaseDeck,
  sampleBudgetDeck,
  sampleEntityDeck,
} from "../../engine/sampler.ts";
import { validateCustomPack } from "../../lib/customPacks.ts";
import { isPackCompatibleWithMode } from "../../lib/modes.ts";
import type { DeckSize, SamplerMode } from "../../engine/types.ts";
import {
  generateToken,
  parseClientMessage,
  type ClientMessage,
  type ServerMessage,
} from "../../protocol/messages.ts";
import {
  computeAlarmAt,
  createRoomState,
  roomReduce,
} from "../../room-core/roomCore.ts";
import type {
  RoomConfig,
  RoomOutbound,
  RoomReduceResult,
  RoomState,
} from "../../room-core/types.ts";
import { buildRoomView } from "../../room-core/view.ts";
import type { EntityPoolPack, Pack } from "../../schemas/pack.ts";

// >>> HOST INTERFACES
export interface RoomHostTimers<THandle = unknown> {
  now: () => number;
  setTimer: (callback: () => void, delayMs: number) => THandle;
  clearTimer: (handle: THandle) => void;
}

export interface RoomHostDeps<THandle = unknown> {
  timers: RoomHostTimers<THandle>;
  loadPack: (slug: string) => Promise<EntityPoolPack>;
  loadAnyPack?: (slug: string) => Promise<Pack>;
  send: (connectionId: string, message: ServerMessage) => void;
  generateSeed: () => string;
  generatePlayerId?: () => string;
  generateRejoinToken?: () => string;
  onStateChange?: (state: RoomState) => void;
  onReplacedConnection?: (oldConnectionId: string) => void;
  onDelete?: (code: string) => void;
}

export interface RoomHost {
  readonly code: string;
  getState: () => RoomState;
  getAlarmAt: () => number | null;
  handleRawMessage: (connectionId: string, raw: string) => Promise<void>;
  handleClientMessage: (connectionId: string, message: ClientMessage) => Promise<void>;
  handleDisconnect: (connectionId: string) => void;
  triggerAlarm: () => void;
  dispose: () => void;
}

// >>> FACTORY
export function createRoomHost<THandle = unknown>(
  options: {
    code: string;
    config: RoomConfig;
    initialState?: RoomState;
  },
  deps: RoomHostDeps<THandle>,
): RoomHost {
  const generatePlayerId =
    deps.generatePlayerId ?? (() => `p_${generateToken(8)}`);
  const generateRejoinToken =
    deps.generateRejoinToken ?? (() => generateToken(16));
  const loadPackAny = deps.loadAnyPack ?? deps.loadPack;

  let state: RoomState =
    options.initialState ??
    createRoomState({
      code: options.code,
      config: options.config,
      now: deps.timers.now(),
    });

  let activeTimer: THandle | null = null;
  let disposed = false;
  let startInFlight = false;
  let configureRequestId = 0;
  let startRequestId = 0;

  // Authoritative connectionId -> playerId map; never trusted from client payloads.
  const connectionToPlayer = new Map<string, string>();
  for (const participant of Object.values(state.participants)) {
    if (participant.connected && participant.connectionId !== null) {
      connectionToPlayer.set(participant.connectionId, participant.id);
    }
  }

  function clearActiveTimer(): void {
    if (activeTimer !== null) {
      deps.timers.clearTimer(activeTimer);
      activeTimer = null;
    }
  }

  function scheduleAlarm(alarmAt: number | null): void {
    clearActiveTimer();
    if (disposed || state.deleted || alarmAt === null) {
      return;
    }
    const delayMs = Math.max(0, alarmAt - deps.timers.now());
    activeTimer = deps.timers.setTimer(() => {
      activeTimer = null;
      triggerAlarm();
    }, delayMs);
  }

  function sendError(connectionId: string, code: string, message: string): void {
    deps.send(connectionId, { type: "error", code, message });
  }

  function broadcastSnapshots(): void {
    for (const participant of Object.values(state.participants)) {
      if (participant.connected && participant.connectionId !== null) {
        deps.send(participant.connectionId, {
          type: "snapshot",
          seq: state.seq,
          view: buildRoomView(state, participant.id),
        });
      }
    }
  }

  function sendErrorToPlayer(playerId: string, code: string, message: string): void {
    const participant = state.participants[playerId];
    if (participant?.connected && participant.connectionId !== null) {
      sendError(participant.connectionId, code, message);
    }
  }

  function applyResult(result: RoomReduceResult): void {
    state = result.state;
    deps.onStateChange?.(state);

    let shouldBroadcast = false;
    let shouldDelete = false;

    for (const out of result.outbox as RoomOutbound[]) {
      if (out.type === "welcome") {
        // Evict any prior connectionId bound to the same playerId on rejoin.
        for (const [existingConn, existingPlayer] of connectionToPlayer.entries()) {
          if (existingPlayer === out.playerId && existingConn !== out.connectionId) {
            connectionToPlayer.delete(existingConn);
            deps.onReplacedConnection?.(existingConn);
          }
        }
        connectionToPlayer.set(out.connectionId, out.playerId);
        deps.send(out.connectionId, {
          type: "welcome",
          playerId: out.playerId,
          rejoinToken: out.rejoinToken,
        });
      } else if (out.type === "error") {
        if (out.connectionId !== undefined) {
          sendError(out.connectionId, out.code, out.message);
        } else if (out.playerId !== undefined) {
          sendErrorToPlayer(out.playerId, out.code, out.message);
        }
      } else if (out.type === "broadcastSnapshots") {
        shouldBroadcast = true;
      } else if (out.type === "deleteRoom") {
        shouldDelete = true;
      }
    }

    if (shouldDelete) {
      connectionToPlayer.clear();
      clearActiveTimer();
      disposed = true;
      deps.onDelete?.(state.code);
      return;
    }

    if (shouldBroadcast) {
      broadcastSnapshots();
    }

    scheduleAlarm(result.alarmAt);
  }

  function triggerAlarm(): void {
    if (disposed || state.deleted) {
      return;
    }
    const result = roomReduce(state, { type: "alarm" }, deps.timers.now());
    applyResult(result);
  }

  function handleDisconnect(connectionId: string): void {
    if (disposed || state.deleted) {
      return;
    }
    const playerId = connectionToPlayer.get(connectionId);
    if (playerId === undefined) {
      // Stale connection was already evicted by a replacement rejoin socket.
      return;
    }
    connectionToPlayer.delete(connectionId);
    const result = roomReduce(
      state,
      { type: "disconnect", playerId, connectionId },
      deps.timers.now(),
    );
    applyResult(result);
  }

  async function handleClientMessage(
    connectionId: string,
    message: ClientMessage,
  ): Promise<void> {
    if (disposed || state.deleted) {
      sendError(connectionId, "ROOM_DELETED", "This room has expired");
      return;
    }

    if (message.type === "join") {
      const playerId = generatePlayerId();
      const newRejoinToken = generateRejoinToken();
      const result = roomReduce(
        state,
        {
          type: "join",
          playerId,
          connectionId,
          newRejoinToken,
          ...(message.name !== undefined ? { name: message.name } : {}),
          ...(message.rejoinToken !== undefined ? { rejoinToken: message.rejoinToken } : {}),
        },
        deps.timers.now(),
      );
      applyResult(result);
      return;
    }

    const playerId = connectionToPlayer.get(connectionId);
    if (playerId === undefined) {
      sendError(connectionId, "NOT_JOINED", "Join the room before sending actions");
      return;
    }

    if (message.type === "uploadPack") {
      if (playerId !== state.hostId) {
        sendError(connectionId, "NOT_HOST", "Only the host can upload a private pack");
        return;
      }
      if (state.phase !== "lobby") {
        sendError(connectionId, "WRONG_PHASE", "Cannot upload a pack during an active game");
        return;
      }
      const checked = validateCustomPack(message.pack);
      if (!checked.ok) {
        sendError(connectionId, "INVALID_PACK", checked.errors[0] ?? "Invalid custom pack");
        return;
      }
      // Uploading a new custom pack invalidates any pending curated pack load.
      configureRequestId += 1;
      startRequestId += 1;
      startInFlight = false;
      applyResult(
        roomReduce(
          state,
          { type: "uploadPack", playerId, pack: checked.pack },
          deps.timers.now(),
        ),
      );
      return;
    }

    if (message.type === "ready") {
      applyResult(
        roomReduce(state, { type: "ready", playerId, ready: message.ready }, deps.timers.now()),
      );
      return;
    }

    if (message.type === "configure") {
      if (playerId !== state.hostId) {
        sendError(connectionId, "NOT_HOST", "Only the host can configure the room");
        return;
      }
      if (state.phase !== "lobby") {
        sendError(connectionId, "WRONG_PHASE", "Cannot configure during an active game");
        return;
      }

      if (message.packSlug !== undefined) {
        const requestId = ++configureRequestId;
        // Changing the pack invalidates any in-flight start load for the previous pack.
        startRequestId += 1;
        startInFlight = false;
        try {
          const pack = await loadPackAny(message.packSlug);
          if (disposed || state.deleted || state.phase !== "lobby" || requestId !== configureRequestId) {
            return;
          }
          const targetMode = message.mode ?? state.config.mode;
          if (!isPackCompatibleWithMode(pack, targetMode)) {
            sendError(connectionId, "INCOMPATIBLE_PACK", `Pack does not support ${targetMode}`);
            return;
          }
          applyResult(
            roomReduce(
              state,
              {
                type: "configure",
                playerId,
                packSlug: pack.slug,
                packTitle: pack.title,
                packVersion: pack.version,
                packBasis: pack.basis,
                ...(message.mode !== undefined ? { mode: message.mode } : {}),
                ...(message.turnTimerSec !== undefined ? { turnTimerSec: message.turnTimerSec } : {}),
                ...(message.bidding !== undefined ? { bidding: message.bidding } : {}),
                ...(message.rosterSize !== undefined ? { rosterSize: message.rosterSize } : {}),
                ...(message.auctionSeatIds !== undefined ? { auctionSeatIds: message.auctionSeatIds } : {}),
                ...(message.tierDeckSize !== undefined ? { tierDeckSize: message.tierDeckSize } : {}),
                ...(message.budgetLimit !== undefined ? { budgetLimit: message.budgetLimit } : {}),
              },
              deps.timers.now(),
            ),
          );
          return;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Could not load pack";
          sendError(connectionId, "PACK_LOAD_FAILED", msg);
          return;
        }
      }

      applyResult(
        roomReduce(
          state,
          {
            type: "configure",
            playerId,
            ...(message.mode !== undefined ? { mode: message.mode } : {}),
            ...(message.turnTimerSec !== undefined ? { turnTimerSec: message.turnTimerSec } : {}),
            ...(message.bidding !== undefined ? { bidding: message.bidding } : {}),
            ...(message.rosterSize !== undefined ? { rosterSize: message.rosterSize } : {}),
            ...(message.auctionSeatIds !== undefined ? { auctionSeatIds: message.auctionSeatIds } : {}),
            ...(message.tierDeckSize !== undefined ? { tierDeckSize: message.tierDeckSize } : {}),
            ...(message.budgetLimit !== undefined ? { budgetLimit: message.budgetLimit } : {}),
          },
          deps.timers.now(),
        ),
      );
      return;
    }

    if (message.type === "start") {
      if (playerId !== state.hostId) {
        sendError(connectionId, "NOT_HOST", "Only the host can start the game");
        return;
      }
      if (state.phase !== "lobby") {
        sendError(connectionId, "WRONG_PHASE", "Game has already started");
        return;
      }
      if (startInFlight) {
        return;
      }

      const slug = state.config.packSlug;
      const customPack =
        state.config.isCustomPack === true && state.customPack?.slug === slug
          ? state.customPack
          : null;
      const requestId = ++startRequestId;
      startInFlight = true;
      try {
        const pack = customPack ?? (await loadPackAny(slug));
        if (
          disposed ||
          state.deleted ||
          state.phase !== "lobby" ||
          requestId !== startRequestId ||
          state.config.packSlug !== slug
        ) {
          return;
        }
        const seed = deps.generateSeed();
        const mode = state.config.mode;
        if (!isPackCompatibleWithMode(pack, mode)) {
          sendError(connectionId, "INCOMPATIBLE_PACK", `Pack does not support ${mode}`);
          return;
        }

        if (mode === "briefcase") {
          if (pack.modeType !== "slot_blueprint") {
            sendError(connectionId, "INCOMPATIBLE_PACK", "Briefcase requires a blueprint pack");
            return;
          }
          const sampled = sampleBriefcaseDeck(pack, seed);
          if (!sampled.ok) {
            sendError(connectionId, sampled.error.code, sampled.error.message);
            return;
          }
          applyResult(
            roomReduce(
              state,
              { type: "start", playerId, seed, deck: [], briefcaseDeck: sampled.deck },
              deps.timers.now(),
            ),
          );
          return;
        }

        if (mode === "budget") {
          if (pack.modeType !== "slot_blueprint") {
            sendError(connectionId, "INCOMPATIBLE_PACK", "Budget requires a blueprint pack");
            return;
          }
          const sampled = sampleBudgetDeck(pack, seed);
          if (!sampled.ok) {
            sendError(connectionId, sampled.error.code, sampled.error.message);
            return;
          }
          applyResult(
            roomReduce(
              state,
              { type: "start", playerId, seed, deck: [], budgetDeck: sampled.deck },
              deps.timers.now(),
            ),
          );
          return;
        }

        if (pack.modeType !== "entity_pool") {
          sendError(connectionId, "INCOMPATIBLE_PACK", `${mode} requires an entity pool pack`);
          return;
        }

        let deckSize: DeckSize = 10;
        let samplerMode: SamplerMode = "keep_cut";
        if (mode === "auction") {
          deckSize = ((state.config.rosterSize ?? 5) * 2) as DeckSize;
          samplerMode = "auction";
        } else if (mode === "attack_defend") {
          deckSize = 10;
          samplerMode = "attack_defend";
        } else if (mode === "top_5") {
          deckSize = 5;
          samplerMode = "blind_top";
        } else if (mode === "top_10") {
          deckSize = 10;
          samplerMode = "blind_top";
        } else if (mode === "tier_list_classic" || mode === "tier_list_capped") {
          deckSize = state.config.tierDeckSize ?? 12;
          samplerMode = "blind_tier";
        }

        const sampled = sampleEntityDeck(pack, deckSize, samplerMode, seed);
        if (!sampled.ok) {
          sendError(connectionId, sampled.error.code, sampled.error.message);
          return;
        }
        applyResult(
          roomReduce(
            state,
            { type: "start", playerId, seed, deck: sampled.deck },
            deps.timers.now(),
          ),
        );
      } catch (err) {
        if (requestId === startRequestId && !disposed && !state.deleted) {
          const msg = err instanceof Error ? err.message : "Could not start room";
          sendError(connectionId, "PACK_LOAD_FAILED", msg);
        }
      } finally {
        if (requestId === startRequestId) {
          startInFlight = false;
        }
      }
      return;
    }

    if (message.type === "action") {
      applyResult(
        roomReduce(
          state,
          { type: "action", playerId, turn: message.turn, action: message.action },
          deps.timers.now(),
        ),
      );
      return;
    }

    if (message.type === "advance") {
      applyResult(roomReduce(state, { type: "advance", playerId }, deps.timers.now()));
      return;
    }

    if (message.type === "vote") {
      applyResult(
        roomReduce(
          state,
          { type: "vote", playerId, targetPlayerId: message.targetPlayerId },
          deps.timers.now(),
        ),
      );
      return;
    }

    if (message.type === "rematch") {
      applyResult(roomReduce(state, { type: "rematch", playerId }, deps.timers.now()));
      return;
    }

    if (message.type === "leave") {
      connectionToPlayer.delete(connectionId);
      applyResult(roomReduce(state, { type: "leave", playerId }, deps.timers.now()));
    }
  }

  async function handleRawMessage(connectionId: string, raw: string): Promise<void> {
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      sendError(connectionId, parsed.code, parsed.message);
      return;
    }
    await handleClientMessage(connectionId, parsed.message);
  }

  function dispose(): void {
    disposed = true;
    clearActiveTimer();
    connectionToPlayer.clear();
  }

  // Schedule the initial empty-room deletion alarm right at room creation.
  scheduleAlarm(computeAlarmAt(state));

  return {
    code: state.code,
    getState: () => state,
    getAlarmAt: () => computeAlarmAt(state),
    handleRawMessage,
    handleClientMessage,
    handleDisconnect,
    triggerAlarm,
    dispose,
  };
}
