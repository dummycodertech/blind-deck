import type { EntityItem, EntityPoolPack, Level } from "../schemas/pack.ts";
import { buildSeedString, createSeededRng, shuffle } from "./rng.ts";
import type { DeckSize, EngineError, Rng, SamplerMode } from "./types.ts";

// >>> TYPES AND CURVE TABLE
export type SampleResult =
  | { ok: true; deck: EntityItem[] }
  | { ok: false; error: EngineError };

interface DeckCurveRow {
  eliteMin: number;
  eliteMax: number;
  traps: number;
  weak: number;
}

const DECK_CURVE: Record<DeckSize, DeckCurveRow> = {
  5: { eliteMin: 1, eliteMax: 2, traps: 1, weak: 0 },
  8: { eliteMin: 1, eliteMax: 2, traps: 1, weak: 1 },
  10: { eliteMin: 1, eliteMax: 3, traps: 1, weak: 1 },
  12: { eliteMin: 2, eliteMax: 3, traps: 1, weak: 2 },
  15: { eliteMin: 2, eliteMax: 4, traps: 2, weak: 2 },
};

const ALL_TIERS: readonly Level[] = [5, 4, 3, 2, 1];
const LATE_TRAP_PROBABILITY = 0.7;

function isSupportedDeckSize(size: number): size is DeckSize {
  return size === 5 || size === 8 || size === 10 || size === 12 || size === 15;
}

function isTwoBucketMode(mode: SamplerMode): boolean {
  return mode === "twoBucket" || mode === "keep_cut" || mode === "attack_defend";
}

// >>> BUCKET HELPERS
function compareById(a: EntityItem, b: EntityItem): number {
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

function takeUpTo(pool: EntityItem[], count: number): EntityItem[] {
  if (count <= 0) return [];
  const take = Math.min(count, pool.length);
  return pool.splice(0, take);
}

function getTierFallbackOrder(targetTier: Level): Level[] {
  const order: Level[] = [targetTier];
  for (let distance = 1; distance <= 4; distance += 1) {
    const lower = targetTier - distance;
    if (lower >= 1) {
      order.push(lower as Level);
    }
    const upper = targetTier + distance;
    if (upper <= 5) {
      order.push(upper as Level);
    }
  }
  return order;
}

function drawFromNearestTier(
  targetTier: Level,
  tierPools: Record<Level, EntityItem[]>,
): EntityItem | undefined {
  for (const candidateTier of getTierFallbackOrder(targetTier)) {
    const pool = tierPools[candidateTier];
    const next = pool.shift();
    if (next !== undefined) {
      return next;
    }
  }
  return undefined;
}

// >>> PLACEMENT
function placeTwoBucketDeck(
  tableTraps: readonly EntityItem[],
  otherItems: readonly EntityItem[],
  size: DeckSize,
  rng: Rng,
): EntityItem[] {
  const split = Math.ceil(size * 0.6);
  const earlyIndices = shuffle(
    Array.from({ length: split }, (_, idx) => idx),
    rng,
  );
  const lateIndices = shuffle(
    Array.from({ length: size - split }, (_, idx) => split + idx),
    rng,
  );

  const slots: Array<EntityItem | undefined> = Array.from(
    { length: size },
    () => undefined,
  );

  for (const trap of tableTraps) {
    const wantsLate = rng() < LATE_TRAP_PROBABILITY;
    const primary = wantsLate ? lateIndices : earlyIndices;
    const secondary = wantsLate ? earlyIndices : lateIndices;
    const targetIndex = primary.shift() ?? secondary.shift();
    if (targetIndex !== undefined) {
      slots[targetIndex] = trap;
    }
  }

  const remainingIndices = shuffle([...earlyIndices, ...lateIndices], rng);
  const shuffledOthers = shuffle(otherItems, rng);

  for (let i = 0; i < remainingIndices.length; i += 1) {
    const targetIndex = remainingIndices[i];
    const item = shuffledOthers[i];
    if (targetIndex !== undefined && item !== undefined) {
      slots[targetIndex] = item;
    }
  }

  return slots.filter((item): item is EntityItem => item !== undefined);
}

// >>> SAMPLER
export function sampleEntityDeck(
  pack: Pick<EntityPoolPack, "id" | "version" | "items">,
  size: number,
  mode: SamplerMode,
  seed: string,
): SampleResult {
  if (!isSupportedDeckSize(size)) {
    return {
      ok: false,
      error: {
        code: "INVALID_DECK_SIZE",
        message: `Unsupported deck size ${size}; expected 5, 8, 10, 12, or 15`,
      },
    };
  }

  if (pack.items.length < size) {
    return {
      ok: false,
      error: {
        code: "INSUFFICIENT_ITEMS",
        message: `Pack has ${pack.items.length} items, which is fewer than deck size ${size}`,
      },
    };
  }

  const seenIds = new Set<string>();
  for (const item of pack.items) {
    if (seenIds.has(item.id)) {
      return {
        ok: false,
        error: {
          code: "DUPLICATE_ITEM_ID",
          message: `Duplicate item id "${item.id}" in pack "${pack.id}"`,
        },
      };
    }
    seenIds.add(item.id);
  }

  const seedString = buildSeedString(pack.id, pack.version, mode, seed);
  const rng = createSeededRng(seedString);

  // Sort by id first so input JSON ordering never affects the sampled deck.
  const sortedItems = pack.items.slice().sort(compareById);

  const rawTrapPool: EntityItem[] = [];
  const rawTierPools: Record<Level, EntityItem[]> = {
    5: [],
    4: [],
    3: [],
    2: [],
    1: [],
  };

  for (const item of sortedItems) {
    if (item.sabotage === true) {
      rawTrapPool.push(item);
    } else {
      rawTierPools[item.tier].push(item);
    }
  }

  const trapPool = shuffle(rawTrapPool, rng);
  const tierPools: Record<Level, EntityItem[]> = {
    5: shuffle(rawTierPools[5], rng),
    4: shuffle(rawTierPools[4], rng),
    3: shuffle(rawTierPools[3], rng),
    2: shuffle(rawTierPools[2], rng),
    1: shuffle(rawTierPools[1], rng),
  };

  const curve = DECK_CURVE[size];
  const eliteCount =
    curve.eliteMin + Math.floor(rng() * (curve.eliteMax - curve.eliteMin + 1));
  const remainder = size - eliteCount - curve.traps - curve.weak;
  const tier4Target = Math.ceil(remainder / 2);
  const tier3Target = Math.floor(remainder / 2);

  // Draw table traps first; reserve own non-trap targets before resolving deficits.
  const tableTraps = takeUpTo(trapPool, curve.traps);
  let trapDeficit = curve.traps - tableTraps.length;

  const ownDraws: Record<Level, EntityItem[]> = {
    5: takeUpTo(tierPools[5], eliteCount),
    4: takeUpTo(tierPools[4], tier4Target),
    3: takeUpTo(tierPools[3], tier3Target),
    2: takeUpTo(tierPools[2], curve.weak),
    1: [],
  };

  const deficits: Record<Level, number> = {
    5: eliteCount - ownDraws[5].length,
    4: tier4Target - ownDraws[4].length,
    3: tier3Target - ownDraws[3].length,
    2: curve.weak - ownDraws[2].length,
    1: 0,
  };

  // Trap shortfall falls back to tier 1 first, then nearest available tier (tie lower).
  if (trapDeficit > 0) {
    const tier1Fallback = takeUpTo(tierPools[1], trapDeficit);
    tableTraps.push(...tier1Fallback);
    trapDeficit -= tier1Fallback.length;
    deficits[1] = trapDeficit;
  }

  for (let i = 0; i < deficits[1]; i += 1) {
    const fallback = drawFromNearestTier(1, tierPools);
    if (fallback !== undefined) {
      tableTraps.push(fallback);
    }
  }

  const otherItems: EntityItem[] = [
    ...ownDraws[5],
    ...ownDraws[4],
    ...ownDraws[3],
    ...ownDraws[2],
  ];

  for (const tier of ALL_TIERS) {
    if (tier === 1) continue;
    for (let i = 0; i < deficits[tier]; i += 1) {
      const fallback = drawFromNearestTier(tier, tierPools);
      if (fallback !== undefined) {
        otherItems.push(fallback);
      }
    }
  }

  // If non-trap items run out, fill remaining places with unused traps (not late-weighted).
  const remainingNeeded = size - (tableTraps.length + otherItems.length);
  if (remainingNeeded > 0) {
    otherItems.push(...takeUpTo(trapPool, remainingNeeded));
  }

  const deck = isTwoBucketMode(mode)
    ? placeTwoBucketDeck(tableTraps, otherItems, size, rng)
    : shuffle([...tableTraps, ...otherItems], rng);

  return { ok: true, deck };
}
