import type { BlueprintModeKey, EntityModeKey } from "../schemas/pack.ts";

// >>> MODE KEYS
export type GameModeKey =
  | "keep_cut"
  | "attack_defend"
  | "auction"
  | "top_5"
  | "top_10"
  | "tier_list_classic"
  | "tier_list_capped"
  | "briefcase"
  | "budget";

export type CompatibleModeKey = EntityModeKey | BlueprintModeKey;

export interface ModeDefinition {
  key: GameModeKey;
  slug: string;
  routePath: string;
  label: string;
  shortLabel: string;
  tagline: string;
  modeType: "entity_pool" | "slot_blueprint";
  compatibleKey: CompatibleModeKey;
  defaultDeckSize: number;
  supportsRoom: boolean;
}

// >>> MODE REGISTRY (SECTION 3.2 & 8)
export const MODE_REGISTRY: readonly ModeDefinition[] = [
  {
    key: "keep_cut",
    slug: "keep-cut",
    routePath: "/play/keep-cut",
    label: "Keep 5 / Cut 5",
    shortLabel: "Keep/Cut",
    tagline: "10 blind cards, 5 keeps, 5 cuts",
    modeType: "entity_pool",
    compatibleKey: "keep_cut",
    defaultDeckSize: 10,
    supportsRoom: true,
  },
  {
    key: "attack_defend",
    slug: "attack-defend",
    routePath: "/play/attack-defend",
    label: "Attack vs. Defend",
    shortLabel: "Atk/Def",
    tagline: "5 defending you, 5 coming for you",
    modeType: "entity_pool",
    compatibleKey: "attack_defend",
    defaultDeckSize: 10,
    supportsRoom: true,
  },
  {
    key: "auction",
    slug: "auction",
    routePath: "/play/auction",
    label: "Blind $20 Auction",
    shortLabel: "Auction",
    tagline: "Outbid or bluff for 5 picks (2 players)",
    modeType: "entity_pool",
    compatibleKey: "auction",
    defaultDeckSize: 10,
    supportsRoom: true,
  },
  {
    key: "top_5",
    slug: "top-5",
    routePath: "/play/top-5",
    label: "Blind Top 5",
    shortLabel: "Top 5",
    tagline: "Rank 5 blind picks #1 to #5",
    modeType: "entity_pool",
    compatibleKey: "blind_top",
    defaultDeckSize: 5,
    supportsRoom: true,
  },
  {
    key: "top_10",
    slug: "top-10",
    routePath: "/play/top-10",
    label: "Blind Top 10",
    shortLabel: "Top 10",
    tagline: "Rank 10 blind picks #1 to #10",
    modeType: "entity_pool",
    compatibleKey: "blind_top",
    defaultDeckSize: 10,
    supportsRoom: true,
  },
  {
    key: "tier_list_classic",
    slug: "tier-list-classic",
    routePath: "/play/tier-list-classic",
    label: "Blind Tier List",
    shortLabel: "Tier List",
    tagline: "Place 12 or 15 blind cards S to F",
    modeType: "entity_pool",
    compatibleKey: "blind_tier",
    defaultDeckSize: 12,
    supportsRoom: true,
  },
  {
    key: "tier_list_capped",
    slug: "tier-list-capped",
    routePath: "/play/tier-list-capped",
    label: "Capped Tier List",
    shortLabel: "Capped Tier",
    tagline: "Limited S-F slots, forced tough calls",
    modeType: "entity_pool",
    compatibleKey: "blind_tier",
    defaultDeckSize: 12,
    supportsRoom: true,
  },
  {
    key: "briefcase",
    slug: "briefcase",
    routePath: "/play/briefcase",
    label: "Pick A Case",
    shortLabel: "Briefcase",
    tagline: "6 blind cases per round, 1 swap",
    modeType: "slot_blueprint",
    compatibleKey: "briefcase",
    defaultDeckSize: 5,
    supportsRoom: true,
  },
  {
    key: "budget",
    slug: "budget",
    routePath: "/play/budget",
    label: "Budget Builder",
    shortLabel: "Budget",
    tagline: "4 levels, $15 wallet, keep $1 reserve",
    modeType: "slot_blueprint",
    compatibleKey: "budget",
    defaultDeckSize: 4,
    supportsRoom: true,
  },
] as const;

export function getModeDef(key: GameModeKey): ModeDefinition {
  const found = MODE_REGISTRY.find((mode) => mode.key === key);
  if (found === undefined) {
    throw new Error(`Unknown mode key "${key}"`);
  }
  return found;
}

export function getModeBySlug(slug: string): ModeDefinition | null {
  return MODE_REGISTRY.find((mode) => mode.slug === slug) ?? null;
}

export function isPackCompatibleWithMode(
  pack: { modeType: "entity_pool" | "slot_blueprint"; compatibleModes: readonly string[] },
  key: GameModeKey,
): boolean {
  const def = getModeDef(key);
  return (
    pack.modeType === def.modeType &&
    pack.compatibleModes.includes(def.compatibleKey)
  );
}
