import type { EntityItem, Level, PackBasis } from "../schemas/pack.ts";

// >>> CORE ENGINE CONTRACT
export type Rng = () => number;

export interface EngineError {
  code: string;
  message: string;
}

export type Result<S> =
  | { ok: true; state: S }
  | { ok: false; error: EngineError };

export interface Engine<Config, Deck, State, Action, View, Summary> {
  init(deck: Deck, config: Config): State;
  reduce(state: State, action: Action): Result<State>;
  legalActions(state: State, playerId: string): Action[];
  autoAction(state: State, playerId: string, rng: Rng): Action;
  view(state: State, playerId: string): View;
  isOver(state: State): boolean;
  summary(state: State): Summary;
}

// >>> SAMPLER TYPES
export type DeckSize = 5 | 8 | 10 | 12 | 15;

export type SamplerMode =
  | "auction"
  | "twoBucket"
  | "keep_cut"
  | "attack_defend"
  | "blind_top"
  | "blind_tier";

// >>> TWO-BUCKET TYPES
export type TwoBucketId = "keep" | "cut";

export interface TwoBucketConfig {
  mode: "keep_cut" | "attack_defend";
  capacity: number;
  keepLabel: string;
  cutLabel: string;
  forcedKeepBanner: string;
  forcedCutBanner: string;
  keepHeading: string;
  cutHeading: string;
  keepCode: string;
  cutCode: string;
  basis: PackBasis;
}

export interface TwoBucketPublicItem {
  id: string;
  name: string;
  subtitle?: string;
  image?: string;
  wikiTitle?: string;
  tags: string[];
}

export interface TwoBucketRevealedItem extends TwoBucketPublicItem {
  tier: Level;
  sabotage?: boolean;
}

export type TwoBucketItem = EntityItem;

export interface TwoBucketChoiceRecord {
  itemId: string;
  bucket: TwoBucketId;
  forced: boolean;
  code: string;
}

export interface TwoBucketState {
  config: TwoBucketConfig;
  deck: TwoBucketItem[];
  currentIndex: number;
  keep: TwoBucketItem[];
  cut: TwoBucketItem[];
  history: TwoBucketChoiceRecord[];
}

export interface TwoBucketAction {
  type: "place";
  bucket: TwoBucketId;
}

export interface TwoBucketForcedInfo {
  bucket: TwoBucketId;
  banner: string;
}

export interface TwoBucketSummary {
  mode: TwoBucketConfig["mode"];
  basis: PackBasis;
  kept: TwoBucketRevealedItem[];
  cut: TwoBucketRevealedItem[];
  sequence: string[];
  forcedCount: number;
}

export interface TwoBucketView {
  isOver: boolean;
  config: TwoBucketConfig;
  currentIndex: number;
  totalItems: number;
  keepCount: number;
  cutCount: number;
  keepCapacity: number;
  cutCapacity: number;
  currentItem: TwoBucketPublicItem | null;
  forced: TwoBucketForcedInfo | null;
  kept: TwoBucketPublicItem[];
  cut: TwoBucketPublicItem[];
  sequence: string[];
  summary: TwoBucketSummary | null;
}

// >>> DEFAULT MODE CONFIGS
export const KEEP_CUT_CONFIG: TwoBucketConfig = {
  mode: "keep_cut",
  capacity: 5,
  keepLabel: "KEEP",
  cutLabel: "CUT",
  forcedKeepBanner: "FORCED KEEP",
  forcedCutBanner: "AUTO-CUT: MISSED",
  keepHeading: "Kept",
  cutHeading: "Missed",
  keepCode: "K",
  cutCode: "C",
  basis: "taste",
};

// >>> AUCTION TYPES
export type AuctionBidding = "open" | "sealed";
export type AuctionRosterSize = 4 | 5;

export interface AuctionConfig {
  budget: number;
  rosterSize: AuctionRosterSize;
  bidding: AuctionBidding;
  playerIds: [string, string];
  basis: PackBasis;
}

export interface AuctionRosterEntry {
  item: EntityItem;
  price: number;
  itemIndex: number;
  autoFill: boolean;
}

export interface AuctionPlayerState {
  id: string;
  budget: number;
  roster: AuctionRosterEntry[];
}

export interface AuctionLastAward {
  itemIndex: number;
  item: TwoBucketPublicItem;
  winnerId: string;
  price: number;
  autoFill: boolean;
  autoFolded: boolean;
  tiedPriority: boolean;
  bothZero: boolean;
}

export interface AuctionState {
  config: AuctionConfig;
  deck: EntityItem[];
  currentIndex: number;
  players: [AuctionPlayerState, AuctionPlayerState];
  currentBid: number;
  highestBidderId: string | null;
  turnPlayerId: string;
  isOpeningBid: boolean;
  sealedBids: Record<string, number>;
  lastAward: AuctionLastAward | null;
  awards: AuctionLastAward[];
}

export type AuctionAction =
  | { type: "bid"; playerId: string; amount: number }
  | { type: "fold"; playerId: string }
  | { type: "sealedBid"; playerId: string; amount: number }
  | { type: "claimAutoFill"; playerId: string };

export interface AuctionPublicRosterEntry {
  item: TwoBucketPublicItem;
  itemIndex: number;
  autoFill: boolean;
  price: number | null;
}

export interface AuctionRevealedRosterEntry {
  item: TwoBucketRevealedItem;
  itemIndex: number;
  autoFill: boolean;
  price: number;
  effectiveTier: number;
  steal: number;
}

export interface AuctionPublicAward {
  itemIndex: number;
  item: TwoBucketPublicItem;
  winnerId: string;
  price: number | null;
  autoFill: boolean;
  autoFolded: boolean;
  tiedPriority: boolean;
  bothZero: boolean;
}

export interface AuctionSteal {
  itemName: string;
  itemId: string;
  effectiveTier: number;
  price: number;
  steal: number;
  itemIndex: number;
}

export interface AuctionPlayerSummary {
  playerId: string;
  roster: AuctionRevealedRosterEntry[];
  totalSpend: number;
  remainingBudget: number;
  deckRating: number;
  biggestSteal: AuctionSteal | null;
}

export interface AuctionSummary {
  basis: PackBasis;
  bidding: AuctionBidding;
  rosterSize: AuctionRosterSize;
  players: [AuctionPlayerSummary, AuctionPlayerSummary];
  awards: AuctionLastAward[];
}

export interface AuctionView {
  isOver: boolean;
  bidding: AuctionBidding;
  basis: PackBasis;
  rosterSize: AuctionRosterSize;
  totalItems: number;
  currentIndex: number;
  currentItem: TwoBucketPublicItem | null;
  openerId: string;
  turnPlayerId: string | null;
  isOpeningBid: boolean;
  isAutoFill: boolean;
  autoFillPlayerId: string | null;
  currentBid: number;
  highestBidderId: string | null;
  viewerId: string;
  viewerBudget: number | null;
  viewerMaxLegalBid: number | null;
  viewerHasSealedBid: boolean;
  players: [
    {
      playerId: string;
      rosterCount: number;
      budget: number | null;
      roster: AuctionPublicRosterEntry[];
      hasSubmittedSealed: boolean;
    },
    {
      playerId: string;
      rosterCount: number;
      budget: number | null;
      roster: AuctionPublicRosterEntry[];
      hasSubmittedSealed: boolean;
    },
  ];
  lastAward: AuctionPublicAward | null;
  awards: AuctionPublicAward[];
  summary: AuctionSummary | null;
}

export const DEFAULT_AUCTION_CONFIG: Omit<AuctionConfig, "playerIds"> = {
  budget: 20,
  rosterSize: 5,
  bidding: "open",
  basis: "taste",
};
