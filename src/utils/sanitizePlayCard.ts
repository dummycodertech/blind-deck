// >>> ZERO-SPOILER PLAY CARD SANITIZER
export const SPOILER_TAG_BLOCKLIST: readonly string[] = [
  "trap",
  "cursed",
  "bad",
  "good",
  "legend",
  "goat",
  "meme",
  "joke",
  "disaster",
  "trash",
  "fraud",
  "op",
  "overpowered",
  "weak",
  "useless",
  "liability",
  "safe",
  "risk",
  "best",
  "worst",
  "tier 1",
  "tier 2",
  "tier 3",
  "tier 4",
  "tier 5",
  "s-tier",
  "f-tier",
  "dud",
  "bait",
  "comedy",
  "sabotage",
  "chaotic",
];

const HIDDEN_PLAY_FIELDS = [
  "isTrap",
  "sabotage",
  "catch",
  "revealNote",
  "trapReason",
  "qualityTier",
  "powerScore",
  "verdictTier",
  "tier",
] as const;

export type HiddenPlayField = (typeof HIDDEN_PLAY_FIELDS)[number];

function normalizeTagToken(tag: string): string {
  return tag.trim().toLowerCase().replace(/[_]+/g, " ");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const BLOCKLIST_PATTERNS: readonly RegExp[] = SPOILER_TAG_BLOCKLIST.map(
  (term) => new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}(?:$|[^a-z0-9])`, "i"),
);

export function isSpoilerTag(tag: string): boolean {
  const normalized = normalizeTagToken(tag);
  if (normalized.length === 0) {
    return true;
  }
  return BLOCKLIST_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Strips all judgment/meta/spoiler tags and caps neutral factual tags at 2.
 */
export function sanitizeTags(tags: readonly string[] | undefined): string[] {
  if (tags === undefined || tags.length === 0) {
    return [];
  }
  const clean: string[] = [];
  for (const raw of tags) {
    const trimmed = raw.trim();
    if (trimmed.length === 0 || isSpoilerTag(trimmed)) {
      continue;
    }
    clean.push(trimmed);
    if (clean.length >= 2) {
      break;
    }
  }
  return clean;
}

/**
 * Strips hidden/spoiler fields from any card or option object before reveal
 * and sanitizes its `tags` array through the shared blocklist.
 */
export function sanitizePlayCard<T extends Record<string, unknown>>(
  card: T,
): Omit<T, HiddenPlayField> {
  const out: Record<string, unknown> = {};
  const blocked = new Set<string>(HIDDEN_PLAY_FIELDS);

  for (const [key, value] of Object.entries(card)) {
    if (blocked.has(key)) {
      continue;
    }
    if (key === "tags" && Array.isArray(value)) {
      out[key] = sanitizeTags(
        value.filter((entry): entry is string => typeof entry === "string"),
      );
      continue;
    }
    out[key] = value;
  }

  return out as Omit<T, HiddenPlayField>;
}
