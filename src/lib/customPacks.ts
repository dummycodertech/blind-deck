import * as lzNamespace from "lz-string";
import {
  PackSchema,
  type EntityItem,
  type Pack,
  type SlotBlueprintPack,
} from "../schemas/pack.ts";

// >>> CONSTANTS
export const CUSTOM_PACKS_STORAGE_KEY = "blind-deck:custom-packs:v1";
export const MAX_CUSTOM_PACK_BYTES = 61_440; // 60 KB UTF-8 decoded JSON cap
export const WARN_SHARE_URL_CHARS = 8_000;
const SHARE_HASH_PREFIX = "#pack=";

const utf8Encoder = new TextEncoder();

interface LzCodec {
  compressToEncodedURIComponent: (input: string) => string;
  decompressFromEncodedURIComponent: (input: string) => string | null;
}

// Node 24 native ESM exposes CJS lz-string on .default; bundlers expose named exports.
function getLzCodec(): LzCodec {
  const ns = lzNamespace as unknown as Partial<LzCodec> & { default?: Partial<LzCodec> };
  const compress = ns.compressToEncodedURIComponent ?? ns.default?.compressToEncodedURIComponent;
  const decompress =
    ns.decompressFromEncodedURIComponent ?? ns.default?.decompressFromEncodedURIComponent;
  if (typeof compress !== "function" || typeof decompress !== "function") {
    throw new Error("lz-string codec functions are unavailable");
  }
  return {
    compressToEncodedURIComponent: compress,
    decompressFromEncodedURIComponent: decompress,
  };
}

// >>> TEXT AND ID HELPERS
export function getUtf8Bytes(text: string): number {
  return utf8Encoder.encode(text).length;
}

export function slugifyIdentifier(
  raw: string,
  fallback = "item",
  existingIds?: readonly string[],
): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  const base = cleaned.length > 0 ? cleaned : fallback;
  if (existingIds === undefined) {
    return base.slice(0, 64);
  }

  const taken = new Set(existingIds);
  if (!taken.has(base)) {
    return base;
  }
  for (let i = 2; i < 10_000; i += 1) {
    const suffix = `-${i}`;
    const candidate = `${base.slice(0, 64 - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  return `${base.slice(0, 54)}-${Date.now().toString(36).slice(-8)}`;
}

export function parseBulkLinesToItems(
  rawText: string,
  existingIds: readonly string[] = [],
): EntityItem[] {
  const seenIds = [...existingIds];
  const lines = rawText.split(/\r?\n/);
  const items: EntityItem[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const name = trimmed.slice(0, 40);
    const id = slugifyIdentifier(name, "item", seenIds);
    seenIds.push(id);
    items.push({
      id,
      name,
      tier: 3,
      tags: [],
    });
  }

  return items;
}

// >>> VALIDATION (ENFORCES PRIVATE_CUSTOM + 60 KB CAP + OBJECTIVE POWERSCORES)
export type CustomPackValidationResult =
  | { ok: true; pack: Pack; byteLength: number }
  | { ok: false; errors: string[] };

function checkObjectiveBlueprintPowerScores(pack: SlotBlueprintPack): string[] {
  if (pack.basis !== "objective") return [];
  const errors: string[] = [];
  for (const slot of pack.slots) {
    for (const option of slot.options) {
      if (option.powerScore === undefined) {
        errors.push(`Slot "${slot.label}", option "${option.name}": objective packs require powerScore (1-5).`);
      }
    }
  }
  return errors;
}

export function normalizeAsPrivateCustom(candidate: unknown): unknown {
  if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
    return candidate;
  }
  return {
    ...(candidate as Record<string, unknown>),
    source: "private_custom",
  };
}

export function validateCustomPack(candidate: unknown): CustomPackValidationResult {
  const normalized = normalizeAsPrivateCustom(candidate);
  let serialized: string;
  try {
    serialized = JSON.stringify(normalized);
  } catch {
    return { ok: false, errors: ["Pack could not be serialized to JSON."] };
  }

  const byteLength = getUtf8Bytes(serialized);
  if (byteLength > MAX_CUSTOM_PACK_BYTES) {
    return {
      ok: false,
      errors: [
        `Pack JSON is ${byteLength} bytes, which exceeds the ${MAX_CUSTOM_PACK_BYTES}-byte (60 KB) limit.`,
      ],
    };
  }

  const parsed = PackSchema.safeParse(normalized);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) =>
        issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message,
      ),
    };
  }

  if (parsed.data.modeType === "slot_blueprint") {
    const objErrors = checkObjectiveBlueprintPowerScores(parsed.data);
    if (objErrors.length > 0) {
      return { ok: false, errors: objErrors };
    }
  }

  return { ok: true, pack: parsed.data, byteLength };
}

// >>> EXPORT AND IMPORT JSON
export function exportPackJson(pack: Pack): string {
  return JSON.stringify(normalizeAsPrivateCustom(pack), null, 2);
}

export function importPackJson(raw: string): CustomPackValidationResult {
  const byteLength = getUtf8Bytes(raw);
  if (byteLength > MAX_CUSTOM_PACK_BYTES) {
    return {
      ok: false,
      errors: [
        `JSON input is ${byteLength} bytes, which exceeds the ${MAX_CUSTOM_PACK_BYTES}-byte (60 KB) limit.`,
      ],
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, errors: ["Invalid JSON format."] };
  }

  return validateCustomPack(parsedJson);
}

// >>> SHARE LINK ENCODE AND DECODE (#pack=)
export type EncodeShareResult =
  | { ok: true; url: string; hash: string; exceedsWarning: boolean }
  | { ok: false; errors: string[] };

export function encodePackShareHash(
  pack: Pack,
  origin?: string,
): EncodeShareResult {
  const checked = validateCustomPack(pack);
  if (!checked.ok) {
    return checked;
  }

  const compact = JSON.stringify(checked.pack);
  const encoded = getLzCodec().compressToEncodedURIComponent(compact);
  const hash = `${SHARE_HASH_PREFIX}${encoded}`;
  const path = `/create${hash}`;
  const url =
    origin !== undefined && origin.length > 0
      ? `${origin.replace(/\/+$/, "")}${path}`
      : path;

  return {
    ok: true,
    url,
    hash,
    exceedsWarning: url.length > WARN_SHARE_URL_CHARS,
  };
}

export function decodePackShareHash(rawHash: string): CustomPackValidationResult {
  const normalizedHash = rawHash.startsWith("#") ? rawHash : `#${rawHash}`;
  if (!normalizedHash.startsWith(SHARE_HASH_PREFIX)) {
    return { ok: false, errors: ["Share link is missing #pack= payload."] };
  }

  const compressed = normalizedHash.slice(SHARE_HASH_PREFIX.length);
  if (compressed.length === 0) {
    return { ok: false, errors: ["Share link payload is empty."] };
  }

  let decoded: string | null;
  try {
    decoded = getLzCodec().decompressFromEncodedURIComponent(compressed);
  } catch {
    return { ok: false, errors: ["Could not decompress share link payload."] };
  }

  if (decoded === null || decoded.length === 0) {
    return { ok: false, errors: ["Could not decode share link payload."] };
  }

  // Enforce decoded UTF-8 byte cap BEFORE JSON.parse to guard against decompression bombs.
  const byteLength = getUtf8Bytes(decoded);
  if (byteLength > MAX_CUSTOM_PACK_BYTES) {
    return {
      ok: false,
      errors: [
        `Decoded pack is ${byteLength} bytes, which exceeds the ${MAX_CUSTOM_PACK_BYTES}-byte (60 KB) limit.`,
      ],
    };
  }

  return importPackJson(decoded);
}
