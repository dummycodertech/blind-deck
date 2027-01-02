import type { EntityItem } from "../schemas/pack.ts";
import { sanitizeTags } from "../utils/sanitizePlayCard.ts";
import type {
  Engine,
  PlacementAction,
  PlacementConfig,
  PlacementPublicSlotView,
  PlacementRevealedSlotSummary,
  PlacementSlotConfig,
  PlacementState,
  PlacementSummary,
  PlacementView,
  Result,
  Rng,
  TwoBucketPublicItem,
  TwoBucketRevealedItem,
} from "./types.ts";

// >>> ITEM PROJECTION HELPERS
function toPublicItem(item: EntityItem): TwoBucketPublicItem {
  const pub: TwoBucketPublicItem = {
    id: item.id,
    name: item.name,
    tags: sanitizeTags(item.tags),
  };
  if (item.subtitle !== undefined) pub.subtitle = item.subtitle;
  if (item.image !== undefined) pub.image = item.image;
  if (item.wikiTitle !== undefined) pub.wikiTitle = item.wikiTitle;
  return pub;
}

function toRevealedItem(item: EntityItem): TwoBucketRevealedItem {
  const rev: TwoBucketRevealedItem = {
    ...toPublicItem(item),
    tier: item.tier,
  };
  if (item.sabotage !== undefined) rev.sabotage = item.sabotage;
  if (item.catch !== undefined) rev.catch = item.catch;
  if (item.revealNote !== undefined) rev.revealNote = item.revealNote;
  return rev;
}

function cloneItem(item: EntityItem): EntityItem {
  const copy: EntityItem = {
    id: item.id,
    name: item.name,
    tier: item.tier,
    tags: item.tags.slice(),
  };
  if (item.subtitle !== undefined) copy.subtitle = item.subtitle;
  if (item.image !== undefined) copy.image = item.image;
  if (item.wikiTitle !== undefined) copy.wikiTitle = item.wikiTitle;
  if (item.sabotage !== undefined) copy.sabotage = item.sabotage;
  if (item.catch !== undefined) copy.catch = item.catch;
  if (item.revealNote !== undefined) copy.revealNote = item.revealNote;
  return copy;
}

function effectiveTier(item: EntityItem): number {
  return item.sabotage === true ? 0 : item.tier;
}

function isSlotFull(slot: PlacementSlotConfig, items: readonly EntityItem[]): boolean {
  return slot.capacity !== null && items.length >= slot.capacity;
}

function getFreeSlotIds(state: PlacementState): string[] {
  const free: string[] = [];
  for (const slot of state.config.slots) {
    const bucket = state.buckets[slot.id] ?? [];
    if (!isSlotFull(slot, bucket)) {
      free.push(slot.id);
    }
  }
  return free;
}

function computeChaosScore(state: PlacementState): number | null {
  if (!state.config.isRankMode || state.config.basis !== "objective") {
    return null;
  }

  const ordered: EntityItem[] = [];
  for (const slot of state.config.slots) {
    const items = state.buckets[slot.id] ?? [];
    for (const item of items) {
      ordered.push(item);
    }
  }

  let comparable = 0;
  let inverted = 0;
  for (let i = 0; i < ordered.length; i += 1) {
    const higher = ordered[i];
    if (higher === undefined) continue;
    const effHigh = effectiveTier(higher);
    for (let j = i + 1; j < ordered.length; j += 1) {
      const lower = ordered[j];
      if (lower === undefined) continue;
      const effLow = effectiveTier(lower);
      if (effHigh === effLow) continue;
      comparable += 1;
      if (effHigh < effLow) {
        inverted += 1;
      }
    }
  }

  return comparable === 0 ? 0 : Math.round((100 * inverted) / comparable);
}

function isValidAction(action: unknown): action is PlacementAction {
  if (typeof action !== "object" || action === null) {
    return false;
  }
  const candidate = action as Record<string, unknown>;
  return candidate["type"] === "place" && typeof candidate["slotId"] === "string";
}

// >>> ENGINE FUNCTIONS
function init(deck: EntityItem[], config: PlacementConfig): PlacementState {
  const buckets: Record<string, EntityItem[]> = {};
  for (const slot of config.slots) {
    buckets[slot.id] = [];
  }
  return {
    config: {
      ...config,
      slots: config.slots.map((s) => ({ ...s })),
    },
    deck: deck.map(cloneItem),
    currentIndex: 0,
    buckets,
    history: [],
  };
}

function isOver(state: PlacementState): boolean {
  return state.currentIndex >= state.deck.length;
}

function legalActions(state: PlacementState, _playerId: string): PlacementAction[] {
  if (isOver(state)) {
    return [];
  }
  return getFreeSlotIds(state).map((slotId) => ({ type: "place", slotId }));
}

function reduce(state: PlacementState, action: PlacementAction): Result<PlacementState> {
  if (!isValidAction(action)) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Action must be { type: 'place', slotId: string }",
      },
    };
  }

  if (isOver(state)) {
    return {
      ok: false,
      error: {
        code: "GAME_OVER",
        message: "No items remain in this round",
      },
    };
  }

  const slot = state.config.slots.find((s) => s.id === action.slotId);
  if (slot === undefined) {
    return {
      ok: false,
      error: {
        code: "INVALID_SLOT",
        message: `Unknown slot "${action.slotId}"`,
      },
    };
  }

  const existing = state.buckets[slot.id] ?? [];
  if (isSlotFull(slot, existing)) {
    return {
      ok: false,
      error: {
        code: "SLOT_FULL",
        message: `Slot "${slot.label}" is already full`,
      },
    };
  }

  const currentItem = state.deck[state.currentIndex];
  if (currentItem === undefined) {
    return {
      ok: false,
      error: {
        code: "MISSING_ITEM",
        message: "Current deck item could not be found",
      },
    };
  }

  const forced = getFreeSlotIds(state).length === 1;
  const nextBuckets: Record<string, EntityItem[]> = {};
  for (const [key, items] of Object.entries(state.buckets)) {
    nextBuckets[key] = key === slot.id ? [...items, currentItem] : items.slice();
  }

  return {
    ok: true,
    state: {
      config: state.config,
      deck: state.deck,
      currentIndex: state.currentIndex + 1,
      buckets: nextBuckets,
      history: [
        ...state.history,
        { itemId: currentItem.id, slotId: slot.id, forced },
      ],
    },
  };
}

function autoAction(
  state: PlacementState,
  playerId: string,
  rng: Rng,
): PlacementAction {
  const actions = legalActions(state, playerId);
  if (actions.length === 0) {
    const fallbackSlot = state.config.slots[0]?.id ?? "";
    return { type: "place", slotId: fallbackSlot };
  }
  if (actions.length === 1) {
    return actions[0]!; // length === 1
  }
  const index = Math.floor(rng() * actions.length);
  return actions[index] ?? actions[0]!; // length >= 2
}

function summary(state: PlacementState): PlacementSummary {
  const slots: PlacementRevealedSlotSummary[] = state.config.slots.map((slot) => ({
    id: slot.id,
    label: slot.label,
    capacity: slot.capacity,
    rankIndex: slot.rankIndex,
    targetTier: slot.targetTier,
    items: (state.buckets[slot.id] ?? []).map(toRevealedItem),
  }));

  const topItems = state.buckets[state.config.trapTopSlotId] ?? [];
  const topTrap = topItems.find((item) => item.sabotage === true);

  return {
    mode: state.config.mode,
    basis: state.config.basis,
    deckSize: state.config.deckSize,
    slots,
    chaosScore: computeChaosScore(state),
    topTrapBadge: topTrap !== undefined,
    topTrapItemName: topTrap?.name ?? null,
  };
}

function view(state: PlacementState, _playerId: string): PlacementView {
  const over = isOver(state);
  const current = over ? undefined : state.deck[state.currentIndex];
  const freeIds = over ? [] : getFreeSlotIds(state);
  const onlyFreeId = freeIds.length === 1 ? (freeIds[0] ?? null) : null;

  const slots: PlacementPublicSlotView[] = state.config.slots.map((slot) => {
    const rawItems = state.buckets[slot.id] ?? [];
    return {
      id: slot.id,
      label: slot.label,
      capacity: slot.capacity,
      items: rawItems.map(toPublicItem),
      isFull: isSlotFull(slot, rawItems),
      isOnlyRemainingSlot: onlyFreeId === slot.id,
    };
  });

  return {
    isOver: over,
    config: {
      ...state.config,
      slots: state.config.slots.map((s) => ({ ...s })),
    },
    currentIndex: state.currentIndex,
    totalItems: state.deck.length,
    currentItem: current === undefined ? null : toPublicItem(current),
    slots,
    forcedSlotId: onlyFreeId,
    summary: over ? summary(state) : null,
  };
}

export const cappedPlacementEngine: Engine<
  PlacementConfig,
  EntityItem[],
  PlacementState,
  PlacementAction,
  PlacementView,
  PlacementSummary
> = {
  init,
  reduce,
  legalActions,
  autoAction,
  view,
  isOver,
  summary,
};
