// >>> SCALABLE PACK & CARD SCHEMA (PART 1/5)
export type PackCategory =
  | "sports"
  | "anime-gaming"
  | "screen-sound"
  | "food-drinks"
  | "chaos-culture"
  | "custom";

export type ImageFitMode = "portrait" | "center" | "contain";

export type PackKind = "entity_pool" | "budget_scenario" | "case_scenario";

export interface PackCard {
  id: string;
  name: string;
  subtitle: string;
  tags: string[];
  catch?: string | undefined;
  revealNote?: string | undefined;
  image?: string | undefined;
  imageFit?: ImageFitMode | undefined;
  imageQuery?: string | undefined;
  qualityTier?: 1 | 2 | 3 | 4 | 5 | undefined;
  aliases?: string[] | undefined;
}

export interface PackManifest {
  id: string;
  name: string;
  shortHook: string;
  category: PackCategory;
  accentColor: string;
  imageFit: ImageFitMode;
  coverImage?: string | undefined;
  cardCount: number;
  packKind?: PackKind | undefined;
  modeType?: "entity_pool" | "slot_blueprint" | undefined;
  version?: number | undefined;
  recommendedModes?: string[] | undefined;
  vibeTags: string[];
  semanticSummary: string;
  sampleCardNames: string[];
  loadCards: () => Promise<PackCard[]>;
}

export interface LoadedPack {
  manifest: PackManifest;
  cards: PackCard[];
}

// >>> BUDGET BUILDER SCENARIO SCHEMA
export interface BudgetOption {
  id: string;
  name: string;
  subtitle: string;
  cost: 1 | 2 | 3 | 4 | 5;
  powerScore: number;
  tags: string[];
  catch?: string | undefined;
  revealNote?: string | undefined;
  image?: string | undefined;
  imageQuery?: string | undefined;
  imageFit?: ImageFitMode | undefined;
}

export interface BudgetLevel {
  id: string;
  title: string;
  prompt: string;
  options: [BudgetOption, BudgetOption, BudgetOption, BudgetOption, BudgetOption];
}

export interface BudgetScenarioManifest {
  id: string;
  packKind: "budget_scenario";
  name: string;
  mission: string;
  shortHook: string;
  category: PackCategory;
  accentColor: string;
  defaultWallet: 15;
  vibeTags: string[];
  semanticSummary: string;
  sampleItemNames: string[];
  loadLevels: () => Promise<[BudgetLevel, BudgetLevel, BudgetLevel, BudgetLevel]>;
}

export interface BudgetScenarioPack {
  id: string;
  packKind: "budget_scenario";
  name: string;
  mission: string;
  shortHook: string;
  category: PackCategory;
  accentColor: string;
  defaultWallet: 15;
  vibeTags: string[];
  semanticSummary: string;
  sampleItemNames: string[];
  levels: [BudgetLevel, BudgetLevel, BudgetLevel, BudgetLevel];
}

// >>> PICK A CASE SCENARIO SCHEMA
export type CaseVerdictTier = "legend" | "good" | "chaotic" | "cursed";

export interface CaseItem {
  id: string;
  name: string;
  subtitle: string;
  verdictTier: CaseVerdictTier;
  tags: string[];
  catch?: string | undefined;
  revealNote?: string | undefined;
  image?: string | undefined;
  imageQuery?: string | undefined;
  imageFit?: ImageFitMode | undefined;
}

export interface CaseRound {
  id: string;
  roleTitle: string;
  prompt: string;
  cases: [CaseItem, CaseItem, CaseItem, CaseItem, CaseItem, CaseItem];
}

export interface CaseScenarioManifest {
  id: string;
  packKind: "case_scenario";
  name: string;
  premise: string;
  shortHook: string;
  category: PackCategory;
  accentColor: string;
  vibeTags: string[];
  semanticSummary: string;
  sampleItemNames: string[];
  loadRounds: () => Promise<CaseRound[]>;
}

export interface CaseScenarioPack {
  id: string;
  packKind: "case_scenario";
  name: string;
  premise: string;
  shortHook: string;
  category: PackCategory;
  accentColor: string;
  vibeTags: string[];
  semanticSummary: string;
  sampleItemNames: string[];
  rounds: CaseRound[];
}

// >>> CATEGORY DISPLAY METADATA
export interface PackCategoryMeta {
  key: PackCategory | "all";
  label: string;
  accent: string;
}

export const PACK_CATEGORY_LIST: readonly PackCategoryMeta[] = [
  { key: "all", label: "All", accent: "#F5F0E6" },
  { key: "sports", label: "Sports", accent: "#22C55E" },
  { key: "anime-gaming", label: "Anime & Gaming", accent: "#FF8C32" },
  { key: "screen-sound", label: "Screen & Sound", accent: "#38BDF8" },
  { key: "food-drinks", label: "Food & Drinks", accent: "#F5C438" },
  { key: "chaos-culture", label: "Chaos & Culture", accent: "#A855F7" },
  { key: "custom", label: "Custom", accent: "#FF5A1F" },
] as const;
