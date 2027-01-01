import type {
  AuctionBidding,
  AuctionRosterSize,
  AuctionState,
  AuctionSteal,
  AuctionView,
  BriefcaseRoundReveal,
  BriefcaseRoundSample,
  BriefcaseState,
  BriefcaseSummary,
  BriefcaseView,
  BudgetSlotSample,
  BudgetState,
  BudgetSummary,
  BudgetView,
  PlacementState,
  PlacementSummary,
  PlacementView,
  TwoBucketAction,
  TwoBucketId,
  TwoBucketPublicItem,
  TwoBucketRevealedItem,
  TwoBucketState,
} from "../engine/types.ts";
import type { EntityItem, Pack, PackBasis } from "../schemas/pack.ts";

// >>> ROOM CONSTANTS
export const MAX_PLAYERS = 8;
export const MAX_SPECTATORS = 12;
export const MIN_PLAYERS_TO_START = 2;
export const MAX_NAME_LENGTH = 16;

export const ROOM_COUNTDOWN_MS = 3_000;
export const ROOM_REVEAL_MS = 3_000;
export const ROOM_SHOWDOWN_MS = 60_000;
export const ROOM_VOTING_MS = 30_000;
export const AUCTION_OPENING_MS = 12_000;
export const AUCTION_RAISE_MS = 7_000;
export const AUCTION_SEALED_MS = 12_000;
export const DISCONNECT_GRACE_MS = 30_000;
export const HOST_MIGRATE_MS = 60_000;
export const EMPTY_ROOM_DELETE_MS = 600_000;
export const DEFAULT_TURN_TIMER_SEC: TurnTimerSec = 20;

// >>> CORE ROOM TYPES
export type RoomPhase =
  | "lobby"
  | "countdown"
  | "collecting"
  | "reveal"
  | "showdown"
  | "voting"
  | "results";

export type TurnTimerSec = 10 | 20 | 30 | null;
export type RoomMode =
  | "keep_cut"
  | "attack_defend"
  | "auction"
  | "top_5"
  | "top_10"
  | "tier_list_classic"
  | "tier_list_capped"
  | "briefcase"
  | "budget";
export type RoomRole = "player" | "spectator";

export interface RoomConfig {
  mode: RoomMode;
  packSlug: string;
  packTitle: string;
  packVersion: number;
  packBasis: PackBasis;
  turnTimerSec: TurnTimerSec;
  bidding?: AuctionBidding;
  rosterSize?: AuctionRosterSize;
  auctionSeatIds?: [string, string] | null;
  tierDeckSize?: 12 | 15;
  budgetLimit?: number;
  isCustomPack?: boolean;
}

export type AuctionClientAction =
  | { type: "bid"; amount: number }
  | { type: "fold" }
  | { type: "sealedBid"; amount: number }
  | { type: "claimAutoFill" };

export type Phase4ClientAction =
  | { type: "placeSlot"; slotId: string }
  | { type: "openCase"; caseIndex: number }
  | { type: "lockCase" }
  | { type: "swapCase"; caseIndex: number }
  | { type: "buyOption"; optionId: string };

export interface RoomParticipant {
  id: string;
  name: string;
  role: RoomRole;
  rejoinToken: string;
  joinedAt: number;
  orderSeq: number;
  connected: boolean;
  connectionId: string | null;
  ready: boolean;
  leftMidGame: boolean;
  autoPlay: boolean;
  graceUntil: number | null;
}

export interface RoomRoundEntry {
  itemId: string;
  choices: Record<string, TwoBucketId>;
  forcedByPlayer: Record<string, boolean>;
}

export interface RoomPlayerResult {
  playerId: string;
  name: string;
  kept: TwoBucketRevealedItem[];
  cut: TwoBucketRevealedItem[];
  sequence: string[];
  matchPercent: number;
  votes: number;
  deckRating: number | null;
  totalSpend?: number;
  remainingBudget?: number;
  biggestSteal?: AuctionSteal | null;
  prices?: number[];
  survivalPercent?: number | null;
  placementSummary?: PlacementSummary;
  briefcaseSummary?: BriefcaseSummary;
  budgetSummary?: BudgetSummary;
}

export interface RoomResults {
  method: "vote" | "deck_rating" | "last_standing";
  basis: PackBasis;
  winnerIds: string[];
  isTie: boolean;
  players: RoomPlayerResult[];
  votesByVoter: Record<string, string>;
  seed: string;
  packSlug: string;
  packVersion: number;
}

export interface RoomState {
  code: string;
  deleted: boolean;
  phase: RoomPhase;
  seq: number;
  config: RoomConfig;
  hostId: string | null;
  nextOrderSeq: number;
  participants: Record<string, RoomParticipant>;
  seed: string | null;
  deck: EntityItem[];
  customPack?: Pack | null;
  briefcaseDeck?: BriefcaseRoundSample[];
  budgetDeck?: BudgetSlotSample[];
  playerStates: Record<string, TwoBucketState>;
  auctionState?: AuctionState | null;
  placementStates?: Record<string, PlacementState>;
  briefcaseStates?: Record<string, BriefcaseState>;
  budgetStates?: Record<string, BudgetState>;
  turn: number;
  pendingChoices: Record<string, TwoBucketId>;
  pendingForced: Record<string, boolean>;
  pendingSlotChoices?: Record<string, string>;
  pendingBudgetChoices?: Record<string, string>;
  pendingBriefcaseLocked?: Record<string, boolean>;
  roundHistory: RoomRoundEntry[];
  votes: Record<string, string>;
  results: RoomResults | null;
  phaseEndsAt: number | null;
  hostMigrateAt: number | null;
  emptyDeleteAt: number | null;
  paused: boolean;
  pausedAt: number | null;
}

// >>> ROOM EVENTS AND OUTBOX
export type RoomEvent =
  | {
      type: "join";
      playerId: string;
      connectionId: string;
      name?: string;
      rejoinToken?: string;
      newRejoinToken: string;
    }
  | { type: "disconnect"; playerId: string; connectionId: string }
  | { type: "leave"; playerId: string }
  | { type: "ready"; playerId: string; ready: boolean }
  | {
      type: "configure";
      playerId: string;
      mode?: RoomMode;
      packSlug?: string;
      packTitle?: string;
      packVersion?: number;
      packBasis?: PackBasis;
      turnTimerSec?: TurnTimerSec;
      bidding?: AuctionBidding;
      rosterSize?: AuctionRosterSize;
      auctionSeatIds?: [string, string] | null;
      tierDeckSize?: 12 | 15;
      budgetLimit?: number;
    }
  | { type: "uploadPack"; playerId: string; pack: Pack }
  | {
      type: "start";
      playerId: string;
      seed: string;
      deck: EntityItem[];
      briefcaseDeck?: BriefcaseRoundSample[];
      budgetDeck?: BudgetSlotSample[];
    }
  | {
      type: "action";
      playerId: string;
      turn: number;
      action: TwoBucketAction | AuctionClientAction | Phase4ClientAction;
    }
  | { type: "advance"; playerId: string }
  | { type: "vote"; playerId: string; targetPlayerId: string }
  | { type: "rematch"; playerId: string }
  | { type: "alarm" };

export type RoomOutbound =
  | {
      type: "welcome";
      connectionId: string;
      playerId: string;
      rejoinToken: string;
    }
  | {
      type: "error";
      playerId?: string;
      connectionId?: string;
      code: string;
      message: string;
    }
  | { type: "broadcastSnapshots" }
  | { type: "deleteRoom" };

export interface RoomReduceResult {
  state: RoomState;
  outbox: RoomOutbound[];
  alarmAt: number | null;
}

// >>> WHITELISTED VIEW DTOS (NEVER CONTAIN SEED BEFORE RESULTS, TOKENS, OR SECRETS)
export interface RoomViewParticipant {
  id: string;
  name: string;
  role: RoomRole;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  autoPlay: boolean;
  leftMidGame: boolean;
}

export interface RoomViewPlayerProgress {
  playerId: string;
  name: string;
  connected: boolean;
  autoPlay: boolean;
  lockedIn: boolean;
  forced: boolean;
  keepCount: number;
  cutCount: number;
}

export interface RoomViewRevealEntry {
  playerId: string;
  name: string;
  choice: TwoBucketId;
  code: string;
  forced: boolean;
  matchPercent: number | null;
}

export interface RoomViewBuild {
  playerId: string;
  name: string;
  kept: TwoBucketRevealedItem[];
  cut: TwoBucketRevealedItem[];
  sequence: string[];
  matchPercent: number;
  hasVoted: boolean;
}

export interface RoomViewBase {
  code: string;
  deleted: boolean;
  phase: RoomPhase;
  seq: number;
  config: RoomConfig;
  hostId: string | null;
  viewerId: string;
  viewerRole: RoomRole | null;
  paused: boolean;
  phaseEndsAt: number | null;
  participants: RoomViewParticipant[];
}

export interface LobbyRoomView extends RoomViewBase {
  phase: "lobby";
  canStart: boolean;
}

export interface CountdownRoomView extends RoomViewBase {
  phase: "countdown";
  totalItems: number;
}

export interface CollectingRoomView extends RoomViewBase {
  phase: "collecting";
  turn: number;
  totalItems: number;
  currentItem: TwoBucketPublicItem;
  players: RoomViewPlayerProgress[];
  viewerForced: { bucket: TwoBucketId; banner: string } | null;
  viewerLocked: boolean;
  viewerKeepCount: number;
  viewerCutCount: number;
  viewerSequence: string[];
  auction?: AuctionView;
  placement?: PlacementView;
  briefcase?: BriefcaseView;
  budget?: BudgetView;
}

export interface RoomViewPlacementReveal {
  playerId: string;
  name: string;
  slotId: string;
  slotLabel: string;
  forced: boolean;
}

export interface RoomViewBriefcaseReveal {
  playerId: string;
  name: string;
  round: BriefcaseRoundReveal;
}

export interface RoomViewBudgetReveal {
  playerId: string;
  name: string;
  optionName: string;
  cost: number;
  autoBuy: boolean;
}

export interface RevealRoomView extends RoomViewBase {
  phase: "reveal";
  turn: number;
  totalItems: number;
  item: TwoBucketPublicItem;
  entries: RoomViewRevealEntry[];
  viewerMatchPercent: number | null;
  viewerRoundMatchPercent: number | null;
  viewerForcedBanner: string | null;
  auction?: AuctionView;
  placementReveals?: RoomViewPlacementReveal[];
  briefcaseReveals?: RoomViewBriefcaseReveal[];
  budgetReveals?: RoomViewBudgetReveal[];
}

export interface ShowdownRoomView extends RoomViewBase {
  phase: "showdown";
  builds: RoomViewBuild[];
  voterCount: number;
  willVote: boolean;
  auctionSummary?: AuctionView;
  placementSummaries?: Record<string, PlacementSummary>;
  briefcaseSummaries?: Record<string, BriefcaseSummary>;
  budgetSummaries?: Record<string, BudgetSummary>;
}

export interface VotingRoomView extends RoomViewBase {
  phase: "voting";
  builds: RoomViewBuild[];
  eligibleVoterIds: string[];
  votedVoterIds: string[];
  viewerCanVote: boolean;
  viewerHasVoted: boolean;
  auctionSummary?: AuctionView;
  placementSummaries?: Record<string, PlacementSummary>;
  briefcaseSummaries?: Record<string, BriefcaseSummary>;
  budgetSummaries?: Record<string, BudgetSummary>;
}

export interface ResultsRoomView extends RoomViewBase {
  phase: "results";
  results: RoomResults;
}

export type RoomView =
  | LobbyRoomView
  | CountdownRoomView
  | CollectingRoomView
  | RevealRoomView
  | ShowdownRoomView
  | VotingRoomView
  | ResultsRoomView;
