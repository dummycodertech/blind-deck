import type { EntityItem, Level, PackBasis, SlotOption } from "../schemas/pack.ts";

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
  catch?: string;
  revealNote?: string;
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

export const ATTACK_DEFEND_CONFIG: TwoBucketConfig = {
  mode: "attack_defend",
  capacity: 5,
  keepLabel: "DEFEND",
  cutLabel: "ATTACK",
  forcedKeepBanner: "FORCED TO DEFEND",
  forcedCutBanner: "SENT TO ATTACK",
  keepHeading: "Defending you",
  cutHeading: "Coming for you",
  keepCode: "D",
  cutCode: "A",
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

export interface AuctionBidRecord {
  playerId: string;
  amount: number;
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
  lotBids?: AuctionBidRecord[];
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
  lotBids?: AuctionBidRecord[];
  summary: AuctionSummary | null;
}

export const DEFAULT_AUCTION_CONFIG: Omit<AuctionConfig, "playerIds"> = {
  budget: 20,
  rosterSize: 5,
  bidding: "open",
  basis: "taste",
};

// >>> CAPPED PLACEMENT TYPES
export type PlacementModeKey =
  | "top_5"
  | "top_10"
  | "tier_list_classic"
  | "tier_list_capped";

export interface PlacementSlotConfig {
  id: string;
  label: string;
  capacity: number | null;
  rankIndex: number;
  targetTier: number | null;
}

export interface PlacementConfig {
  mode: PlacementModeKey;
  title: string;
  deckSize: 5 | 10 | 12 | 15;
  slots: PlacementSlotConfig[];
  basis: PackBasis;
  trapTopSlotId: string;
  isRankMode: boolean;
}

export interface PlacementState {
  config: PlacementConfig;
  deck: EntityItem[];
  currentIndex: number;
  buckets: Record<string, EntityItem[]>;
  history: Array<{ itemId: string; slotId: string; forced: boolean }>;
}

export interface PlacementAction {
  type: "place";
  slotId: string;
}

export interface PlacementPublicSlotView {
  id: string;
  label: string;
  capacity: number | null;
  items: TwoBucketPublicItem[];
  isFull: boolean;
  isOnlyRemainingSlot: boolean;
}

export interface PlacementRevealedSlotSummary {
  id: string;
  label: string;
  capacity: number | null;
  rankIndex: number;
  targetTier: number | null;
  items: TwoBucketRevealedItem[];
}

export interface PlacementSummary {
  mode: PlacementModeKey;
  basis: PackBasis;
  deckSize: 5 | 10 | 12 | 15;
  slots: PlacementRevealedSlotSummary[];
  chaosScore: number | null;
  topTrapBadge: boolean;
  topTrapItemName: string | null;
}

export interface PlacementView {
  isOver: boolean;
  config: PlacementConfig;
  currentIndex: number;
  totalItems: number;
  currentItem: TwoBucketPublicItem | null;
  slots: PlacementPublicSlotView[];
  forcedSlotId: string | null;
  summary: PlacementSummary | null;
}

export const TOP_5_CONFIG: PlacementConfig = {
  mode: "top_5",
  title: "Blind Top 5",
  deckSize: 5,
  basis: "taste",
  trapTopSlotId: "1",
  isRankMode: true,
  slots: [1, 2, 3, 4, 5].map((n, idx) => ({
    id: String(n),
    label: `#${n}`,
    capacity: 1,
    rankIndex: idx,
    targetTier: null,
  })),
};

export const TOP_10_CONFIG: PlacementConfig = {
  mode: "top_10",
  title: "Blind Top 10",
  deckSize: 10,
  basis: "taste",
  trapTopSlotId: "1",
  isRankMode: true,
  slots: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n, idx) => ({
    id: String(n),
    label: `#${n}`,
    capacity: 1,
    rankIndex: idx,
    targetTier: null,
  })),
};

const TIER_ROW_META: ReadonlyArray<{ id: string; label: string; targetTier: number }> = [
  { id: "S", label: "S", targetTier: 5 },
  { id: "A", label: "A", targetTier: 4 },
  { id: "B", label: "B", targetTier: 3 },
  { id: "C", label: "C", targetTier: 2 },
  { id: "D", label: "D", targetTier: 1 },
  { id: "F", label: "F", targetTier: 1 },
];

export function createTierClassicConfig(
  deckSize: 12 | 15 = 12,
  basis: PackBasis = "taste",
): PlacementConfig {
  return {
    mode: "tier_list_classic",
    title: "Blind Tier List",
    deckSize,
    basis,
    trapTopSlotId: "S",
    isRankMode: false,
    slots: TIER_ROW_META.map((row, idx) => ({
      id: row.id,
      label: row.label,
      capacity: null,
      rankIndex: idx,
      targetTier: row.targetTier,
    })),
  };
}

export function createTierCappedConfig(
  deckSize: 12 | 15 = 12,
  basis: PackBasis = "taste",
): PlacementConfig {
  const caps = deckSize === 12 ? [1, 2, 3, 3, 2, 1] : [2, 3, 3, 3, 2, 2];
  return {
    mode: "tier_list_capped",
    title: "Capped Tier List",
    deckSize,
    basis,
    trapTopSlotId: "S",
    isRankMode: false,
    slots: TIER_ROW_META.map((row, idx) => ({
      id: row.id,
      label: row.label,
      capacity: caps[idx] ?? 1,
      rankIndex: idx,
      targetTier: row.targetTier,
    })),
  };
}

// >>> BLUEPRINT SAMPLE TYPES
export interface BudgetPublicOption {
  id: string;
  name: string;
  subtitle?: string;
  image?: string;
  wikiTitle?: string;
  cost: Level;
}

export interface BudgetSlotSample {
  slotId: string;
  label: string;
  options: SlotOption[];
}

export interface BriefcaseRoundSample {
  slotId: string;
  label: string;
  cases: SlotOption[];
}

// >>> BRIEFCASE TYPES
export interface BriefcaseConfig {
  basis: PackBasis;
}

export interface BriefcaseRoundRecord {
  slotId: string;
  label: string;
  originalCaseIndex: number;
  swappedCaseIndex: number | null;
  lockedCaseIndex: number;
  pickedOption: SlotOption;
}

export interface BriefcaseState {
  config: BriefcaseConfig;
  deck: BriefcaseRoundSample[];
  currentIndex: number;
  openedCaseIndex: number | null;
  rounds: BriefcaseRoundRecord[];
}

export type BriefcaseAction =
  | { type: "open"; caseIndex: number }
  | { type: "lock" }
  | { type: "swap"; caseIndex: number }
  | { type: "openAndLock"; caseIndex: number };

export interface BriefcasePublicItemNoCost {
  id: string;
  name: string;
  subtitle?: string;
  image?: string;
  wikiTitle?: string;
}

export interface BriefcaseCaseView {
  caseIndex: number;
  caseNumber: number;
  status: "closed" | "opened";
  item: BriefcasePublicItemNoCost | null;
}

export interface BriefcaseRevealedCase {
  caseIndex: number;
  caseNumber: number;
  option: SlotOption;
  relation: "original" | "swapped" | "unpicked";
}

export interface BriefcaseRoundReveal {
  slotId: string;
  label: string;
  originalCaseIndex: number;
  swappedCaseIndex: number | null;
  lockedCaseIndex: number;
  cases: BriefcaseRevealedCase[];
}

export interface BriefcaseSummary {
  basis: PackBasis;
  rounds: BriefcaseRoundReveal[];
  totalCost: number;
  totalPower: number | null;
}

export interface BriefcaseView {
  isOver: boolean;
  basis: PackBasis;
  currentIndex: number;
  totalRounds: number;
  currentLabel: string | null;
  openedCaseIndex: number | null;
  cases: BriefcaseCaseView[];
  summary: BriefcaseSummary | null;
}

// >>> BUDGET TYPES
export interface BudgetConfig {
  budget: number;
  basis: PackBasis;
}

export interface BudgetPickRecord {
  slotId: string;
  label: string;
  option: SlotOption;
}

export interface BudgetState {
  config: BudgetConfig;
  deck: BudgetSlotSample[];
  currentIndex: number;
  wallet: number;
  picks: BudgetPickRecord[];
}

export interface BudgetAction {
  type: "buy";
  optionId: string;
}

export interface BudgetOptionView extends BudgetPublicOption {
  affordable: boolean;
  disabledLabel: string | null;
}

export interface BudgetSummary {
  basis: PackBasis;
  startingBudget: number;
  totalSpend: number;
  remainingBudget: number;
  picks: BudgetPickRecord[];
  cheapestPickIds: string[];
  valueStealIds: string[];
  totalPower: number | null;
}

export interface BudgetView {
  isOver: boolean;
  basis: PackBasis;
  startingBudget: number;
  wallet: number;
  maxAffordable: number;
  currentIndex: number;
  totalLevels: number;
  currentLabel: string | null;
  options: BudgetOptionView[];
  picks: BudgetPickRecord[];
  summary: BudgetSummary | null;
}
