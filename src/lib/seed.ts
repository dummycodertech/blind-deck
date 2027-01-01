import { IdentifierSchema } from "../schemas/pack.ts";

// >>> SEED CONSTANTS
export const SEED_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const SEED_LENGTH = 8;
const SEED_PARAM_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

export interface KeepCutUrlParams {
  pack: string | null;
  version: number | null;
  seed: string | null;
}

// >>> SEED GENERATION
export function generateSeed(): string {
  const bytes = new Uint8Array(SEED_LENGTH);
  globalThis.crypto.getRandomValues(bytes);

  let out = "";
  for (let i = 0; i < SEED_LENGTH; i += 1) {
    const byte = bytes[i] ?? 0;
    const index = byte & 31;
    out += SEED_ALPHABET.charAt(index);
  }
  return out;
}

// >>> URL BUILDING AND PARSING
export function buildKeepCutUrl(
  slug: string,
  version: number,
  seed: string,
  origin?: string,
): string {
  const params = new URLSearchParams();
  params.set("pack", slug);
  params.set("v", String(version));
  params.set("seed", seed);
  const path = `/play/keep-cut?${params.toString()}`;
  return origin !== undefined && origin.length > 0
    ? `${origin.replace(/\/+$/, "")}${path}`
    : path;
}

export function parseKeepCutUrl(search: string): KeepCutUrlParams {
  const params = new URLSearchParams(search);
  const rawPack = params.get("pack");
  const rawVersion = params.get("v");
  const rawSeed = params.get("seed");

  const packResult =
    rawPack !== null ? IdentifierSchema.safeParse(rawPack) : null;
  const pack = packResult !== null && packResult.success ? packResult.data : null;

  let version: number | null = null;
  if (rawVersion !== null && /^\d+$/.test(rawVersion)) {
    const parsed = Number.parseInt(rawVersion, 10);
    if (Number.isSafeInteger(parsed) && parsed >= 1) {
      version = parsed;
    }
  }

  const seed =
    rawSeed !== null && SEED_PARAM_PATTERN.test(rawSeed) ? rawSeed : null;

  return { pack, version, seed };
}

export function hasPackVersionMismatch(
  requestedVersion: number | null,
  loadedVersion: number,
): boolean {
  return requestedVersion !== null && requestedVersion !== loadedVersion;
}

// >>> AUCTION URL HELPERS
export interface AuctionUrlParams extends KeepCutUrlParams {
  bidding: "open" | "sealed";
  fast: boolean;
}

export function buildAuctionUrl(
  slug: string,
  version: number,
  seed: string,
  options?: { bidding?: "open" | "sealed"; fast?: boolean; origin?: string },
): string {
  const params = new URLSearchParams();
  params.set("pack", slug);
  params.set("v", String(version));
  params.set("seed", seed);
  if (options?.bidding === "sealed") {
    params.set("bidding", "sealed");
  }
  if (options?.fast === true) {
    params.set("fast", "1");
  }
  const path = `/play/auction?${params.toString()}`;
  const origin = options?.origin;
  return origin !== undefined && origin.length > 0
    ? `${origin.replace(/\/+$/, "")}${path}`
    : path;
}

export function parseAuctionUrl(search: string): AuctionUrlParams {
  const base = parseKeepCutUrl(search);
  const params = new URLSearchParams(search);
  const bidding = params.get("bidding") === "sealed" ? "sealed" : "open";
  const fast = params.get("fast") === "1";
  return { ...base, bidding, fast };
}

// >>> GENERIC MODE URL HELPERS (SECTION 8)
export interface ModeUrlParams extends KeepCutUrlParams {
  size: 12 | 15 | null;
  budget: number | null;
}

export function buildModeUrl(
  modeSlug: string,
  packSlug: string,
  version: number,
  seed: string,
  options?: { size?: 12 | 15; budget?: number; origin?: string },
): string {
  const params = new URLSearchParams();
  params.set("pack", packSlug);
  params.set("v", String(version));
  params.set("seed", seed);
  if (options?.size !== undefined) {
    params.set("size", String(options.size));
  }
  if (options?.budget !== undefined) {
    params.set("budget", String(options.budget));
  }
  const path = `/play/${modeSlug}?${params.toString()}`;
  const origin = options?.origin;
  return origin !== undefined && origin.length > 0
    ? `${origin.replace(/\/+$/, "")}${path}`
    : path;
}

export function parseModeUrl(search: string): ModeUrlParams {
  const base = parseKeepCutUrl(search);
  const params = new URLSearchParams(search);
  const rawSize = params.get("size");
  const size: 12 | 15 | null =
    rawSize === "15" ? 15 : rawSize === "12" ? 12 : null;
  const rawBudget = params.get("budget");
  let budget: number | null = null;
  if (rawBudget !== null && /^\d+$/.test(rawBudget)) {
    const parsed = Number.parseInt(rawBudget, 10);
    if (Number.isSafeInteger(parsed) && parsed >= 4 && parsed <= 50) {
      budget = parsed;
    }
  }
  return { ...base, size, budget };
}
