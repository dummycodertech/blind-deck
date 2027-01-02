import type {
  BlueprintSlot,
  EntityItem,
  EntityPoolPack,
  Level,
  SlotBlueprintPack,
  SlotOption,
} from "../schemas/pack.ts";
import { buildSeedString, createSeededRng, shuffle } from "./rng.ts";
import type {
  BriefcaseRoundSample,
  BudgetSlotSample,
  DeckSize,
  EngineError,
  Rng,
  SamplerMode,
} from "./types.ts";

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

function modeAllowsTraps(mode: SamplerMode): boolean {
  return mode === "twoBucket" || mode === "keep_cut";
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
  const allowTraps = modeAllowsTraps(mode);
  const targetTraps = allowTraps ? curve.traps : 0;
  const eliteCount =
    curve.eliteMin + Math.floor(rng() * (curve.eliteMax - curve.eliteMin + 1));
  const remainder = size - eliteCount - targetTraps - curve.weak;
  const tier4Target = Math.ceil(remainder / 2);
  const tier3Target = Math.floor(remainder / 2);

  // Draw table traps ONLY for Keep 5 / Cut 5; all other entity-pool modes deal zero traps.
  const tableTraps = allowTraps ? takeUpTo(trapPool, targetTraps) : [];
  let trapDeficit = targetTraps - tableTraps.length;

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

  // Only fall back to unused traps when non-trap items cannot fill the deck.
  const remainingNeeded = size - (tableTraps.length + otherItems.length);
  if (remainingNeeded > 0) {
    if (!allowTraps) {
      for (const tier of ALL_TIERS) {
        if (otherItems.length >= size) break;
        const extra = takeUpTo(tierPools[tier], size - (tableTraps.length + otherItems.length));
        otherItems.push(...extra);
      }
    }
    const stillNeeded = size - (tableTraps.length + otherItems.length);
    if (stillNeeded > 0) {
      otherItems.push(...takeUpTo(trapPool, stillNeeded));
    }
  }

  const deck = isTwoBucketMode(mode)
    ? placeTwoBucketDeck(tableTraps, otherItems, size, rng)
    : shuffle([...tableTraps, ...otherItems], rng);

  return { ok: true, deck };
}

// >>> BLUEPRINT SAMPLERS (SECTION 5.2)
export type BudgetSampleResult =
  | { ok: true; deck: BudgetSlotSample[] }
  | { ok: false; error: EngineError };

export type BriefcaseSampleResult =
  | { ok: true; deck: BriefcaseRoundSample[] }
  | { ok: false; error: EngineError };

function compareOptionById(a: SlotOption, b: SlotOption): number {
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

function cloneOption(opt: SlotOption): SlotOption {
  const copy: SlotOption = {
    id: opt.id,
    name: opt.name,
    cost: opt.cost,
  };
  if (opt.subtitle !== undefined) copy.subtitle = opt.subtitle;
  if (opt.image !== undefined) copy.image = opt.image;
  if (opt.wikiTitle !== undefined) copy.wikiTitle = opt.wikiTitle;
  if (opt.powerScore !== undefined) copy.powerScore = opt.powerScore;
  if (opt.sabotage !== undefined) copy.sabotage = opt.sabotage;
  return copy;
}

function pickOnePerCost(
  slot: BlueprintSlot,
  rng: Rng,
): { ok: true; picked: SlotOption[]; remaining: SlotOption[] } | { ok: false; error: EngineError } {
  const sortedOptions = slot.options.slice().sort(compareOptionById);
  const byCost: Record<Level, SlotOption[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  const seenIds = new Set<string>();

  for (const opt of sortedOptions) {
    if (seenIds.has(opt.id)) {
      return {
        ok: false,
        error: {
          code: "DUPLICATE_OPTION_ID",
          message: `Duplicate option id "${opt.id}" in slot "${slot.id}"`,
        },
      };
    }
    seenIds.add(opt.id);
    byCost[opt.cost].push(opt);
  }

  const picked: SlotOption[] = [];
  const pickedIds = new Set<string>();
  for (const cost of [1, 2, 3, 4, 5] as const) {
    const pool = shuffle(byCost[cost], rng);
    const chosen = pool[0];
    if (chosen === undefined) {
      return {
        ok: false,
        error: {
          code: "MISSING_COST",
          message: `Slot "${slot.id}" is missing an option with cost ${cost}`,
        },
      };
    }
    picked.push(cloneOption(chosen));
    pickedIds.add(chosen.id);
  }

  const remaining = sortedOptions.filter((opt) => !pickedIds.has(opt.id));
  return { ok: true, picked, remaining };
}

export function sampleBudgetDeck(
  pack: Pick<SlotBlueprintPack, "id" | "version" | "slots">,
  seed: string,
): BudgetSampleResult {
  if (pack.slots.length < 4) {
    return {
      ok: false,
      error: {
        code: "INSUFFICIENT_SLOTS",
        message: `Budget mode needs at least 4 slots (got ${pack.slots.length})`,
      },
    };
  }

  const seedString = buildSeedString(pack.id, pack.version, "budget", seed);
  const rng = createSeededRng(seedString);

  let selectedIndices: number[];
  if (pack.slots.length === 4) {
    selectedIndices = [0, 1, 2, 3];
  } else {
    // Shuffle slot IDs deterministically while preserving original pack order.
    const indexed = pack.slots.map((slot, index) => ({ id: slot.id, index }));
    indexed.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const chosen = shuffle(indexed, rng).slice(0, 4);
    selectedIndices = chosen.map((item) => item.index).sort((a, b) => a - b);
  }

  const deck: BudgetSlotSample[] = [];
  for (const slotIndex of selectedIndices) {
    const slot = pack.slots[slotIndex];
    if (slot === undefined) continue;
    const picked = pickOnePerCost(slot, rng);
    if (!picked.ok) {
      return picked;
    }
    deck.push({
      slotId: slot.id,
      label: slot.label,
      options: picked.picked,
    });
  }

  return { ok: true, deck };
}

export function sampleBriefcaseDeck(
  pack: Pick<SlotBlueprintPack, "id" | "version" | "slots">,
  seed: string,
): BriefcaseSampleResult {
  if (pack.slots.length < 4 || pack.slots.length > 5) {
    return {
      ok: false,
      error: {
        code: "INVALID_SLOT_COUNT",
        message: `Briefcase mode requires 4 or 5 slots (got ${pack.slots.length})`,
      },
    };
  }

  const seedString = buildSeedString(pack.id, pack.version, "briefcase", seed);
  const rng = createSeededRng(seedString);

  const deck: BriefcaseRoundSample[] = [];
  for (const slot of pack.slots) {
    const picked = pickOnePerCost(slot, rng);
    if (!picked.ok) {
      return picked;
    }
    const remaining = picked.remaining;
    if (remaining.length === 0) {
      return {
        ok: false,
        error: {
          code: "INSUFFICIENT_OPTIONS",
          message: `Slot "${slot.id}" needs at least 6 options for briefcase mode`,
        },
      };
    }

    const sabotagePool = shuffle(
      remaining.filter((opt) => opt.sabotage === true),
      rng,
    );
    const midPool = shuffle(
      remaining.filter((opt) => opt.cost >= 2 && opt.cost <= 4),
      rng,
    );
    const fallbackPool = shuffle(remaining, rng);
    const sixth = sabotagePool[0] ?? midPool[0] ?? fallbackPool[0];
    if (sixth === undefined) {
      return {
        ok: false,
        error: {
          code: "INSUFFICIENT_OPTIONS",
          message: `Slot "${slot.id}" could not pick a 6th briefcase option`,
        },
      };
    }

    const sixCases = shuffle([...picked.picked, cloneOption(sixth)], rng);
    deck.push({
      slotId: slot.id,
      label: slot.label,
      cases: sixCases,
    });
  }

  return { ok: true, deck };
}
