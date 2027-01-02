import { sanitizeTags } from "../utils/sanitizePlayCard.ts";
import type {
  Engine,
  Result,
  Rng,
  TwoBucketAction,
  TwoBucketConfig,
  TwoBucketForcedInfo,
  TwoBucketId,
  TwoBucketItem,
  TwoBucketPublicItem,
  TwoBucketRevealedItem,
  TwoBucketState,
  TwoBucketSummary,
  TwoBucketView,
} from "./types.ts";

// >>> ITEM PROJECTION HELPERS
function toPublicItem(item: TwoBucketItem): TwoBucketPublicItem {
  const pub: TwoBucketPublicItem = {
    id: item.id,
    name: item.name,
    tags: sanitizeTags(item.tags),
  };
  if (item.subtitle !== undefined) {
    pub.subtitle = item.subtitle;
  }
  if (item.image !== undefined) {
    pub.image = item.image;
  }
  if (item.wikiTitle !== undefined) {
    pub.wikiTitle = item.wikiTitle;
  }
  return pub;
}

function toRevealedItem(item: TwoBucketItem): TwoBucketRevealedItem {
  const revealed: TwoBucketRevealedItem = {
    ...toPublicItem(item),
    tier: item.tier,
  };
  if (item.sabotage !== undefined) {
    revealed.sabotage = item.sabotage;
  }
  if (item.catch !== undefined) {
    revealed.catch = item.catch;
  }
  if (item.revealNote !== undefined) {
    revealed.revealNote = item.revealNote;
  }
  return revealed;
}

function cloneItem(item: TwoBucketItem): TwoBucketItem {
  const copy: TwoBucketItem = {
    id: item.id,
    name: item.name,
    tier: item.tier,
    tags: item.tags.slice(),
  };
  if (item.subtitle !== undefined) {
    copy.subtitle = item.subtitle;
  }
  if (item.image !== undefined) {
    copy.image = item.image;
  }
  if (item.wikiTitle !== undefined) {
    copy.wikiTitle = item.wikiTitle;
  }
  if (item.sabotage !== undefined) {
    copy.sabotage = item.sabotage;
  }
  if (item.catch !== undefined) {
    copy.catch = item.catch;
  }
  if (item.revealNote !== undefined) {
    copy.revealNote = item.revealNote;
  }
  return copy;
}

// >>> FORCED MOVE HELPER
function getForcedInfo(state: TwoBucketState): TwoBucketForcedInfo | null {
  if (isOver(state)) {
    return null;
  }
  const keepFull = state.keep.length >= state.config.capacity;
  const cutFull = state.cut.length >= state.config.capacity;

  if (cutFull && !keepFull) {
    return { bucket: "keep", banner: state.config.forcedKeepBanner };
  }
  if (keepFull && !cutFull) {
    return { bucket: "cut", banner: state.config.forcedCutBanner };
  }
  return null;
}

function isValidAction(action: unknown): action is TwoBucketAction {
  if (typeof action !== "object" || action === null) {
    return false;
  }
  const candidate = action as Record<string, unknown>;
  return (
    candidate["type"] === "place" &&
    (candidate["bucket"] === "keep" || candidate["bucket"] === "cut")
  );
}

// >>> ENGINE FUNCTIONS
function init(
  deck: TwoBucketItem[],
  config: TwoBucketConfig,
): TwoBucketState {
  return {
    config: { ...config },
    deck: deck.map(cloneItem),
    currentIndex: 0,
    keep: [],
    cut: [],
    history: [],
  };
}

function isOver(state: TwoBucketState): boolean {
  return state.currentIndex >= state.deck.length;
}

function legalActions(
  state: TwoBucketState,
  _playerId: string,
): TwoBucketAction[] {
  if (isOver(state)) {
    return [];
  }
  const forced = getForcedInfo(state);
  if (forced !== null) {
    return [{ type: "place", bucket: forced.bucket }];
  }
  const actions: TwoBucketAction[] = [];
  if (state.keep.length < state.config.capacity) {
    actions.push({ type: "place", bucket: "keep" });
  }
  if (state.cut.length < state.config.capacity) {
    actions.push({ type: "place", bucket: "cut" });
  }
  return actions;
}

function reduce(
  state: TwoBucketState,
  action: TwoBucketAction,
): Result<TwoBucketState> {
  if (!isValidAction(action)) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Action must be { type: 'place', bucket: 'keep' | 'cut' }",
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

  const bucket: TwoBucketId = action.bucket;
  const targetLength = bucket === "keep" ? state.keep.length : state.cut.length;
  if (targetLength >= state.config.capacity) {
    return {
      ok: false,
      error: {
        code: "BUCKET_FULL",
        message: `Bucket "${bucket}" is already full`,
      },
    };
  }

  const forced = getForcedInfo(state) !== null;
  const code = bucket === "keep" ? state.config.keepCode : state.config.cutCode;

  const nextKeep = bucket === "keep" ? [...state.keep, currentItem] : state.keep.slice();
  const nextCut = bucket === "cut" ? [...state.cut, currentItem] : state.cut.slice();

  return {
    ok: true,
    state: {
      config: state.config,
      deck: state.deck,
      currentIndex: state.currentIndex + 1,
      keep: nextKeep,
      cut: nextCut,
      history: [
        ...state.history,
        {
          itemId: currentItem.id,
          bucket,
          forced,
          code,
        },
      ],
    },
  };
}

function autoAction(
  state: TwoBucketState,
  playerId: string,
  rng: Rng,
): TwoBucketAction {
  const actions = legalActions(state, playerId);
  if (actions.length === 0) {
    return { type: "place", bucket: "keep" };
  }
  if (actions.length === 1) {
    return actions[0]!; // length === 1
  }
  const index = Math.floor(rng() * actions.length);
  return actions[index] ?? actions[0]!; // length >= 2, clamped fallback to index 0
}

function summary(state: TwoBucketState): TwoBucketSummary {
  return {
    mode: state.config.mode,
    basis: state.config.basis,
    kept: state.keep.map(toRevealedItem),
    cut: state.cut.map(toRevealedItem),
    sequence: state.history.map((entry) => entry.code),
    forcedCount: state.history.filter((entry) => entry.forced).length,
  };
}

function view(state: TwoBucketState, _playerId: string): TwoBucketView {
  const over = isOver(state);
  const current = over ? undefined : state.deck[state.currentIndex];

  return {
    isOver: over,
    config: { ...state.config },
    currentIndex: state.currentIndex,
    totalItems: state.deck.length,
    keepCount: state.keep.length,
    cutCount: state.cut.length,
    keepCapacity: state.config.capacity,
    cutCapacity: state.config.capacity,
    currentItem: current === undefined ? null : toPublicItem(current),
    forced: over ? null : getForcedInfo(state),
    kept: state.keep.map(toPublicItem),
    cut: state.cut.map(toPublicItem),
    sequence: state.history.map((entry) => entry.code),
    summary: over ? summary(state) : null,
  };
}

export const twoBucketEngine: Engine<
  TwoBucketConfig,
  TwoBucketItem[],
  TwoBucketState,
  TwoBucketAction,
  TwoBucketView,
  TwoBucketSummary
> = {
  init,
  reduce,
  legalActions,
  autoAction,
  view,
  isOver,
  summary,
};
