import type { SlotOption } from "../schemas/pack.ts";
import type {
  BriefcaseAction,
  BriefcaseCaseView,
  BriefcaseConfig,
  BriefcasePublicItemNoCost,
  BriefcaseRevealedCase,
  BriefcaseRoundRecord,
  BriefcaseRoundReveal,
  BriefcaseRoundSample,
  BriefcaseState,
  BriefcaseSummary,
  BriefcaseView,
  Engine,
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
  if (opt.catch !== undefined) copy.catch = opt.catch;
  if (opt.revealNote !== undefined) copy.revealNote = opt.revealNote;
  return copy;
}

function toPublicNoCost(opt: SlotOption): BriefcasePublicItemNoCost {
  const pub: BriefcasePublicItemNoCost = {
    id: opt.id,
    name: opt.name,
  };
  if (opt.subtitle !== undefined) pub.subtitle = opt.subtitle;
  if (opt.image !== undefined) pub.image = opt.image;
  if (opt.wikiTitle !== undefined) pub.wikiTitle = opt.wikiTitle;
  return pub;
}

function isValidCaseIndex(value: unknown, count: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < count;
}

function isValidAction(action: unknown): action is BriefcaseAction {
  if (typeof action !== "object" || action === null) return false;
  const candidate = action as Record<string, unknown>;
  const type = candidate["type"];
  if (type === "lock") return true;
  if (type === "open" || type === "swap" || type === "openAndLock") {
    return typeof candidate["caseIndex"] === "number" && Number.isInteger(candidate["caseIndex"]);
  }
  return false;
}

export function buildBriefcaseRoundReveal(
  state: BriefcaseState,
  roundIndex: number,
): BriefcaseRoundReveal | null {
  const record = state.rounds[roundIndex];
  const sample = state.deck[roundIndex];
  if (record === undefined || sample === undefined) {
    return null;
  }

  const cases: BriefcaseRevealedCase[] = sample.cases.map((opt, idx) => {
    let relation: BriefcaseRevealedCase["relation"] = "unpicked";
    if (record.swappedCaseIndex !== null && idx === record.swappedCaseIndex) {
      relation = "swapped";
    } else if (idx === record.originalCaseIndex) {
      relation = "original";
    }
    return {
      caseIndex: idx,
      caseNumber: idx + 1,
      option: cloneOption(opt),
      relation,
    };
  });

  return {
    slotId: record.slotId,
    label: record.label,
    originalCaseIndex: record.originalCaseIndex,
    swappedCaseIndex: record.swappedCaseIndex,
    lockedCaseIndex: record.lockedCaseIndex,
    cases,
  };
}

// >>> ENGINE FUNCTIONS
function init(
  deck: BriefcaseRoundSample[],
  config: BriefcaseConfig,
): BriefcaseState {
  return {
    config: { ...config },
    deck: deck.map((round) => ({
      slotId: round.slotId,
      label: round.label,
      cases: round.cases.map(cloneOption),
    })),
    currentIndex: 0,
    openedCaseIndex: null,
    rounds: [],
  };
}

function isOver(state: BriefcaseState): boolean {
  return state.currentIndex >= state.deck.length;
}

function legalActions(state: BriefcaseState, _playerId: string): BriefcaseAction[] {
  if (isOver(state)) return [];
  const round = state.deck[state.currentIndex];
  if (round === undefined) return [];

  if (state.openedCaseIndex === null) {
    return round.cases.map((_, idx) => ({ type: "open", caseIndex: idx }));
  }

  const actions: BriefcaseAction[] = [{ type: "lock" }];
  for (let i = 0; i < round.cases.length; i += 1) {
    if (i !== state.openedCaseIndex) {
      actions.push({ type: "swap", caseIndex: i });
    }
  }
  return actions;
}

function reduce(
  state: BriefcaseState,
  action: BriefcaseAction,
): Result<BriefcaseState> {
  if (!isValidAction(action)) {
    return {
      ok: false,
      error: {
        code: "INVALID_ACTION",
        message: "Invalid briefcase action",
      },
    };
  }
  if (isOver(state)) {
    return {
      ok: false,
      error: {
        code: "GAME_OVER",
        message: "All briefcase rounds are complete",
      },
    };
  }

  const round = state.deck[state.currentIndex];
  if (round === undefined) {
    return {
      ok: false,
      error: {
        code: "MISSING_ROUND",
        message: "Current briefcase round could not be found",
      },
    };
  }

  if (action.type === "open") {
    if (state.openedCaseIndex !== null) {
      return {
        ok: false,
        error: {
          code: "CASE_ALREADY_OPEN",
          message: "Lock or swap the already opened case",
        },
      };
    }
    if (!isValidCaseIndex(action.caseIndex, round.cases.length)) {
      return {
        ok: false,
        error: {
          code: "INVALID_CASE",
          message: `Case index ${action.caseIndex} is out of bounds`,
        },
      };
    }
    return {
      ok: true,
      state: {
        ...state,
        openedCaseIndex: action.caseIndex,
      },
    };
  }

  if (action.type === "openAndLock") {
    if (state.openedCaseIndex !== null) {
      return {
        ok: false,
        error: {
          code: "CASE_ALREADY_OPEN",
          message: "Cannot openAndLock when a case is already open",
        },
      };
    }
    if (!isValidCaseIndex(action.caseIndex, round.cases.length)) {
      return {
        ok: false,
        error: {
          code: "INVALID_CASE",
          message: `Case index ${action.caseIndex} is out of bounds`,
        },
      };
    }
    const picked = round.cases[action.caseIndex]!; // validated above
    const record: BriefcaseRoundRecord = {
      slotId: round.slotId,
      label: round.label,
      originalCaseIndex: action.caseIndex,
      swappedCaseIndex: null,
      lockedCaseIndex: action.caseIndex,
      pickedOption: cloneOption(picked),
    };
    return {
      ok: true,
      state: {
        ...state,
        currentIndex: state.currentIndex + 1,
        openedCaseIndex: null,
        rounds: [...state.rounds, record],
      },
    };
  }

  if (action.type === "lock") {
    if (state.openedCaseIndex === null) {
      return {
        ok: false,
        error: {
          code: "NO_OPEN_CASE",
          message: "Open a case before locking",
        },
      };
    }
    const picked = round.cases[state.openedCaseIndex];
    if (picked === undefined) {
      return {
        ok: false,
        error: {
          code: "INVALID_CASE",
          message: "Opened case could not be found",
        },
      };
    }
    const record: BriefcaseRoundRecord = {
      slotId: round.slotId,
      label: round.label,
      originalCaseIndex: state.openedCaseIndex,
      swappedCaseIndex: null,
      lockedCaseIndex: state.openedCaseIndex,
      pickedOption: cloneOption(picked),
    };
    return {
      ok: true,
      state: {
        ...state,
        currentIndex: state.currentIndex + 1,
        openedCaseIndex: null,
        rounds: [...state.rounds, record],
      },
    };
  }

  // swap
  if (state.openedCaseIndex === null) {
    return {
      ok: false,
      error: {
        code: "NO_OPEN_CASE",
        message: "Open a case before swapping",
      },
    };
  }
  if (!isValidCaseIndex(action.caseIndex, round.cases.length)) {
    return {
      ok: false,
      error: {
        code: "INVALID_CASE",
        message: `Case index ${action.caseIndex} is out of bounds`,
      },
    };
  }
  if (action.caseIndex === state.openedCaseIndex) {
    return {
      ok: false,
      error: {
        code: "SAME_CASE_SWAP",
        message: "Choose a different closed case to swap into",
      },
    };
  }

  const swappedOption = round.cases[action.caseIndex]!; // validated above
  const record: BriefcaseRoundRecord = {
    slotId: round.slotId,
    label: round.label,
    originalCaseIndex: state.openedCaseIndex,
    swappedCaseIndex: action.caseIndex,
    lockedCaseIndex: action.caseIndex,
    pickedOption: cloneOption(swappedOption),
  };
  return {
    ok: true,
    state: {
      ...state,
      currentIndex: state.currentIndex + 1,
      openedCaseIndex: null,
      rounds: [...state.rounds, record],
    },
  };
}

function autoAction(
  state: BriefcaseState,
  _playerId: string,
  rng: Rng,
): BriefcaseAction {
  // Always lock the already-opened case on timeout instead of picking a new random one.
  if (state.openedCaseIndex !== null) {
    return { type: "lock" };
  }
  const round = state.deck[state.currentIndex];
  const count = round?.cases.length ?? 6;
  const idx = Math.min(count - 1, Math.floor(rng() * count));
  return { type: "openAndLock", caseIndex: idx };
}

function summary(state: BriefcaseState): BriefcaseSummary {
  const reveals: BriefcaseRoundReveal[] = [];
  let totalCost = 0;
  let totalPower = 0;

  for (let i = 0; i < state.rounds.length; i += 1) {
    const rev = buildBriefcaseRoundReveal(state, i);
    if (rev !== null) reveals.push(rev);
    const rec = state.rounds[i];
    if (rec !== undefined) {
      totalCost += rec.pickedOption.cost;
      totalPower += rec.pickedOption.powerScore ?? 0;
    }
  }

  return {
    basis: state.config.basis,
    rounds: reveals,
    totalCost,
    totalPower: state.config.basis === "objective" ? totalPower : null,
  };
}

function view(state: BriefcaseState, _playerId: string): BriefcaseView {
  const over = isOver(state);
  const round = over ? undefined : state.deck[state.currentIndex];

  const cases: BriefcaseCaseView[] =
    round === undefined
      ? []
      : round.cases.map((opt, idx) => {
          const isOpen = state.openedCaseIndex === idx;
          return {
            caseIndex: idx,
            caseNumber: idx + 1,
            status: isOpen ? "opened" : "closed",
            item: isOpen ? toPublicNoCost(opt) : null,
          };
        });

  return {
    isOver: over,
    basis: state.config.basis,
    currentIndex: state.currentIndex,
    totalRounds: state.deck.length,
    currentLabel: round?.label ?? null,
    openedCaseIndex: state.openedCaseIndex,
    cases,
    summary: over ? summary(state) : null,
  };
}

export const briefcaseEngine: Engine<
  BriefcaseConfig,
  BriefcaseRoundSample[],
  BriefcaseState,
  BriefcaseAction,
  BriefcaseView,
  BriefcaseSummary
> = {
  init,
  reduce,
  legalActions,
  autoAction,
  view,
  isOver,
  summary,
};
