import type { GameModeKey } from "../lib/modes.ts";

// >>> AUTHENTIC TIER LIST PALETTE (PART 2 EXACT HEXES)
export const TIER_LIST_COLORS = {
  S: "#FF5D5D",
  A: "#FF9A3D",
  B: "#FFD23D",
  C: "#5FD66B",
  D: "#43C5E0",
  F: "#8B7BFF",
} as const;

export type TierLetter = keyof typeof TIER_LIST_COLORS;

// >>> MODE VISUAL IDENTITY
export interface ModeVisualMeta {
  accent: string;
  tint: string;
  badge: string;
  hook: string;
  rulesLine: string;
}

export const MODE_VISUAL_ORDER: readonly GameModeKey[] = [
  "tier_list_classic",
  "tier_list_capped",
  "top_10",
  "top_5",
  "keep_cut",
  "attack_defend",
  "auction",
  "briefcase",
  "budget",
] as const;

export const MODE_VISUAL_META: Readonly<Record<GameModeKey, ModeVisualMeta>> = {
  tier_list_classic: {
    accent: "#FF8C32",
    tint: "rgba(255, 140, 50, 0.12)",
    badge: "12-15 CARDS",
    hook: "Sort blind draws from S to F.",
    rulesLine: "Place each blind card onto any tier row. No dragging back.",
  },
  tier_list_capped: {
    accent: "#FF4D4D",
    tint: "rgba(255, 77, 77, 0.12)",
    badge: "LIMITED SLOTS",
    hook: "Fixed S-F slots force brutal calls.",
    rulesLine: "When a tier fills up, later cards lock straight into open rows.",
  },
  top_10: {
    accent: "#F5C438",
    tint: "rgba(245, 196, 56, 0.12)",
    badge: "1-10 LADDER",
    hook: "Call your #1 before seeing #10.",
    rulesLine: "Lock 10 blind draws into ranks 1 through 10 with zero swaps.",
  },
  top_5: {
    accent: "#F7C948",
    tint: "rgba(247, 201, 72, 0.12)",
    badge: "FAST 5",
    hook: "Rapid podium ranking in five flips.",
    rulesLine: "Five cards total. Commit each rank the moment it flips.",
  },
  keep_cut: {
    accent: "#22C55E",
    tint: "rgba(34, 197, 94, 0.12)",
    badge: "CLASSIC",
    hook: "Five stay forever. Five are gone.",
    rulesLine: "Ten blind draws. Fill five Keep slots and five Cut slots.",
  },
  attack_defend: {
    accent: "#EF4444",
    tint: "rgba(239, 68, 68, 0.12)",
    badge: "SQUAD CLASH",
    hook: "Pick who protects you or attacks.",
    rulesLine: "Five on your squad, five coming straight for you. Blind.",
  },
  auction: {
    accent: "#F5C438",
    tint: "rgba(245, 196, 56, 0.14)",
    badge: "SOLO VS AI / ROOM",
    hook: "Bid blind with twenty crisp dollars.",
    rulesLine: "Outbid or pass across open or sealed auctions for five picks.",
  },
  briefcase: {
    accent: "#38BDF8",
    tint: "rgba(56, 189, 248, 0.12)",
    badge: "6 CASES | 1 SWAP",
    hook: "Crack one blind vault per round.",
    rulesLine: "Six sealed cases per slot. One risky swap allowed each round.",
  },
  budget: {
    accent: "#A855F7",
    tint: "rgba(168, 85, 247, 0.12)",
    badge: "4 LEVELS",
    hook: "Build across tiers on fifteen bucks.",
    rulesLine: "Draft one pick per level while keeping $1 per remaining slot.",
  },
};

// >>> PACK CATEGORIES & BADGE MOTIFS
export type PackCategory = "all" | "sports" | "pop_culture" | "chaos" | "custom";

export type BadgeMotif = "sports" | "anime" | "diner" | "comic" | "cinema" | "emblem";

export interface PackCategoryDef {
  key: PackCategory;
  label: string;
}

export const PACK_CATEGORIES: readonly PackCategoryDef[] = [
  { key: "all", label: "All" },
  { key: "sports", label: "Sports" },
  { key: "pop_culture", label: "Pop Culture" },
  { key: "chaos", label: "Chaos" },
  { key: "custom", label: "Custom" },
] as const;

export function getPackCategory(slug: string, isCustom = false): Exclude<PackCategory, "all"> {
  if (isCustom) {
    return "custom";
  }
  const s = slug.toLowerCase();
  if (s.includes("ipl") || s.includes("football") || s.includes("cricket") || s.includes("nba") || s.includes("soccer")) {
    return "sports";
  }
  if (s.includes("anime") || s.includes("superhero") || s.includes("movie") || s.includes("avengers") || s.includes("gta")) {
    return "pop_culture";
  }
  return "chaos";
}

export function resolveBadgeMotif(packId: string | undefined, tags: readonly string[] = []): BadgeMotif {
  const haystack = `${packId ?? ""} ${tags.join(" ")}`.toLowerCase();
  if (haystack.includes("ipl") || haystack.includes("football") || haystack.includes("cricket") || haystack.includes("sport") || haystack.includes("soccer") || haystack.includes("pitch")) {
    return "sports";
  }
  if (haystack.includes("anime") || haystack.includes("shonen") || haystack.includes("manga") || haystack.includes("fighter")) {
    return "anime";
  }
  if (haystack.includes("fast-food") || haystack.includes("fast food") || haystack.includes("milkshake") || haystack.includes("diner") || haystack.includes("food") || haystack.includes("sweet") || haystack.includes("burger")) {
    return "diner";
  }
  if (haystack.includes("superhero") || haystack.includes("avengers") || haystack.includes("hero") || haystack.includes("comic") || haystack.includes("marvel") || haystack.includes("dc")) {
    return "comic";
  }
  if (haystack.includes("movie") || haystack.includes("film") || haystack.includes("cinema") || haystack.includes("gta")) {
    return "cinema";
  }
  return "emblem";
}

const BADGE_SWATCH_PAIRS: readonly (readonly [string, string])[] = [
  ["#FF5A1F", "#2B1810"],
  ["#F5C438", "#261E0D"],
  ["#22C55E", "#102419"],
  ["#38BDF8", "#0E212B"],
  ["#A855F7", "#20132B"],
  ["#EF4444", "#2B1212"],
  ["#FF8C32", "#29180D"],
  ["#4ADE80", "#112418"],
] as const;

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

export function pickBadgeColors(
  seedKey: string,
  accentOverride?: string,
): { fg: string; bg: string; secondary: string } {
  const h = hashString(seedKey);
  const pair = BADGE_SWATCH_PAIRS[h % BADGE_SWATCH_PAIRS.length] ?? BADGE_SWATCH_PAIRS[0]!; // non-empty constant tuple
  const altPair = BADGE_SWATCH_PAIRS[(h + 3) % BADGE_SWATCH_PAIRS.length] ?? BADGE_SWATCH_PAIRS[1]!; // non-empty constant tuple
  return {
    fg: accentOverride ?? pair[0],
    bg: pair[1],
    secondary: altPair[0],
  };
}
