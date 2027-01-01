import type { SlotOption } from "../schemas/pack.ts";
import type {
  BudgetAction,
  BudgetConfig,
  BudgetOptionView,
  BudgetPickRecord,
  BudgetSlotSample,
  BudgetState,
  BudgetSummary,
  BudgetView,
  Engine,
  EngineError,
  Result,
  Rng,
} from "./types.ts";

// >>> HELPERS
function cloneOption(opt: SlotOption): SlotOption {
  const copy: SlotOption = { id: opt.id, name: opt.name, cost: opt.cost };
  if (opt.subtitle !== undefined) copy.subtitle = opt.subtitle;
  if (opt.image !== undefined) copy.image = opt.image;
  if (opt.wikiTitle !== undefined) copy.wikiTitle = opt.wikiTitle;
  if (opt.powerScore !== undefined) copy.powerScore = opt.powerScore;
  if (opt.sabotage !== undefined) copy.sabotage = opt.sabotage;
  return copy;
}

export function validateBudgetConfig(
  budget: number,
  slotCount: number,
): EngineError | null {
  if (!Number.isInteger(budget) || budget < slotCount) {
    return {
      code: "INVALID_BUDGET",
      message: `Budget (${budget}) must be an integer >= slot count (${slotCount})`,
    };
  }
  return null;
}

export function getMaxAffordable(
  wallet: number,
  totalLevels: number,
  currentIndex: number,
): number {
  const levelsRemainingAfter = Math.max(0, totalLevels - currentIndex - 1);
  return wallet - levelsRemainingAfter;
}

function isValidAction(action: unknown): action is BudgetAction {
  if (typeof action !== "object" || action === null) return false;
  const candidate = action as Record<string, unknown>;
  return candidate["type"] === "buy" && typeof candidate["optionId"] === "string";
}

// >>> ENGINE FUNCTIONS
function init(deck: BudgetSlotSample[], config: BudgetConfig): BudgetState {
  return {
    config: { ...config },
    deck: deck.map((slot) => ({
      slotId: slot.slotId,
      label: slot.label,
      options: slot.options.map(cloneOption),
    })),
    currentIndex: 0,
    wallet: config.budget,
    picks: [],
  };
}

function isOver(state: BudgetState): boolean {
  return state.currentIndex >= state.deck.length;
}

function legalActions(state: BudgetState, _playerId: string): BudgetAction[] {
  if (isOver(state)) return [];
  const slot = state.deck[state.currentIndex];
  if (slot === undefined) return [];
  const maxAffordable = getMaxAffordable(
    state.wallet,
    state.deck.length,
    state.currentIndex,
  );
  return slot.options
    .filter((opt) => opt.cost <= maxAffordable)
    .map((opt) => ({ type: "buy", optionId: opt.id }));
}

function reduce(state: BudgetState, action: BudgetAction): Result<BudgetState> {
  if (!isValidAction(action)) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Action must be { type: 'buy', optionId: string }",
      },
    };
  }
  if (isOver(state)) {
    return {
      ok: false,
      error: {
        code: "GAME_OVER",
        message: "All budget levels are complete",
      },
    };
  }

  const slot = state.deck[state.currentIndex];
  if (slot === undefined) {
    return {
      ok: false,
      error: {
        code: "MISSING_LEVEL",
        message: "Current budget level could not be found",
      },
    };
  }

  const option = slot.options.find((opt) => opt.id === action.optionId);
  if (option === undefined) {
    return {
      ok: false,
      error: {
        code: "INVALID_OPTION",
        message: `Option "${action.optionId}" is not in level "${slot.label}"`,
      },
    };
  }

  const maxAffordable = getMaxAffordable(
    state.wallet,
    state.deck.length,
    state.currentIndex,
  );
  if (option.cost > maxAffordable) {
    return {
      ok: false,
      error: {
        code: "KEEP_RESERVE",
        message: "Keep $1 per level",
      },
    };
  }

  const pick: BudgetPickRecord = {
    slotId: slot.slotId,
    label: slot.label,
    option: cloneOption(option),
  };

  return {
    ok: true,
    state: {
      ...state,
      currentIndex: state.currentIndex + 1,
      wallet: state.wallet - option.cost,
      picks: [...state.picks, pick],
    },
  };
}

function autoAction(
  state: BudgetState,
  _playerId: string,
  _rng: Rng,
): BudgetAction {
  const slot = state.deck[state.currentIndex];
  if (slot === undefined) {
    return { type: "buy", optionId: "" };
  }
  const oneDollar = slot.options.find((opt) => opt.cost === 1) ?? slot.options[0];
  return { type: "buy", optionId: oneDollar?.id ?? "" };
}

function summary(state: BudgetState): BudgetSummary {
  const cheapestPickIds: string[] = [];
  const valueStealIds: string[] = [];
  let totalPower = 0;

  for (const pick of state.picks) {
    if (pick.option.cost <= 2) {
      cheapestPickIds.push(pick.option.id);
    }
    if (state.config.basis === "objective") {
      const power = pick.option.powerScore ?? 0;
      totalPower += power;
      if (power - pick.option.cost >= 2) {
        valueStealIds.push(pick.option.id);
      }
    }
  }

  return {
    basis: state.config.basis,
    startingBudget: state.config.budget,
    totalSpend: state.config.budget - state.wallet,
    remainingBudget: state.wallet,
    picks: state.picks.map((pick) => ({
      slotId: pick.slotId,
      label: pick.label,
      option: cloneOption(pick.option),
    })),
    cheapestPickIds,
    valueStealIds,
    totalPower: state.config.basis === "objective" ? totalPower : null,
  };
}

function view(state: BudgetState, _playerId: string): BudgetView {
  const over = isOver(state);
  const slot = over ? undefined : state.deck[state.currentIndex];
  const maxAffordable = over
    ? 0
    : getMaxAffordable(state.wallet, state.deck.length, state.currentIndex);

  const options: BudgetOptionView[] =
    slot === undefined
      ? []
      : slot.options.map((opt) => {
          const affordable = opt.cost <= maxAffordable;
          const pub: BudgetOptionView = {
            id: opt.id,
            name: opt.name,
            cost: opt.cost,
            affordable,
            disabledLabel: affordable ? null : "Keep $1 per level",
          };
          if (opt.subtitle !== undefined) pub.subtitle = opt.subtitle;
          if (opt.image !== undefined) pub.image = opt.image;
          if (opt.wikiTitle !== undefined) pub.wikiTitle = opt.wikiTitle;
          return pub;
        });

  // Never include powerScore or sabotage on prior picks before game end.
  const publicPicks: BudgetPickRecord[] = state.picks.map((pick) => {
    const cleanOpt: SlotOption = {
      id: pick.option.id,
      name: pick.option.name,
      cost: pick.option.cost,
    };
    if (pick.option.subtitle !== undefined) cleanOpt.subtitle = pick.option.subtitle;
    if (pick.option.image !== undefined) cleanOpt.image = pick.option.image;
    if (pick.option.wikiTitle !== undefined) cleanOpt.wikiTitle = pick.option.wikiTitle;
    return {
      slotId: pick.slotId,
      label: pick.label,
      option: over ? cloneOption(pick.option) : cleanOpt,
    };
  });

  return {
    isOver: over,
    basis: state.config.basis,
    startingBudget: state.config.budget,
    wallet: state.wallet,
    maxAffordable,
    currentIndex: state.currentIndex,
    totalLevels: state.deck.length,
    currentLabel: slot?.label ?? null,
    options,
    picks: publicPicks,
    summary: over ? summary(state) : null,
  };
}

export const budgetEngine: Engine<
  BudgetConfig,
  BudgetSlotSample[],
  BudgetState,
  BudgetAction,
  BudgetView,
  BudgetSummary
> = {
  init,
  reduce,
  legalActions,
  autoAction,
  view,
  isOver,
  summary,
};
