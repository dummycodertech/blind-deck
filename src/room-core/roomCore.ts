import { auctionEngine } from "../engine/auction.ts";
import { briefcaseEngine } from "../engine/briefcase.ts";
import { budgetEngine } from "../engine/budget.ts";
import { cappedPlacementEngine } from "../engine/cappedPlacement.ts";
import { createSeededRng } from "../engine/rng.ts";
import { twoBucketEngine } from "../engine/twoBucket.ts";
import {
  ATTACK_DEFEND_CONFIG,
  createTierCappedConfig,
  createTierClassicConfig,
  KEEP_CUT_CONFIG,
  TOP_10_CONFIG,
  TOP_5_CONFIG,
  type AuctionAction,
  type AuctionState,
  type PlacementConfig,
  type TwoBucketId,
} from "../engine/types.ts";
import { getActivePlayerIds } from "./rating.ts";
import {
  AUCTION_OPENING_MS,
  AUCTION_RAISE_MS,
  AUCTION_SEALED_MS,
  DISCONNECT_GRACE_MS,
  EMPTY_ROOM_DELETE_MS,
  HOST_MIGRATE_MS,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MAX_SPECTATORS,
  MIN_PLAYERS_TO_START,
  ROOM_COUNTDOWN_MS,
  ROOM_REVEAL_MS,
  ROOM_SHOWDOWN_MS,
  ROOM_VOTING_MS,
  type AuctionClientAction,
  type Phase4ClientAction,
  type RoomConfig,
  type RoomEvent,
  type RoomMode,
  type RoomOutbound,
  type RoomParticipant,
  type RoomPhase,
  type RoomReduceResult,
  type RoomState,
} from "./types.ts";
import { buildRoomResults, getEligibleVoterIds } from "./view.ts";

// >>> HELPERS
function cloneState(state: RoomState): RoomState {
  const participants: Record<string, RoomParticipant> = {};
  for (const [id, participant] of Object.entries(state.participants)) {
    participants[id] = { ...participant };
  }
  return {
    ...state,
    config: { ...state.config },
    participants,
    playerStates: { ...state.playerStates },
    ...(state.placementStates !== undefined ? { placementStates: { ...state.placementStates } } : {}),
    ...(state.briefcaseStates !== undefined ? { briefcaseStates: { ...state.briefcaseStates } } : {}),
    ...(state.budgetStates !== undefined ? { budgetStates: { ...state.budgetStates } } : {}),
    pendingChoices: { ...state.pendingChoices },
    pendingForced: { ...state.pendingForced },
    ...(state.pendingSlotChoices !== undefined ? { pendingSlotChoices: { ...state.pendingSlotChoices } } : {}),
    ...(state.pendingBudgetChoices !== undefined ? { pendingBudgetChoices: { ...state.pendingBudgetChoices } } : {}),
    ...(state.pendingBriefcaseLocked !== undefined ? { pendingBriefcaseLocked: { ...state.pendingBriefcaseLocked } } : {}),
    roundHistory: state.roundHistory.slice(),
    votes: { ...state.votes },
  };
}

function isPlacementMode(mode: RoomMode): boolean {
  return (
    mode === "top_5" ||
    mode === "top_10" ||
    mode === "tier_list_classic" ||
    mode === "tier_list_capped"
  );
}

function getRoundCount(state: RoomState): number {
  if (state.config.mode === "briefcase") {
    return state.briefcaseDeck?.length ?? 0;
  }
  if (state.config.mode === "budget") {
    return state.budgetDeck?.length ?? 0;
  }
  return state.deck.length;
}

function buildPlacementConfig(config: RoomConfig): PlacementConfig {
  const size = config.tierDeckSize ?? 12;
  if (config.mode === "top_5") {
    return { ...TOP_5_CONFIG, basis: config.packBasis };
  }
  if (config.mode === "top_10") {
    return { ...TOP_10_CONFIG, basis: config.packBasis };
  }
  if (config.mode === "tier_list_classic") {
    return createTierClassicConfig(size, config.packBasis);
  }
  return createTierCappedConfig(size, config.packBasis);
}

function isPhase4ClientAction(action: unknown): action is Phase4ClientAction {
  if (typeof action !== "object" || action === null) return false;
  const type = (action as Record<string, unknown>)["type"];
  return (
    type === "placeSlot" ||
    type === "openCase" ||
    type === "lockCase" ||
    type === "swapCase" ||
    type === "buyOption"
  );
}

function isActiveGamePhase(phase: RoomPhase): boolean {
  return (
    phase === "countdown" ||
    phase === "collecting" ||
    phase === "reveal" ||
    phase === "showdown" ||
    phase === "voting"
  );
}

function isAuctionMode(state: RoomState): boolean {
  return state.config.mode === "auction";
}

function getActiveBidderIds(state: RoomState): string[] {
  if (state.auctionState != null) {
    return [
      state.auctionState.config.playerIds[0],
      state.auctionState.config.playerIds[1],
    ].filter((id) => state.participants[id]?.leftMidGame !== true);
  }
  return getActivePlayerIds(state);
}

export function resolveAuctionSeats(state: RoomState): [string, string] | null {
  const active = getActivePlayerIds(state);
  if (active.length < 2) return null;

  const chosen = state.config.auctionSeatIds;
  if (
    chosen != null &&
    chosen[0] !== chosen[1] &&
    active.includes(chosen[0]) &&
    active.includes(chosen[1])
  ) {
    return [chosen[0], chosen[1]];
  }

  const readyFirst = Object.values(state.participants)
    .filter((p) => p.role === "player" && !p.leftMidGame && p.ready)
    .sort((a, b) => a.orderSeq - b.orderSeq)
    .map((p) => p.id);

  const ordered = [
    ...readyFirst,
    ...active.filter((id) => !readyFirst.includes(id)),
  ];
  const p0 = ordered[0];
  const p1 = ordered[1];
  if (p0 === undefined || p1 === undefined) return null;
  return [p0, p1];
}

function getAuctionTurnDeadline(auctionState: AuctionState, now: number): number {
  if (auctionState.config.bidding === "sealed") {
    return now + AUCTION_SEALED_MS;
  }
  return auctionState.isOpeningBid
    ? now + AUCTION_OPENING_MS
    : now + AUCTION_RAISE_MS;
}

function isAuctionClientAction(action: unknown): action is AuctionClientAction {
  if (typeof action !== "object" || action === null) return false;
  const type = (action as Record<string, unknown>)["type"];
  return type === "bid" || type === "fold" || type === "sealedBid" || type === "claimAutoFill";
}

function toAuctionAction(playerId: string, action: AuctionClientAction): AuctionAction {
  if (action.type === "bid") return { type: "bid", playerId, amount: action.amount };
  if (action.type === "sealedBid") return { type: "sealedBid", playerId, amount: action.amount };
  if (action.type === "fold") return { type: "fold", playerId };
  return { type: "claimAutoFill", playerId };
}

function applyAuctionAutoPlayIfNeeded(state: RoomState, now: number): boolean {
  let aState = state.auctionState;
  if (aState == null || state.phase !== "collecting") return false;
  const startIndex = aState.currentIndex;

  for (let guard = 0; guard < 2; guard += 1) {
    const aView = auctionEngine.view(aState, aState.config.playerIds[0]);
    if (aView.autoFillPlayerId !== null) {
      const claim = auctionEngine.reduce(aState, {
        type: "claimAutoFill",
        playerId: aView.autoFillPlayerId,
      });
      if (claim.ok) {
        aState = claim.state;
        state.auctionState = aState;
        state.turn = startIndex;
        state.phase = "reveal";
        state.phaseEndsAt = now + ROOM_REVEAL_MS;
        return true;
      }
      break;
    }

    if (aState.config.bidding === "sealed") {
      let acted = false;
      for (const bidId of aState.config.playerIds) {
        const p = state.participants[bidId];
        if (p !== undefined && !p.connected && p.autoPlay && aState.sealedBids[bidId] === undefined) {
          const auto = auctionEngine.autoAction(aState, bidId, createSeededRng(`${state.seed ?? ""}:auc:${aState.currentIndex}:${bidId}`));
          const res = auctionEngine.reduce(aState, auto);
          if (res.ok) {
            aState = res.state;
            acted = true;
          }
        }
      }
      state.auctionState = aState;
      if (aState.currentIndex > startIndex) {
        state.turn = startIndex;
        state.phase = "reveal";
        state.phaseEndsAt = now + ROOM_REVEAL_MS;
        return true;
      }
      if (!acted) break;
    } else {
      const turnId = aState.turnPlayerId;
      const p = state.participants[turnId];
      if (p !== undefined && !p.connected && p.autoPlay) {
        const auto = auctionEngine.autoAction(aState, turnId, createSeededRng(`${state.seed ?? ""}:auc:${aState.currentIndex}:${turnId}`));
        const res = auctionEngine.reduce(aState, auto);
        if (res.ok) {
          aState = res.state;
          state.auctionState = aState;
          if (aState.currentIndex > startIndex) {
            state.turn = startIndex;
            state.phase = "reveal";
            state.phaseEndsAt = now + ROOM_REVEAL_MS;
            return true;
          }
          continue;
        }
      }
      break;
    }
  }

  return false;
}

function getConnectedActivePlayers(state: RoomState): RoomParticipant[] {
  if (isAuctionMode(state) && state.auctionState != null) {
    return getActiveBidderIds(state)
      .map((id) => state.participants[id])
      .filter((p): p is RoomParticipant => p !== undefined && p.connected)
      .sort((a, b) => a.joinedAt - b.joinedAt || a.orderSeq - b.orderSeq);
  }
  return Object.values(state.participants)
    .filter((p) => p.role === "player" && !p.leftMidGame && p.connected)
    .sort((a, b) => a.joinedAt - b.joinedAt || a.orderSeq - b.orderSeq);
}

function getConnectedCount(state: RoomState): number {
  let count = 0;
  for (const p of Object.values(state.participants)) {
    if (p.connected && !p.leftMidGame) {
      count += 1;
    }
  }
  return count;
}

function getSpectatorCount(state: RoomState): number {
  let count = 0;
  for (const p of Object.values(state.participants)) {
    if (p.role === "spectator" && !p.leftMidGame) {
      count += 1;
    }
  }
  return count;
}

function errorResult(
  state: RoomState,
  code: string,
  message: string,
  target?: { playerId?: string; connectionId?: string },
): RoomReduceResult {
  const out: RoomOutbound = { type: "error", code, message };
  if (target?.playerId !== undefined) {
    out.playerId = target.playerId;
  }
  if (target?.connectionId !== undefined) {
    out.connectionId = target.connectionId;
  }
  return {
    state,
    outbox: [out],
    alarmAt: computeAlarmAt(state),
  };
}

function normalizeName(raw: string | undefined): string {
  if (raw === undefined) {
    return "";
  }
  return raw.trim();
}

function isNameTaken(state: RoomState, name: string): boolean {
  const lower = name.toLowerCase();
  for (const p of Object.values(state.participants)) {
    if (!p.leftMidGame && p.name.toLowerCase() === lower) {
      return true;
    }
  }
  return false;
}

function seededAutoBucket(state: RoomState, playerId: string): TwoBucketId {
  const pState = state.playerStates[playerId];
  if (pState === undefined) {
    return "keep";
  }
  const rng = createSeededRng(`${state.seed ?? ""}:auto:${state.turn}:${playerId}`);
  return twoBucketEngine.autoAction(pState, playerId, rng).bucket;
}

// >>> ALARM AND PAUSE MANAGEMENT
export function computeAlarmAt(state: RoomState): number | null {
  if (state.deleted) {
    return null;
  }

  let earliest: number | null = state.emptyDeleteAt;
  const consider = (deadline: number | null) => {
    if (deadline === null) return;
    if (earliest === null || deadline < earliest) {
      earliest = deadline;
    }
  };

  if (!state.paused) {
    consider(state.phaseEndsAt);
    consider(state.hostMigrateAt);
    for (const p of Object.values(state.participants)) {
      if (p.role === "player" && !p.leftMidGame && !p.connected && !p.autoPlay) {
        consider(p.graceUntil);
      }
    }
  }

  return earliest;
}

function syncEmptyDelete(state: RoomState, now: number): void {
  if (getConnectedCount(state) > 0) {
    state.emptyDeleteAt = null;
  } else if (state.emptyDeleteAt === null) {
    state.emptyDeleteAt = now + EMPTY_ROOM_DELETE_MS;
  }
}

function syncPauseState(state: RoomState, now: number): void {
  if (!isActiveGamePhase(state.phase)) {
    state.paused = false;
    state.pausedAt = null;
    return;
  }

  const seatedConnected = getConnectedActivePlayers(state).length;
  if (seatedConnected === 0 && !state.paused) {
    state.paused = true;
    state.pausedAt = now;
  } else if (seatedConnected > 0 && state.paused) {
    const delta = state.pausedAt !== null ? Math.max(0, now - state.pausedAt) : 0;
    if (state.phaseEndsAt !== null) {
      state.phaseEndsAt += delta;
    }
    if (state.hostMigrateAt !== null) {
      state.hostMigrateAt += delta;
    }
    for (const p of Object.values(state.participants)) {
      if (p.graceUntil !== null) {
        p.graceUntil += delta;
      }
    }
    state.paused = false;
    state.pausedAt = null;
  }
}

// >>> PHASE TRANSITIONS
function allActivePlayersLocked(state: RoomState): boolean {
  const activeIds = getActivePlayerIds(state);
  if (activeIds.length === 0) {
    return false;
  }
  if (isPlacementMode(state.config.mode)) {
    return activeIds.every((id) => state.pendingSlotChoices?.[id] !== undefined);
  }
  if (state.config.mode === "briefcase") {
    return activeIds.every((id) => state.pendingBriefcaseLocked?.[id] === true);
  }
  if (state.config.mode === "budget") {
    return activeIds.every((id) => state.pendingBudgetChoices?.[id] !== undefined);
  }
  return activeIds.every((id) => state.pendingChoices[id] !== undefined);
}

function commitPlacementTurnAndEnterReveal(state: RoomState, now: number): void {
  const activeIds = getActivePlayerIds(state);
  const nextStates: Record<string, NonNullable<RoomState["placementStates"]>[string]> = {
    ...(state.placementStates ?? {}),
  };
  for (const playerId of activeIds) {
    const pState = nextStates[playerId];
    if (pState === undefined) continue;
    const rng = createSeededRng(`${state.seed ?? ""}:plc:${state.turn}:${playerId}`);
    const slotId =
      state.pendingSlotChoices?.[playerId] ??
      cappedPlacementEngine.autoAction(pState, playerId, rng).slotId;
    const reduced = cappedPlacementEngine.reduce(pState, { type: "place", slotId });
    if (reduced.ok) {
      nextStates[playerId] = reduced.state;
    }
  }
  state.placementStates = nextStates;
  state.pendingSlotChoices = {};
  state.pendingForced = {};
  state.phase = "reveal";
  state.phaseEndsAt = now + ROOM_REVEAL_MS;
}

function commitBudgetTurnAndEnterReveal(state: RoomState, now: number): void {
  const activeIds = getActivePlayerIds(state);
  const nextStates: Record<string, NonNullable<RoomState["budgetStates"]>[string]> = {
    ...(state.budgetStates ?? {}),
  };
  const forcedByPlayer: Record<string, boolean> = {};
  for (const playerId of activeIds) {
    const bState = nextStates[playerId];
    if (bState === undefined) continue;
    const rng = createSeededRng(`${state.seed ?? ""}:bud:${state.turn}:${playerId}`);
    const optionId =
      state.pendingBudgetChoices?.[playerId] ??
      budgetEngine.autoAction(bState, playerId, rng).optionId;
    const reduced = budgetEngine.reduce(bState, { type: "buy", optionId });
    if (reduced.ok) {
      nextStates[playerId] = reduced.state;
    }
    forcedByPlayer[playerId] = state.pendingForced[playerId] === true;
  }
  state.budgetStates = nextStates;
  state.roundHistory.push({
    itemId: state.budgetDeck?.[state.turn]?.slotId ?? `level-${state.turn}`,
    choices: {},
    forcedByPlayer,
  });
  state.pendingBudgetChoices = {};
  state.pendingForced = {};
  state.phase = "reveal";
  state.phaseEndsAt = now + ROOM_REVEAL_MS;
}

function commitBriefcaseTurnAndEnterReveal(state: RoomState, now: number): void {
  state.pendingBriefcaseLocked = {};
  state.pendingForced = {};
  state.phase = "reveal";
  state.phaseEndsAt = now + ROOM_REVEAL_MS;
}

function applyBriefcaseAutoLock(state: RoomState, playerId: string): void {
  const bState = state.briefcaseStates?.[playerId];
  if (bState === undefined || state.pendingBriefcaseLocked?.[playerId] === true) {
    return;
  }
  const rng = createSeededRng(`${state.seed ?? ""}:case:${state.turn}:${playerId}`);
  const action = briefcaseEngine.autoAction(bState, playerId, rng);
  const reduced = briefcaseEngine.reduce(bState, action);
  if (reduced.ok) {
    state.briefcaseStates = {
      ...(state.briefcaseStates ?? {}),
      [playerId]: reduced.state,
    };
    state.pendingBriefcaseLocked = {
      ...(state.pendingBriefcaseLocked ?? {}),
      [playerId]: true,
    };
  }
}

function commitTurnAndEnterReveal(state: RoomState, now: number): void {
  const activeIds = getActivePlayerIds(state);
  const choices: Record<string, TwoBucketId> = {};
  const forcedByPlayer: Record<string, boolean> = {};

  for (const playerId of activeIds) {
    const pState = state.playerStates[playerId];
    if (pState === undefined) {
      continue;
    }
    const chosen = state.pendingChoices[playerId] ?? seededAutoBucket(state, playerId);
    const forced = state.pendingForced[playerId] === true;
    const reduced = twoBucketEngine.reduce(pState, { type: "place", bucket: chosen });
    if (reduced.ok) {
      state.playerStates[playerId] = reduced.state;
    }
    choices[playerId] = chosen;
    forcedByPlayer[playerId] = forced;
  }

  const currentItem = state.deck[state.turn];
  state.roundHistory.push({
    itemId: currentItem?.id ?? `turn-${state.turn}`,
    choices,
    forcedByPlayer,
  });

  state.pendingChoices = {};
  state.pendingForced = {};
  state.phase = "reveal";
  state.phaseEndsAt = now + ROOM_REVEAL_MS;
}

function enterCollecting(state: RoomState, now: number): void {
  state.phase = "collecting";
  state.pendingChoices = {};
  state.pendingForced = {};

  if (isAuctionMode(state) && state.auctionState != null) {
    state.turn = state.auctionState.currentIndex;
    const awardedImmediately = applyAuctionAutoPlayIfNeeded(state, now);
    if (!awardedImmediately && state.auctionState != null) {
      state.phaseEndsAt = getAuctionTurnDeadline(state.auctionState, now);
    }
    return;
  }

  if (isPlacementMode(state.config.mode)) {
    state.pendingSlotChoices = {};
    const activeIds = getActivePlayerIds(state);
    for (const playerId of activeIds) {
      const p = state.participants[playerId];
      const pState = state.placementStates?.[playerId];
      if (p === undefined || pState === undefined) continue;
      const forcedSlotId = cappedPlacementEngine.view(pState, playerId).forcedSlotId;
      if (forcedSlotId !== null) {
        state.pendingSlotChoices[playerId] = forcedSlotId;
        state.pendingForced[playerId] = true;
      } else if (p.autoPlay && !p.connected) {
        const rng = createSeededRng(`${state.seed ?? ""}:plc:${state.turn}:${playerId}`);
        state.pendingSlotChoices[playerId] = cappedPlacementEngine.autoAction(
          pState,
          playerId,
          rng,
        ).slotId;
        state.pendingForced[playerId] = false;
      }
    }
    if (allActivePlayersLocked(state)) {
      commitPlacementTurnAndEnterReveal(state, now);
      return;
    }
    state.phaseEndsAt =
      state.config.turnTimerSec === null
        ? null
        : now + state.config.turnTimerSec * 1_000;
    return;
  }

  if (state.config.mode === "briefcase") {
    state.pendingBriefcaseLocked = {};
    const activeIds = getActivePlayerIds(state);
    for (const playerId of activeIds) {
      const p = state.participants[playerId];
      if (p !== undefined && p.autoPlay && !p.connected) {
        applyBriefcaseAutoLock(state, playerId);
      }
    }
    if (allActivePlayersLocked(state)) {
      commitBriefcaseTurnAndEnterReveal(state, now);
      return;
    }
    state.phaseEndsAt =
      state.config.turnTimerSec === null
        ? null
        : now + state.config.turnTimerSec * 1_000;
    return;
  }

  if (state.config.mode === "budget") {
    state.pendingBudgetChoices = {};
    const activeIds = getActivePlayerIds(state);
    for (const playerId of activeIds) {
      const p = state.participants[playerId];
      const bState = state.budgetStates?.[playerId];
      if (p === undefined || bState === undefined) continue;
      if (p.autoPlay && !p.connected) {
        const rng = createSeededRng(`${state.seed ?? ""}:bud:${state.turn}:${playerId}`);
        state.pendingBudgetChoices[playerId] = budgetEngine.autoAction(
          bState,
          playerId,
          rng,
        ).optionId;
        state.pendingForced[playerId] = true;
      }
    }
    if (allActivePlayersLocked(state)) {
      commitBudgetTurnAndEnterReveal(state, now);
      return;
    }
    state.phaseEndsAt =
      state.config.turnTimerSec === null
        ? null
        : now + state.config.turnTimerSec * 1_000;
    return;
  }

  const activeIds = getActivePlayerIds(state);
  for (const playerId of activeIds) {
    const p = state.participants[playerId];
    const pState = state.playerStates[playerId];
    if (p === undefined || pState === undefined) {
      continue;
    }
    const forced = twoBucketEngine.view(pState, playerId).forced;
    if (forced !== null) {
      state.pendingChoices[playerId] = forced.bucket;
      state.pendingForced[playerId] = true;
    } else if (p.autoPlay && !p.connected) {
      state.pendingChoices[playerId] = seededAutoBucket(state, playerId);
      state.pendingForced[playerId] = false;
    }
  }

  if (allActivePlayersLocked(state)) {
    commitTurnAndEnterReveal(state, now);
    return;
  }

  state.phaseEndsAt =
    state.config.turnTimerSec === null
      ? null
      : now + state.config.turnTimerSec * 1_000;
}

function enterResults(state: RoomState): void {
  state.phase = "results";
  state.phaseEndsAt = null;
  state.results = buildRoomResults(state);
}

function advanceFromShowdown(state: RoomState, now: number): void {
  const activeIds = isAuctionMode(state) ? getActiveBidderIds(state) : getActivePlayerIds(state);
  const voterIds = getEligibleVoterIds(state);

  if (activeIds.length <= 1 || voterIds.length < 3) {
    enterResults(state);
    return;
  }

  state.phase = "voting";
  state.votes = {};
  state.phaseEndsAt = now + ROOM_VOTING_MS;
}

function pickLongestPresentConnectedPlayer(state: RoomState): string | null {
  const connectedPlayers = getConnectedActivePlayers(state);
  if (connectedPlayers.length > 0) {
    return connectedPlayers[0]!.id; // length > 0
  }
  return null;
}

function finishResult(
  state: RoomState,
  outbox: RoomOutbound[] = [{ type: "broadcastSnapshots" }],
): RoomReduceResult {
  state.seq += 1;
  return {
    state,
    outbox,
    alarmAt: computeAlarmAt(state),
  };
}

// >>> FACTORY
export function createRoomState(params: {
  code: string;
  config: RoomConfig;
  now: number;
}): RoomState {
  return {
    code: params.code,
    deleted: false,
    phase: "lobby",
    seq: 0,
    config: { ...params.config },
    hostId: null,
    nextOrderSeq: 1,
    participants: {},
    seed: null,
    deck: [],
    playerStates: {},
    turn: 0,
    pendingChoices: {},
    pendingForced: {},
    roundHistory: [],
    votes: {},
    results: null,
    phaseEndsAt: null,
    hostMigrateAt: null,
    emptyDeleteAt: params.now + EMPTY_ROOM_DELETE_MS,
    paused: false,
    pausedAt: null,
  };
}

// >>> REDUCER
export function roomReduce(
  currentState: RoomState,
  event: RoomEvent,
  now: number,
): RoomReduceResult {
  if (currentState.deleted) {
    return errorResult(currentState, "ROOM_DELETED", "This room has expired");
  }

  // >>> JOIN / REJOIN
  if (event.type === "join") {
    const existingByToken =
      event.rejoinToken !== undefined
        ? Object.values(currentState.participants).find(
            (p) => p.rejoinToken === event.rejoinToken,
          )
        : undefined;

    if (existingByToken !== undefined) {
      const next = cloneState(currentState);
      const participant = next.participants[existingByToken.id]!; // found above
      participant.connected = true;
      participant.connectionId = event.connectionId;
      if (!participant.leftMidGame) {
        participant.graceUntil = null;
        participant.autoPlay = false;
      }
      if (next.hostId === participant.id) {
        next.hostMigrateAt = null;
      } else if (
        next.hostId === null &&
        participant.role === "player" &&
        !participant.leftMidGame
      ) {
        next.hostId = participant.id;
        next.hostMigrateAt = null;
      }
      syncPauseState(next, now);
      syncEmptyDelete(next, now);

      return finishResult(next, [
        {
          type: "welcome",
          connectionId: event.connectionId,
          playerId: participant.id,
          rejoinToken: participant.rejoinToken,
        },
        { type: "broadcastSnapshots" },
      ]);
    }

    const name = normalizeName(event.name);
    if (name.length < 1 || name.length > MAX_NAME_LENGTH) {
      return errorResult(
        currentState,
        "INVALID_NAME",
        `Name must be 1-${MAX_NAME_LENGTH} characters`,
        { connectionId: event.connectionId },
      );
    }

    if (isNameTaken(currentState, name)) {
      return errorResult(
        currentState,
        "NAME_TAKEN",
        `Name "${name}" is already in this room`,
        { connectionId: event.connectionId },
      );
    }

    const activePlayerCount = getActivePlayerIds(currentState).length;
    const spectatorCount = getSpectatorCount(currentState);

    let role: RoomParticipant["role"];
    if (currentState.phase === "lobby" && activePlayerCount < MAX_PLAYERS) {
      role = "player";
    } else if (spectatorCount < MAX_SPECTATORS) {
      role = "spectator";
    } else {
      return errorResult(
        currentState,
        "ROOM_FULL",
        "This room is full",
        { connectionId: event.connectionId },
      );
    }

    const next = cloneState(currentState);
    const participant: RoomParticipant = {
      id: event.playerId,
      name,
      role,
      rejoinToken: event.newRejoinToken,
      joinedAt: now,
      orderSeq: next.nextOrderSeq,
      connected: true,
      connectionId: event.connectionId,
      ready: false,
      leftMidGame: false,
      autoPlay: false,
      graceUntil: null,
    };
    next.nextOrderSeq += 1;
    next.participants[participant.id] = participant;

    if (next.hostId === null && role === "player") {
      next.hostId = participant.id;
      next.hostMigrateAt = null;
    }

    syncPauseState(next, now);
    syncEmptyDelete(next, now);

    return finishResult(next, [
      {
        type: "welcome",
        connectionId: event.connectionId,
        playerId: participant.id,
        rejoinToken: participant.rejoinToken,
      },
      { type: "broadcastSnapshots" },
    ]);
  }

  // >>> DISCONNECT (CONNECTION-ID GUARDED)
  if (event.type === "disconnect") {
    const existing = currentState.participants[event.playerId];
    if (existing === undefined || existing.connectionId !== event.connectionId) {
      // Ignore stale socket closes after replacement connection rejoined.
      return {
        state: currentState,
        outbox: [],
        alarmAt: computeAlarmAt(currentState),
      };
    }

    const next = cloneState(currentState);
    const participant = next.participants[event.playerId]!; // verified above
    participant.connected = false;
    participant.connectionId = null;

    if (
      participant.role === "player" &&
      !participant.leftMidGame &&
      isActiveGamePhase(next.phase) &&
      !participant.autoPlay
    ) {
      participant.graceUntil = now + DISCONNECT_GRACE_MS;
    }

    if (participant.id === next.hostId && next.hostMigrateAt === null) {
      next.hostMigrateAt = now + HOST_MIGRATE_MS;
    }

    syncPauseState(next, now);
    syncEmptyDelete(next, now);

    return finishResult(next);
  }

  // >>> EXPLICIT LEAVE
  if (event.type === "leave") {
    const existing = currentState.participants[event.playerId];
    if (existing === undefined) {
      return errorResult(currentState, "NOT_IN_ROOM", "Player is not in this room", {
        playerId: event.playerId,
      });
    }

    const next = cloneState(currentState);
    const target = next.participants[event.playerId]!; // verified above

    if (next.phase === "lobby" || target.role === "spectator") {
      delete next.participants[event.playerId];
      delete next.votes[event.playerId];
    } else {
      target.leftMidGame = true;
      target.connected = false;
      target.connectionId = null;
      target.graceUntil = null;
      target.autoPlay = false;
      delete next.pendingChoices[event.playerId];
      delete next.pendingForced[event.playerId];
      if (next.pendingSlotChoices !== undefined) delete next.pendingSlotChoices[event.playerId];
      if (next.pendingBudgetChoices !== undefined) delete next.pendingBudgetChoices[event.playerId];
      if (next.pendingBriefcaseLocked !== undefined) delete next.pendingBriefcaseLocked[event.playerId];
      delete next.votes[event.playerId];
      for (const [voterId, votedFor] of Object.entries(next.votes)) {
        if (votedFor === event.playerId) {
          delete next.votes[voterId];
        }
      }
    }

    if (next.hostId === event.playerId) {
      next.hostId = pickLongestPresentConnectedPlayer(next);
      next.hostMigrateAt = null;
    }

    if (isActiveGamePhase(next.phase)) {
      const activeIds = isAuctionMode(next) ? getActiveBidderIds(next) : getActivePlayerIds(next);
      if (activeIds.length <= 1) {
        enterResults(next);
      } else if (!isAuctionMode(next) && next.phase === "collecting" && allActivePlayersLocked(next)) {
        if (isPlacementMode(next.config.mode)) {
          commitPlacementTurnAndEnterReveal(next, now);
        } else if (next.config.mode === "briefcase") {
          commitBriefcaseTurnAndEnterReveal(next, now);
        } else if (next.config.mode === "budget") {
          commitBudgetTurnAndEnterReveal(next, now);
        } else {
          commitTurnAndEnterReveal(next, now);
        }
      } else if (next.phase === "voting") {
        const eligibleVoterIds = getEligibleVoterIds(next);
        if (eligibleVoterIds.length < 3) {
          enterResults(next);
        } else if (eligibleVoterIds.every((id) => next.votes[id] !== undefined)) {
          enterResults(next);
        }
      }
    }

    syncPauseState(next, now);
    syncEmptyDelete(next, now);

    return finishResult(next);
  }

  // >>> READY
  if (event.type === "ready") {
    const participant = currentState.participants[event.playerId];
    if (participant === undefined || participant.role !== "player") {
      return errorResult(currentState, "NOT_A_PLAYER", "Only seated players can ready up", {
        playerId: event.playerId,
      });
    }
    if (currentState.phase !== "lobby") {
      return errorResult(currentState, "WRONG_PHASE", "Cannot toggle ready outside lobby", {
        playerId: event.playerId,
      });
    }

    const next = cloneState(currentState);
    next.participants[event.playerId]!.ready = event.ready; // verified above
    return finishResult(next);
  }

  // >>> CONFIGURE
  if (event.type === "configure") {
    if (event.playerId !== currentState.hostId) {
      return errorResult(currentState, "NOT_HOST", "Only the host can configure the room", {
        playerId: event.playerId,
      });
    }
    if (currentState.phase !== "lobby") {
      return errorResult(currentState, "WRONG_PHASE", "Cannot configure during an active game", {
        playerId: event.playerId,
      });
    }

    const next = cloneState(currentState);
    if (event.mode !== undefined) next.config.mode = event.mode;
    if (event.packSlug !== undefined) {
      next.config.packSlug = event.packSlug;
      if (event.packSlug !== currentState.customPack?.slug) {
        next.customPack = null;
        next.config.isCustomPack = false;
      }
    }
    if (event.packTitle !== undefined) next.config.packTitle = event.packTitle;
    if (event.packVersion !== undefined) next.config.packVersion = event.packVersion;
    if (event.packBasis !== undefined) next.config.packBasis = event.packBasis;
    if (event.turnTimerSec !== undefined) next.config.turnTimerSec = event.turnTimerSec;
    if (event.bidding !== undefined) next.config.bidding = event.bidding;
    if (event.rosterSize !== undefined) next.config.rosterSize = event.rosterSize;
    if (event.auctionSeatIds !== undefined) next.config.auctionSeatIds = event.auctionSeatIds;
    if (event.tierDeckSize !== undefined) next.config.tierDeckSize = event.tierDeckSize;
    if (event.budgetLimit !== undefined) next.config.budgetLimit = event.budgetLimit;
    return finishResult(next);
  }

  // >>> UPLOAD PRIVATE CUSTOM PACK (HOST, LOBBY ONLY; LIVES ONLY IN ROOM STATE)
  if (event.type === "uploadPack") {
    if (event.playerId !== currentState.hostId) {
      return errorResult(currentState, "NOT_HOST", "Only the host can upload a private pack", {
        playerId: event.playerId,
      });
    }
    if (currentState.phase !== "lobby") {
      return errorResult(currentState, "WRONG_PHASE", "Cannot upload a pack during an active game", {
        playerId: event.playerId,
      });
    }

    const next = cloneState(currentState);
    const pack = event.pack;
    next.customPack = pack;
    next.config.packSlug = pack.slug;
    next.config.packTitle = pack.title;
    next.config.packVersion = pack.version;
    next.config.packBasis = pack.basis;
    next.config.isCustomPack = true;

    const currentMode = next.config.mode;
    if (pack.modeType === "slot_blueprint") {
      if (currentMode !== "briefcase" && currentMode !== "budget") {
        next.config.mode = pack.compatibleModes.includes("briefcase") ? "briefcase" : "budget";
      } else if (
        currentMode === "briefcase" && !pack.compatibleModes.includes("briefcase")
      ) {
        next.config.mode = "budget";
      } else if (
        currentMode === "budget" && !pack.compatibleModes.includes("budget")
      ) {
        next.config.mode = "briefcase";
      }
      if (next.config.budgetLimit === undefined) {
        next.config.budgetLimit = pack.defaultBudget;
      }
    } else {
      const modeToCompat: Record<string, string> = {
        keep_cut: "keep_cut",
        attack_defend: "attack_defend",
        auction: "auction",
        top_5: "blind_top",
        top_10: "blind_top",
        tier_list_classic: "blind_tier",
        tier_list_capped: "blind_tier",
      };
      const requiredCompat = modeToCompat[currentMode];
      if (requiredCompat === undefined || !(pack.compatibleModes as readonly string[]).includes(requiredCompat)) {
        const first = pack.compatibleModes[0];
        next.config.mode =
          first === "auction"
            ? "auction"
            : first === "attack_defend"
              ? "attack_defend"
              : first === "blind_top"
                ? "top_5"
                : first === "blind_tier"
                  ? "tier_list_classic"
                  : "keep_cut";
      }
    }

    return finishResult(next);
  }

  // >>> START
  if (event.type === "start") {
    if (event.playerId !== currentState.hostId) {
      return errorResult(currentState, "NOT_HOST", "Only the host can start the game", {
        playerId: event.playerId,
      });
    }
    if (currentState.phase !== "lobby") {
      return errorResult(currentState, "WRONG_PHASE", "Game has already started", {
        playerId: event.playerId,
      });
    }

    const activeIds = getActivePlayerIds(currentState);
    if (activeIds.length < MIN_PLAYERS_TO_START) {
      return errorResult(
        currentState,
        "NOT_ENOUGH_PLAYERS",
        `At least ${MIN_PLAYERS_TO_START} players are required to start`,
        { playerId: event.playerId },
      );
    }

    const next = cloneState(currentState);
    next.seed = event.seed;
    next.deck = event.deck.slice();
    next.turn = 0;
    next.pendingChoices = {};
    next.pendingForced = {};
    next.pendingSlotChoices = {};
    next.pendingBudgetChoices = {};
    next.pendingBriefcaseLocked = {};
    next.roundHistory = [];
    next.votes = {};
    next.results = null;
    next.playerStates = {};
    next.placementStates = {};
    next.briefcaseStates = {};
    next.budgetStates = {};
    next.briefcaseDeck = [];
    next.budgetDeck = [];
    next.auctionState = null;

    if (next.config.mode === "auction") {
      const seats = resolveAuctionSeats(next);
      if (seats === null) {
        return errorResult(
          currentState,
          "NOT_ENOUGH_PLAYERS",
          "At least 2 players are required to start an auction",
          { playerId: event.playerId },
        );
      }
      next.auctionState = auctionEngine.init(event.deck, {
        budget: 20,
        rosterSize: next.config.rosterSize ?? 5,
        bidding: next.config.bidding ?? "open",
        playerIds: seats,
        basis: next.config.packBasis,
      });
      for (const seatId of seats) {
        const p = next.participants[seatId];
        if (p !== undefined && !p.connected) {
          p.graceUntil = now + DISCONNECT_GRACE_MS;
        }
      }
    } else if (isPlacementMode(next.config.mode)) {
      const pConfig = buildPlacementConfig(next.config);
      for (const playerId of activeIds) {
        next.placementStates[playerId] = cappedPlacementEngine.init(event.deck, pConfig);
        const p = next.participants[playerId];
        if (p !== undefined && !p.connected) {
          p.graceUntil = now + DISCONNECT_GRACE_MS;
        }
      }
    } else if (next.config.mode === "briefcase") {
      const rounds = event.briefcaseDeck ?? [];
      if (rounds.length === 0) {
        return errorResult(
          currentState,
          "MISSING_DECK",
          "Briefcase deck is missing",
          { playerId: event.playerId },
        );
      }
      next.briefcaseDeck = rounds.slice();
      for (const playerId of activeIds) {
        next.briefcaseStates[playerId] = briefcaseEngine.init(rounds, {
          basis: next.config.packBasis,
        });
        const p = next.participants[playerId];
        if (p !== undefined && !p.connected) {
          p.graceUntil = now + DISCONNECT_GRACE_MS;
        }
      }
    } else if (next.config.mode === "budget") {
      const slots = event.budgetDeck ?? [];
      if (slots.length === 0) {
        return errorResult(
          currentState,
          "MISSING_DECK",
          "Budget deck is missing",
          { playerId: event.playerId },
        );
      }
      const budget = next.config.budgetLimit ?? 15;
      if (budget < slots.length) {
        return errorResult(
          currentState,
          "INVALID_BUDGET",
          `Budget (${budget}) must be >= ${slots.length}`,
          { playerId: event.playerId },
        );
      }
      next.budgetDeck = slots.slice();
      for (const playerId of activeIds) {
        next.budgetStates[playerId] = budgetEngine.init(slots, {
          budget,
          basis: next.config.packBasis,
        });
        const p = next.participants[playerId];
        if (p !== undefined && !p.connected) {
          p.graceUntil = now + DISCONNECT_GRACE_MS;
        }
      }
    } else {
      const baseConfig =
        next.config.mode === "attack_defend"
          ? ATTACK_DEFEND_CONFIG
          : KEEP_CUT_CONFIG;
      const engineConfig = {
        ...baseConfig,
        basis: next.config.packBasis,
      };
      for (const playerId of activeIds) {
        next.playerStates[playerId] = twoBucketEngine.init(event.deck, engineConfig);
        const p = next.participants[playerId];
        if (p !== undefined && !p.connected) {
          p.graceUntil = now + DISCONNECT_GRACE_MS;
        }
      }
    }

    next.phase = "countdown";
    next.phaseEndsAt = now + ROOM_COUNTDOWN_MS;
    syncPauseState(next, now);
    return finishResult(next);
  }

  // >>> ACTION
  if (event.type === "action") {
    if (currentState.phase !== "collecting") {
      return errorResult(currentState, "WRONG_PHASE", "Actions are only accepted during collecting", {
        playerId: event.playerId,
      });
    }
    if (currentState.paused) {
      return errorResult(currentState, "GAME_PAUSED", "Game is paused until a player reconnects", {
        playerId: event.playerId,
      });
    }

    if (isAuctionMode(currentState) && currentState.auctionState != null) {
      const aState = currentState.auctionState;
      if (!aState.config.playerIds.includes(event.playerId)) {
        return errorResult(currentState, "NOT_SEATED_BIDDER", "Only the 2 seated bidders can act", {
          playerId: event.playerId,
        });
      }
      if (!isAuctionClientAction(event.action)) {
        return errorResult(currentState, "INVALID_ACTION", "Expected an auction action", {
          playerId: event.playerId,
        });
      }
      if (event.turn !== aState.currentIndex) {
        return errorResult(currentState, "STALE_TURN", `Expected item ${aState.currentIndex}, got ${event.turn}`, {
          playerId: event.playerId,
        });
      }

      const reduced = auctionEngine.reduce(aState, toAuctionAction(event.playerId, event.action));
      if (!reduced.ok) {
        return errorResult(currentState, reduced.error.code, reduced.error.message, {
          playerId: event.playerId,
        });
      }

      const next = cloneState(currentState);
      next.auctionState = reduced.state;
      if (reduced.state.currentIndex > aState.currentIndex) {
        next.turn = aState.currentIndex;
        next.phase = "reveal";
        next.phaseEndsAt = now + ROOM_REVEAL_MS;
      } else {
        next.phaseEndsAt = getAuctionTurnDeadline(reduced.state, now);
      }
      return finishResult(next);
    }

    const participant = currentState.participants[event.playerId];
    if (participant === undefined || participant.role !== "player" || participant.leftMidGame) {
      return errorResult(currentState, "NOT_ACTIVE_PLAYER", "Only active players can act", {
        playerId: event.playerId,
      });
    }
    if (event.turn !== currentState.turn) {
      return errorResult(currentState, "STALE_TURN", `Expected turn ${currentState.turn}, got ${event.turn}`, {
        playerId: event.playerId,
      });
    }

    if (isPlacementMode(currentState.config.mode)) {
      if (!isPhase4ClientAction(event.action) || event.action.type !== "placeSlot") {
        return errorResult(currentState, "INVALID_ACTION", "Expected a placeSlot action", {
          playerId: event.playerId,
        });
      }
      if (currentState.pendingSlotChoices?.[event.playerId] !== undefined) {
        return errorResult(currentState, "ALREADY_LOCKED", "Choice is already locked for this item", {
          playerId: event.playerId,
        });
      }
      const pState = currentState.placementStates?.[event.playerId];
      if (pState === undefined) {
        return errorResult(currentState, "MISSING_PLAYER_STATE", "Player state not found", {
          playerId: event.playerId,
        });
      }
      const check = cappedPlacementEngine.reduce(pState, {
        type: "place",
        slotId: event.action.slotId,
      });
      if (!check.ok) {
        return errorResult(currentState, check.error.code, check.error.message, {
          playerId: event.playerId,
        });
      }
      const next = cloneState(currentState);
      next.pendingSlotChoices = {
        ...(next.pendingSlotChoices ?? {}),
        [event.playerId]: event.action.slotId,
      };
      next.pendingForced[event.playerId] = false;
      if (allActivePlayersLocked(next)) {
        commitPlacementTurnAndEnterReveal(next, now);
      }
      return finishResult(next);
    }

    if (currentState.config.mode === "briefcase") {
      if (
        !isPhase4ClientAction(event.action) ||
        (event.action.type !== "openCase" &&
          event.action.type !== "lockCase" &&
          event.action.type !== "swapCase")
      ) {
        return errorResult(currentState, "INVALID_ACTION", "Expected a briefcase action", {
          playerId: event.playerId,
        });
      }
      if (currentState.pendingBriefcaseLocked?.[event.playerId] === true) {
        return errorResult(currentState, "ALREADY_LOCKED", "Case is already locked for this round", {
          playerId: event.playerId,
        });
      }
      const bState = currentState.briefcaseStates?.[event.playerId];
      if (bState === undefined) {
        return errorResult(currentState, "MISSING_PLAYER_STATE", "Player state not found", {
          playerId: event.playerId,
        });
      }
      const engAction =
        event.action.type === "openCase"
          ? { type: "open" as const, caseIndex: event.action.caseIndex }
          : event.action.type === "lockCase"
            ? { type: "lock" as const }
            : { type: "swap" as const, caseIndex: event.action.caseIndex };
      const check = briefcaseEngine.reduce(bState, engAction);
      if (!check.ok) {
        return errorResult(currentState, check.error.code, check.error.message, {
          playerId: event.playerId,
        });
      }
      const next = cloneState(currentState);
      next.briefcaseStates = {
        ...(next.briefcaseStates ?? {}),
        [event.playerId]: check.state,
      };
      if (event.action.type === "lockCase" || event.action.type === "swapCase") {
        next.pendingBriefcaseLocked = {
          ...(next.pendingBriefcaseLocked ?? {}),
          [event.playerId]: true,
        };
        if (allActivePlayersLocked(next)) {
          commitBriefcaseTurnAndEnterReveal(next, now);
        }
      }
      return finishResult(next);
    }

    if (currentState.config.mode === "budget") {
      if (!isPhase4ClientAction(event.action) || event.action.type !== "buyOption") {
        return errorResult(currentState, "INVALID_ACTION", "Expected a buyOption action", {
          playerId: event.playerId,
        });
      }
      if (currentState.pendingBudgetChoices?.[event.playerId] !== undefined) {
        return errorResult(currentState, "ALREADY_LOCKED", "Choice is already locked for this level", {
          playerId: event.playerId,
        });
      }
      const bState = currentState.budgetStates?.[event.playerId];
      if (bState === undefined) {
        return errorResult(currentState, "MISSING_PLAYER_STATE", "Player state not found", {
          playerId: event.playerId,
        });
      }
      const check = budgetEngine.reduce(bState, {
        type: "buy",
        optionId: event.action.optionId,
      });
      if (!check.ok) {
        return errorResult(currentState, check.error.code, check.error.message, {
          playerId: event.playerId,
        });
      }
      const next = cloneState(currentState);
      next.pendingBudgetChoices = {
        ...(next.pendingBudgetChoices ?? {}),
        [event.playerId]: event.action.optionId,
      };
      next.pendingForced[event.playerId] = false;
      if (allActivePlayersLocked(next)) {
        commitBudgetTurnAndEnterReveal(next, now);
      }
      return finishResult(next);
    }

    if (currentState.pendingChoices[event.playerId] !== undefined) {
      return errorResult(currentState, "ALREADY_LOCKED", "Choice is already locked for this card", {
        playerId: event.playerId,
      });
    }

    const pState = currentState.playerStates[event.playerId];
    if (pState === undefined) {
      return errorResult(currentState, "MISSING_PLAYER_STATE", "Player state not found", {
        playerId: event.playerId,
      });
    }

    if (isAuctionClientAction(event.action) || isPhase4ClientAction(event.action)) {
      return errorResult(currentState, "INVALID_ACTION", "Action is not valid in Keep/Cut or Attack/Defend", {
        playerId: event.playerId,
      });
    }

    const check = twoBucketEngine.reduce(pState, event.action);
    if (!check.ok) {
      return errorResult(currentState, check.error.code, check.error.message, {
        playerId: event.playerId,
      });
    }

    const next = cloneState(currentState);
    next.pendingChoices[event.playerId] = event.action.bucket;
    next.pendingForced[event.playerId] = false;

    if (allActivePlayersLocked(next)) {
      commitTurnAndEnterReveal(next, now);
    }

    return finishResult(next);
  }

  // >>> ADVANCE (HOST ENDS SHOWDOWN)
  if (event.type === "advance") {
    if (event.playerId !== currentState.hostId) {
      return errorResult(currentState, "NOT_HOST", "Only the host can advance from showdown", {
        playerId: event.playerId,
      });
    }
    if (currentState.phase !== "showdown") {
      return errorResult(currentState, "WRONG_PHASE", "Advance is only valid during showdown", {
        playerId: event.playerId,
      });
    }

    const next = cloneState(currentState);
    advanceFromShowdown(next, now);
    return finishResult(next);
  }

  // >>> VOTE
  if (event.type === "vote") {
    if (currentState.phase !== "voting") {
      return errorResult(currentState, "WRONG_PHASE", "Votes are only accepted during voting", {
        playerId: event.playerId,
      });
    }
    const eligibleVoterIds = getEligibleVoterIds(currentState);
    if (!eligibleVoterIds.includes(event.playerId)) {
      return errorResult(currentState, "NOT_ELIGIBLE_VOTER", "You cannot vote in this round", {
        playerId: event.playerId,
      });
    }
    if (currentState.votes[event.playerId] !== undefined) {
      return errorResult(currentState, "DUPLICATE_VOTE", "You have already voted", {
        playerId: event.playerId,
      });
    }
    if (event.targetPlayerId === event.playerId) {
      return errorResult(currentState, "SELF_VOTE", "You cannot vote for yourself", {
        playerId: event.playerId,
      });
    }
    const activeIds = isAuctionMode(currentState) ? getActiveBidderIds(currentState) : getActivePlayerIds(currentState);
    if (!activeIds.includes(event.targetPlayerId)) {
      return errorResult(currentState, "INVALID_TARGET", "Vote target must be an active player", {
        playerId: event.playerId,
      });
    }

    const next = cloneState(currentState);
    next.votes[event.playerId] = event.targetPlayerId;

    if (eligibleVoterIds.every((id) => next.votes[id] !== undefined)) {
      enterResults(next);
    }

    return finishResult(next);
  }

  // >>> REMATCH
  if (event.type === "rematch") {
    if (event.playerId !== currentState.hostId) {
      return errorResult(currentState, "NOT_HOST", "Only the host can start a rematch", {
        playerId: event.playerId,
      });
    }
    if (currentState.phase !== "results") {
      return errorResult(currentState, "WRONG_PHASE", "Rematch is only valid on results screen", {
        playerId: event.playerId,
      });
    }

    const next = cloneState(currentState);
    for (const [id, p] of Object.entries(next.participants)) {
      if (p.leftMidGame) {
        delete next.participants[id];
      } else {
        p.ready = false;
        p.graceUntil = null;
        p.autoPlay = false;
      }
    }

    // Promote waiting spectators FIFO into open player seats up to MAX_PLAYERS.
    let currentPlayers = getActivePlayerIds(next).length;
    const spectators = Object.values(next.participants)
      .filter((p) => p.role === "spectator")
      .sort((a, b) => a.orderSeq - b.orderSeq);
    for (const spec of spectators) {
      if (currentPlayers >= MAX_PLAYERS) break;
      spec.role = "player";
      spec.ready = false;
      currentPlayers += 1;
    }

    if (next.hostId === null || next.participants[next.hostId] === undefined) {
      next.hostId = pickLongestPresentConnectedPlayer(next);
    }

    next.phase = "lobby";
    next.seed = null;
    next.deck = [];
    next.briefcaseDeck = [];
    next.budgetDeck = [];
    next.playerStates = {};
    next.placementStates = {};
    next.briefcaseStates = {};
    next.budgetStates = {};
    next.turn = 0;
    next.pendingChoices = {};
    next.pendingForced = {};
    next.pendingSlotChoices = {};
    next.pendingBudgetChoices = {};
    next.pendingBriefcaseLocked = {};
    next.roundHistory = [];
    next.votes = {};
    next.results = null;
    next.auctionState = null;
    next.phaseEndsAt = null;
    next.paused = false;
    next.pausedAt = null;
    syncEmptyDelete(next, now);

    return finishResult(next);
  }

  // >>> ALARM
  const next = cloneState(currentState);
  let changed = false;

  if (next.emptyDeleteAt !== null && now >= next.emptyDeleteAt) {
    next.deleted = true;
    next.customPack = null;
    next.emptyDeleteAt = null;
    next.phaseEndsAt = null;
    next.hostMigrateAt = null;
    next.seq += 1;
    return {
      state: next,
      outbox: [{ type: "deleteRoom" }],
      alarmAt: null,
    };
  }

  if (next.paused) {
    return {
      state: currentState,
      outbox: [],
      alarmAt: computeAlarmAt(currentState),
    };
  }

  if (next.hostMigrateAt !== null && now >= next.hostMigrateAt) {
    const candidate = pickLongestPresentConnectedPlayer(next);
    next.hostId = candidate;
    next.hostMigrateAt = null;
    changed = true;
  }

  for (const playerId of getActivePlayerIds(next)) {
    const p = next.participants[playerId];
    if (
      p !== undefined &&
      !p.connected &&
      !p.autoPlay &&
      p.graceUntil !== null &&
      now >= p.graceUntil
    ) {
      p.autoPlay = true;
      p.graceUntil = null;
      changed = true;

      if (next.phase === "collecting") {
        if (isAuctionMode(next) && next.auctionState != null) {
          applyAuctionAutoPlayIfNeeded(next, now);
        } else if (isPlacementMode(next.config.mode)) {
          const pState = next.placementStates?.[playerId];
          if (pState !== undefined && next.pendingSlotChoices?.[playerId] === undefined) {
            const rng = createSeededRng(`${next.seed ?? ""}:plc:${next.turn}:${playerId}`);
            next.pendingSlotChoices = {
              ...(next.pendingSlotChoices ?? {}),
              [playerId]: cappedPlacementEngine.autoAction(pState, playerId, rng).slotId,
            };
            next.pendingForced[playerId] = false;
            if (allActivePlayersLocked(next)) {
              commitPlacementTurnAndEnterReveal(next, now);
            }
          }
        } else if (next.config.mode === "briefcase") {
          applyBriefcaseAutoLock(next, playerId);
          if (allActivePlayersLocked(next)) {
            commitBriefcaseTurnAndEnterReveal(next, now);
          }
        } else if (next.config.mode === "budget") {
          const bState = next.budgetStates?.[playerId];
          if (bState !== undefined && next.pendingBudgetChoices?.[playerId] === undefined) {
            const rng = createSeededRng(`${next.seed ?? ""}:bud:${next.turn}:${playerId}`);
            next.pendingBudgetChoices = {
              ...(next.pendingBudgetChoices ?? {}),
              [playerId]: budgetEngine.autoAction(bState, playerId, rng).optionId,
            };
            next.pendingForced[playerId] = true;
            if (allActivePlayersLocked(next)) {
              commitBudgetTurnAndEnterReveal(next, now);
            }
          }
        } else if (next.pendingChoices[playerId] === undefined) {
          next.pendingChoices[playerId] = seededAutoBucket(next, playerId);
          next.pendingForced[playerId] = false;
          if (allActivePlayersLocked(next)) {
            commitTurnAndEnterReveal(next, now);
          }
        }
      }
    }
  }

  if (next.phaseEndsAt !== null && now >= next.phaseEndsAt) {
    changed = true;
    if (next.phase === "countdown") {
      enterCollecting(next, now);
    } else if (next.phase === "collecting") {
      if (isAuctionMode(next) && next.auctionState != null) {
        let aState = next.auctionState;
        const startIndex = aState.currentIndex;
        if (aState.config.bidding === "sealed") {
          for (const bidId of aState.config.playerIds) {
            if (aState.sealedBids[bidId] === undefined) {
              const auto = auctionEngine.autoAction(
                aState,
                bidId,
                createSeededRng(`${next.seed ?? ""}:auc-to:${startIndex}:${bidId}`),
              );
              const res = auctionEngine.reduce(aState, auto);
              if (res.ok) aState = res.state;
            }
          }
        } else {
          const auto = auctionEngine.autoAction(
            aState,
            aState.turnPlayerId,
            createSeededRng(`${next.seed ?? ""}:auc-to:${startIndex}:${aState.turnPlayerId}`),
          );
          const res = auctionEngine.reduce(aState, auto);
          if (res.ok) aState = res.state;
        }
        next.auctionState = aState;
        if (aState.currentIndex > startIndex) {
          next.turn = startIndex;
          next.phase = "reveal";
          next.phaseEndsAt = now + ROOM_REVEAL_MS;
        } else {
          next.phaseEndsAt = getAuctionTurnDeadline(aState, now);
        }
      } else if (isPlacementMode(next.config.mode)) {
        for (const playerId of getActivePlayerIds(next)) {
          const pState = next.placementStates?.[playerId];
          if (pState !== undefined && next.pendingSlotChoices?.[playerId] === undefined) {
            const rng = createSeededRng(`${next.seed ?? ""}:plc:${next.turn}:${playerId}`);
            next.pendingSlotChoices = {
              ...(next.pendingSlotChoices ?? {}),
              [playerId]: cappedPlacementEngine.autoAction(pState, playerId, rng).slotId,
            };
            next.pendingForced[playerId] = false;
          }
        }
        commitPlacementTurnAndEnterReveal(next, now);
      } else if (next.config.mode === "briefcase") {
        for (const playerId of getActivePlayerIds(next)) {
          applyBriefcaseAutoLock(next, playerId);
        }
        commitBriefcaseTurnAndEnterReveal(next, now);
      } else if (next.config.mode === "budget") {
        for (const playerId of getActivePlayerIds(next)) {
          const bState = next.budgetStates?.[playerId];
          if (bState !== undefined && next.pendingBudgetChoices?.[playerId] === undefined) {
            const rng = createSeededRng(`${next.seed ?? ""}:bud:${next.turn}:${playerId}`);
            next.pendingBudgetChoices = {
              ...(next.pendingBudgetChoices ?? {}),
              [playerId]: budgetEngine.autoAction(bState, playerId, rng).optionId,
            };
            next.pendingForced[playerId] = true;
          }
        }
        commitBudgetTurnAndEnterReveal(next, now);
      } else {
        for (const playerId of getActivePlayerIds(next)) {
          if (next.pendingChoices[playerId] === undefined) {
            next.pendingChoices[playerId] = seededAutoBucket(next, playerId);
            next.pendingForced[playerId] = false;
          }
        }
        commitTurnAndEnterReveal(next, now);
      }
    } else if (next.phase === "reveal") {
      if (isAuctionMode(next) && next.auctionState != null) {
        if (auctionEngine.isOver(next.auctionState)) {
          next.phase = "showdown";
          next.phaseEndsAt = now + ROOM_SHOWDOWN_MS;
        } else {
          enterCollecting(next, now);
        }
      } else if (next.turn + 1 < getRoundCount(next)) {
        next.turn += 1;
        enterCollecting(next, now);
      } else {
        next.phase = "showdown";
        next.phaseEndsAt = now + ROOM_SHOWDOWN_MS;
      }
    } else if (next.phase === "showdown") {
      advanceFromShowdown(next, now);
    } else if (next.phase === "voting") {
      enterResults(next);
    }
  }

  if (!changed) {
    return {
      state: currentState,
      outbox: [],
      alarmAt: computeAlarmAt(currentState),
    };
  }

  return finishResult(next);
}
