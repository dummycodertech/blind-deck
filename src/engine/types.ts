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
