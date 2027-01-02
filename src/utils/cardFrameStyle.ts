// >>> NON-SPOILER DETERMINISTIC CARD FRAMES (FNV-1A MOD 6)
export type CardFrameId =
  | "archival-ivory"
  | "obsidian-collector"
  | "terracotta-trim"
  | "brushed-slate"
  | "forest-sage"
  | "espresso-studio";

export interface CardFrameStyle {
  id: CardFrameId;
  label: string;
  surface: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  outerBorder: string;
  innerBorder: string;
  accentBar: string | null;
  divider: string;
  tagBg: string;
  tagInk: string;
  cornerTicks: boolean;
  isDark: boolean;
  artFallbackBg: string;
  artFallbackInk: string;
}

export const CARD_FRAME_STYLES: readonly CardFrameStyle[] = [
  {
    id: "archival-ivory",
    label: "Archival Ivory",
    surface: "#F4EFE6",
    inkPrimary: "#161412",
    inkSecondary: "#4D473F",
    inkMuted: "#6E685F",
    outerBorder: "rgba(22, 20, 18, 0.22)",
    innerBorder: "rgba(22, 20, 18, 0.14)",
    accentBar: null,
    divider: "rgba(22, 20, 18, 0.12)",
    tagBg: "rgba(22, 20, 18, 0.08)",
    tagInk: "#161412",
    cornerTicks: false,
    isDark: false,
    artFallbackBg: "#E6DFD2",
    artFallbackInk: "rgba(22, 20, 18, 0.22)",
  },
  {
    id: "obsidian-collector",
    label: "Obsidian Collector",
    surface: "#1D1B18",
    inkPrimary: "#F5F0E6",
    inkSecondary: "#C5BEB2",
    inkMuted: "#90897F",
    outerBorder: "rgba(201, 166, 107, 0.62)",
    innerBorder: "rgba(201, 166, 107, 0.26)",
    accentBar: null,
    divider: "rgba(201, 166, 107, 0.28)",
    tagBg: "rgba(245, 240, 230, 0.10)",
    tagInk: "#F5F0E6",
    cornerTicks: false,
    isDark: true,
    artFallbackBg: "#282420",
    artFallbackInk: "rgba(245, 240, 230, 0.18)",
  },
  {
    id: "terracotta-trim",
    label: "Terracotta Trim",
    surface: "#F4EFE6",
    inkPrimary: "#161412",
    inkSecondary: "#4D473F",
    inkMuted: "#6E685F",
    outerBorder: "rgba(200, 90, 50, 0.48)",
    innerBorder: "rgba(200, 90, 50, 0.18)",
    accentBar: "#C85A32",
    divider: "rgba(200, 90, 50, 0.24)",
    tagBg: "rgba(200, 90, 50, 0.12)",
    tagInk: "#6F2B14",
    cornerTicks: false,
    isDark: false,
    artFallbackBg: "#E8DDD4",
    artFallbackInk: "rgba(111, 43, 20, 0.22)",
  },
  {
    id: "brushed-slate",
    label: "Brushed Slate",
    surface: "#EAE4D8",
    inkPrimary: "#161412",
    inkSecondary: "#46494E",
    inkMuted: "#646970",
    outerBorder: "rgba(74, 82, 92, 0.48)",
    innerBorder: "rgba(74, 82, 92, 0.22)",
    accentBar: null,
    divider: "rgba(74, 82, 92, 0.22)",
    tagBg: "rgba(74, 82, 92, 0.11)",
    tagInk: "#262B31",
    cornerTicks: true,
    isDark: false,
    artFallbackBg: "#DCD8CF",
    artFallbackInk: "rgba(38, 43, 49, 0.20)",
  },
  {
    id: "forest-sage",
    label: "Forest Sage",
    surface: "#F4EFE6",
    inkPrimary: "#161412",
    inkSecondary: "#3F4A44",
    inkMuted: "#626E68",
    outerBorder: "rgba(63, 106, 88, 0.50)",
    innerBorder: "rgba(63, 106, 88, 0.24)",
    accentBar: null,
    divider: "rgba(63, 106, 88, 0.24)",
    tagBg: "rgba(63, 106, 88, 0.12)",
    tagInk: "#214235",
    cornerTicks: false,
    isDark: false,
    artFallbackBg: "#DFE5E0",
    artFallbackInk: "rgba(33, 66, 53, 0.22)",
  },
  {
    id: "espresso-studio",
    label: "Espresso Studio",
    surface: "#221D1A",
    inkPrimary: "#F5F0E6",
    inkSecondary: "#CBC1B4",
    inkMuted: "#988D80",
    outerBorder: "rgba(201, 166, 107, 0.40)",
    innerBorder: "rgba(201, 166, 107, 0.18)",
    accentBar: null,
    divider: "rgba(201, 166, 107, 0.48)",
    tagBg: "rgba(201, 166, 107, 0.14)",
    tagInk: "#E8D5AE",
    cornerTicks: false,
    isDark: true,
    artFallbackBg: "#2E2722",
    artFallbackInk: "rgba(232, 213, 174, 0.20)",
  },
];

// Deterministic FNV-1a 32-bit hash so every room player sees the same frame.
export function fnv1aHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function getCardFrameStyle(cardId: string): CardFrameStyle {
  const index = fnv1aHash(cardId) % CARD_FRAME_STYLES.length;
  return CARD_FRAME_STYLES[index] ?? CARD_FRAME_STYLES[0]!; // index bounded by array length
}

// Quiet matte tones for small editorial missing-image fallbacks (no shields/octagons).
const EDITORIAL_FALLBACK_TONES: readonly { bg: string; fg: string }[] = [
  { bg: "#262320", fg: "#D8D0C4" },
  { bg: "#23262A", fg: "#CBD2D9" },
  { bg: "#2A2320", fg: "#DFC8BC" },
  { bg: "#212724", fg: "#C6D6CE" },
  { bg: "#28241E", fg: "#DDD0BA" },
  { bg: "#262228", fg: "#D3CBD9" },
];

export function getEditorialFallbackTone(seedId: string): { bg: string; fg: string } {
  const idx = fnv1aHash(seedId) % EDITORIAL_FALLBACK_TONES.length;
  return EDITORIAL_FALLBACK_TONES[idx] ?? EDITORIAL_FALLBACK_TONES[0]!; // index bounded by array length
}
