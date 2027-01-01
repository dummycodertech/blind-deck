// >>> SCALABLE PACK & CARD SCHEMA (PART 1/5)
export type PackCategory =
  | "sports"
  | "anime-gaming"
  | "screen-sound"
  | "food-drinks"
  | "chaos-culture"
  | "custom";

export type ImageFitMode = "portrait" | "center" | "contain";

export interface PackCard {
  id: string;
  name: string;
  subtitle: string;
  tags: string[];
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
