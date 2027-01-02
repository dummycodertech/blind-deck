import { createSeededRng, shuffle } from "../../engine/rng.ts";
import type { BriefcaseRoundSample, BudgetSlotSample } from "../../engine/types.ts";
import type { Level, SlotOption } from "../../schemas/pack.ts";
import type {
  BudgetLevel,
  CaseRound,
  CaseVerdictTier,
  LoadedPack,
  PackCard,
} from "../../types/pack.ts";

// >>> CONSTANTS
const CLASSIC_BUDGET_ROUND_META: readonly { id: string; label: string; prompt: string }[] = [
  { id: "core-anchor", label: "Core Anchor", prompt: "Pick #1: Build around your main anchor." },
  { id: "second-star", label: "Second Star", prompt: "Pick #2: Lock in a reliable co-star." },
  { id: "x-factor", label: "X-Factor", prompt: "Pick #3: Add upside or value steal." },
  { id: "wildcard-finisher", label: "Wildcard Finisher", prompt: "Pick #4: Close the roster with what is left." },
] as const;

const CLASSIC_CASE_ROUND_COUNT = 4;
const CASES_PER_ROUND = 6;
const TOTAL_CASE_CARDS_NEEDED = CLASSIC_CASE_ROUND_COUNT * CASES_PER_ROUND;

// >>> HELPERS
function tierToCaseVerdict(tier: number | undefined): CaseVerdictTier {
  if (tier !== undefined && tier >= 5) return "legend";
  if (tier !== undefined && tier >= 3) return "good";
  if (tier === 2) return "chaotic";
  return "cursed";
}

function clampLevel(raw: number): Level {
  if (raw <= 1) return 1;
  if (raw === 2) return 2;
  if (raw === 3) return 3;
  if (raw === 4) return 4;
  return 5;
}

function cardToBudgetOption(card: PackCard, cost: Level): SlotOption {
  const opt: SlotOption = {
    id: card.id,
    name: card.name,
    cost,
    powerScore: clampLevel(card.qualityTier ?? cost),
  };
  if (card.subtitle.length > 0) opt.subtitle = card.subtitle;
  if (card.image !== undefined) opt.image = card.image;
  return opt;
}

function cardToCaseOption(card: PackCard): SlotOption {
  const tier = clampLevel(card.qualityTier ?? 3);
  const opt: SlotOption = {
    id: card.id,
    name: card.name,
    cost: tier,
    powerScore: tier,
    sabotage: tierToCaseVerdict(tier) === "cursed",
  };
  if (card.subtitle.length > 0) opt.subtitle = card.subtitle;
  if (card.image !== undefined) opt.image = card.image;
  return opt;
}

// >>> BUDGET BUILDER: BESPOKE SCENARIO -> ENGINE DECK
export function budgetScenarioLevelsToDeck(
  levels: readonly BudgetLevel[],
): BudgetSlotSample[] {
  return levels.map((lvl) => ({
    slotId: lvl.id,
    label: lvl.title,
    options: lvl.options.map((opt) => {
      const slotOpt: SlotOption = {
        id: opt.id,
        name: opt.name,
        cost: opt.cost,
        powerScore: clampLevel(Math.round(opt.powerScore / 2)),
        sabotage: opt.powerScore <= 0,
      };
      if (opt.subtitle.length > 0) slotOpt.subtitle = opt.subtitle;
      if (opt.image !== undefined) slotOpt.image = opt.image;
      return slotOpt;
    }),
  }));
}

// >>> BUDGET BUILDER: CLASSIC ENTITY POOL -> 4-ROUND $1-$5 DECK
export function adaptClassicPackToBudgetDeck(
  loaded: LoadedPack,
  seed: string,
): BudgetSlotSample[] {
  const rng = createSeededRng(`${seed}:budget:${loaded.manifest.id}`);
  const byTier = new Map<Level, PackCard[]>();
  const allShuffled = shuffle(loaded.cards, rng);

  for (const tier of [1, 2, 3, 4, 5] as const) {
    byTier.set(tier, []);
  }
  for (const card of allShuffled) {
    const rawTier = card.qualityTier ?? 3;
    const t = Math.min(5, Math.max(1, rawTier)) as Level;
    byTier.get(t)?.push(card);
  }

  const usedIds = new Set<string>();

  function takeForCost(cost: Level): PackCard | null {
    const exactBucket = byTier.get(cost) ?? [];
    for (const candidate of exactBucket) {
      if (!usedIds.has(candidate.id)) {
        usedIds.add(candidate.id);
        return candidate;
      }
    }
    // Fallback to nearest unused card if a custom/classic tier bucket ran dry.
    for (const candidate of allShuffled) {
      if (!usedIds.has(candidate.id)) {
        usedIds.add(candidate.id);
        return candidate;
      }
    }
    return null;
  }

  return CLASSIC_BUDGET_ROUND_META.map((meta) => {
    const options: SlotOption[] = [];
    for (const cost of [1, 2, 3, 4, 5] as const) {
      const picked = takeForCost(cost);
      if (picked !== null) {
        options.push(cardToBudgetOption(picked, cost));
      }
    }
    return {
      slotId: meta.id,
      label: meta.label,
      options,
    };
  });
}

// >>> PICK A CASE: BESPOKE SCENARIO -> DETERMINISTIC SHUFFLED DECK
export function caseScenarioRoundsToDeck(
  rounds: readonly CaseRound[],
  seed: string,
  packId: string,
): BriefcaseRoundSample[] {
  return rounds.map((round, roundIdx) => {
    const rng = createSeededRng(`${seed}:case:${packId}:${roundIdx}:${round.id}`);
    const shuffled = shuffle(round.cases, rng);
    return {
      slotId: round.id,
      label: round.roleTitle,
      cases: shuffled.map((item) => {
        const tierScore: Level =
          item.verdictTier === "legend"
            ? 5
            : item.verdictTier === "good"
              ? 4
              : item.verdictTier === "chaotic"
                ? 2
                : 1;
        const slotOpt: SlotOption = {
          id: item.id,
          name: item.name,
          cost: tierScore,
          powerScore: tierScore,
          sabotage: item.verdictTier === "cursed",
        };
        if (item.subtitle.length > 0) slotOpt.subtitle = item.subtitle;
        if (item.image !== undefined) slotOpt.image = item.image;
        return slotOpt;
      }),
    };
  });
}

// >>> PICK A CASE: CLASSIC ENTITY POOL -> 4-ROUND x 6-CASE DECK
export function adaptClassicPackToCaseDeck(
  loaded: LoadedPack,
  seed: string,
): BriefcaseRoundSample[] {
  const rng = createSeededRng(`${seed}:classic-case:${loaded.manifest.id}`);
  const pool = shuffle(loaded.cards, rng);

  const selected = pool.slice(0, TOTAL_CASE_CARDS_NEEDED);
  const rounds: BriefcaseRoundSample[] = [];

  for (let r = 0; r < CLASSIC_CASE_ROUND_COUNT; r += 1) {
    const slice = selected.slice(r * CASES_PER_ROUND, (r + 1) * CASES_PER_ROUND);
    if (slice.length < CASES_PER_ROUND) break;
    rounds.push({
      slotId: `vault-round-${r + 1}`,
      label: `Vault Round ${r + 1}`,
      cases: slice.map(cardToCaseOption),
    });
  }

  return rounds;
}

// >>> MISSION VERDICT HELPER (BUDGET BUILDER)
export interface BudgetMissionVerdict {
  label: "CERTIFIED WIN" | "SCRAPPY SURVIVAL" | "CERTIFIED DISASTER";
  accent: string;
}

export function getBudgetMissionVerdict(totalPower: number): BudgetMissionVerdict {
  if (totalPower >= 15) {
    return { label: "CERTIFIED WIN", accent: "#22C55E" };
  }
  if (totalPower >= 10) {
    return { label: "SCRAPPY SURVIVAL", accent: "#F5C438" };
  }
  return { label: "CERTIFIED DISASTER", accent: "#EF4444" };
}
