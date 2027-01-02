import { describe, expect, it } from "vitest";
import { briefcaseEngine, buildBriefcaseRoundReveal } from "../../../engine/briefcase.ts";
import { budgetEngine, validateBudgetConfig } from "../../../engine/budget.ts";
import {
  BUDGET_SCENARIO_MANIFESTS,
  getBudgetScenarioManifest,
} from "../budgetRegistry.ts";
import {
  CASES_SCENARIO_MANIFESTS,
  getCaseScenarioManifest,
} from "../casesRegistry.ts";
import {
  adaptClassicPackToBudgetDeck,
  adaptClassicPackToCaseDeck,
  budgetScenarioLevelsToDeck,
  caseScenarioRoundsToDeck,
  getBudgetMissionVerdict,
} from "../classicScenarioAdapter.ts";
import { getAllSearchableManifests, loadPackWithCards } from "../loader.ts";

// >>> SCENARIO PACKS & CLASSIC AUTO-ADAPTER TESTS
describe("scenario registries and classic adapter", () => {
  it("loads defeat-voldemort with 4 levels priced $1-$5 and completes cleanly on $12/$15/$18", async () => {
    const manifest = getBudgetScenarioManifest("defeat-voldemort");
    expect(manifest).not.toBeNull();
    if (manifest === null) return;

    const levels = await manifest.loadLevels();
    expect(levels).toHaveLength(4);

    for (const lvl of levels) {
      expect(lvl.options).toHaveLength(5);
      const costs = lvl.options.map((o) => o.cost).sort((a, b) => a - b);
      expect(costs).toEqual([1, 2, 3, 4, 5]);
    }

    const deck = budgetScenarioLevelsToDeck(levels);
    for (const wallet of [12, 15, 18] as const) {
      expect(validateBudgetConfig(wallet, deck.length)).toBeNull();
      let state = budgetEngine.init(deck, { budget: wallet, basis: "objective" });
      while (!budgetEngine.isOver(state)) {
        const actions = budgetEngine.legalActions(state, "solo");
        expect(actions.length).toBeGreaterThan(0);
        const first = actions[0];
        expect(first).toBeDefined();
        if (first === undefined) break;
        const res = budgetEngine.reduce(state, first);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        state = res.state;
      }
      const sum = budgetEngine.summary(state);
      expect(sum.picks).toHaveLength(4);
      expect(sum.remainingBudget).toBeGreaterThanOrEqual(0);
    }

    expect(getBudgetMissionVerdict(17).label).toBe("CERTIFIED WIN");
    expect(getBudgetMissionVerdict(12).label).toBe("SCRAPPY SURVIVAL");
    expect(getBudgetMissionVerdict(6).label).toBe("CERTIFIED DISASTER");
  });

  it("loads chaotic-family with 4 rounds x 6 unique cases and deterministic seed shuffle", async () => {
    const manifest = getCaseScenarioManifest("chaotic-family");
    expect(manifest).not.toBeNull();
    if (manifest === null) return;

    const rounds = await manifest.loadRounds();
    expect(rounds).toHaveLength(4);
    for (const round of rounds) {
      expect(round.cases).toHaveLength(6);
      const ids = new Set(round.cases.map((c) => c.id));
      expect(ids.size).toBe(6);
    }

    const deckA = caseScenarioRoundsToDeck(rounds, "SEED1", manifest.id);
    const deckB = caseScenarioRoundsToDeck(rounds, "SEED1", manifest.id);
    expect(deckA.map((r) => r.cases.map((c) => c.id))).toEqual(
      deckB.map((r) => r.cases.map((c) => c.id)),
    );

    let state = briefcaseEngine.init(deckA, { basis: "taste" });
    const openRes = briefcaseEngine.reduce(state, { type: "open", caseIndex: 0 });
    expect(openRes.ok).toBe(true);
    if (!openRes.ok) return;
    state = openRes.state;

    const swapRes = briefcaseEngine.reduce(state, { type: "swap", caseIndex: 3 });
    expect(swapRes.ok).toBe(true);
    if (!swapRes.ok) return;
    state = swapRes.state;

    const reveal = buildBriefcaseRoundReveal(state, 0);
    expect(reveal).not.toBeNull();
    expect(reveal?.originalCaseIndex).toBe(0);
    expect(reveal?.swappedCaseIndex).toBe(3);
    expect(reveal?.cases).toHaveLength(6);
  });

  it("adapts classic entity_pool packs into Budget and Pick A Case decks", async () => {
    const loaded = await loadPackWithCards("ipl-legends");
    expect(loaded).not.toBeNull();
    if (loaded === null) return;

    const budgetDeck = adaptClassicPackToBudgetDeck(loaded, "ADAPT42");
    expect(budgetDeck).toHaveLength(4);
    const budgetIds = new Set<string>();
    for (const slot of budgetDeck) {
      expect(slot.options).toHaveLength(5);
      expect(slot.options.map((o) => o.cost)).toEqual([1, 2, 3, 4, 5]);
      for (const opt of slot.options) budgetIds.add(opt.id);
    }
    expect(budgetIds.size).toBe(20);

    const caseDeck = adaptClassicPackToCaseDeck(loaded, "ADAPT42");
    expect(caseDeck).toHaveLength(4);
    const caseIds = new Set<string>();
    for (const round of caseDeck) {
      expect(round.cases).toHaveLength(6);
      for (const item of round.cases) caseIds.add(item.id);
    }
    expect(caseIds.size).toBe(24);
  });

  it("surfaces both scenario registries inside getAllSearchableManifests", () => {
    const all = getAllSearchableManifests();
    for (const b of BUDGET_SCENARIO_MANIFESTS) {
      const hit = all.find((m) => m.id === b.id);
      expect(hit?.packKind).toBe("budget_scenario");
    }
    for (const c of CASES_SCENARIO_MANIFESTS) {
      const hit = all.find((m) => m.id === c.id);
      expect(hit?.packKind).toBe("case_scenario");
    }
  });

  it("validates all 25 handcrafted budget scenario packs cleanly", async () => {
    expect(BUDGET_SCENARIO_MANIFESTS).toHaveLength(25);
    const seenPackIds = new Set<string>();
    let totalOptions = 0;

    for (const manifest of BUDGET_SCENARIO_MANIFESTS) {
      expect(seenPackIds.has(manifest.id)).toBe(false);
      seenPackIds.add(manifest.id);

      const levels = await manifest.loadLevels();
      expect(levels).toHaveLength(4);

      const seenOptionIds = new Set<string>();
      for (const lvl of levels) {
        expect(lvl.options).toHaveLength(5);
        expect(lvl.options.map((o) => o.cost).sort((a, b) => a - b)).toEqual([
          1, 2, 3, 4, 5,
        ]);
        for (const opt of lvl.options) {
          totalOptions += 1;
          expect(seenOptionIds.has(opt.id)).toBe(false);
          seenOptionIds.add(opt.id);
          expect(opt.name.trim().length).toBeGreaterThan(0);
          expect(opt.subtitle.trim().length).toBeGreaterThan(0);
          expect(opt.image?.startsWith(`/cards/budget-${manifest.id}/`)).toBe(true);
          expect(opt.imageQuery?.trim().length).toBeGreaterThan(0);
          expect(opt.tags.length).toBeGreaterThan(0);
          expect(opt.tags.length).toBeLessThanOrEqual(2);
          expect(typeof opt.powerScore).toBe("number");
          expect(Number.isFinite(opt.powerScore)).toBe(true);
        }
      }

      const deck = budgetScenarioLevelsToDeck(levels);
      for (const wallet of [12, 15, 18] as const) {
        expect(validateBudgetConfig(wallet, deck.length)).toBeNull();
        let state = budgetEngine.init(deck, { budget: wallet, basis: "objective" });
        while (!budgetEngine.isOver(state)) {
          const actions = budgetEngine.legalActions(state, "solo");
          expect(actions.length).toBeGreaterThan(0);
          const pick = actions[0];
          expect(pick).toBeDefined();
          if (pick === undefined) break;
          const res = budgetEngine.reduce(state, pick);
          expect(res.ok).toBe(true);
          if (!res.ok) return;
          state = res.state;
        }
        expect(budgetEngine.summary(state).picks).toHaveLength(4);
      }
    }

    expect(totalOptions).toBe(500);
  });

  it("validates all 25 handcrafted pick-a-case scenario packs cleanly", async () => {
    expect(CASES_SCENARIO_MANIFESTS).toHaveLength(25);
    const validTiers = new Set(["legend", "good", "chaotic", "cursed"]);
    const seenPackIds = new Set<string>();
    let totalCases = 0;

    for (const manifest of CASES_SCENARIO_MANIFESTS) {
      expect(seenPackIds.has(manifest.id)).toBe(false);
      seenPackIds.add(manifest.id);

      const rounds = await manifest.loadRounds();
      expect(rounds).toHaveLength(4);

      const seenRoundIds = new Set<string>();
      for (const round of rounds) {
        expect(seenRoundIds.has(round.id)).toBe(false);
        seenRoundIds.add(round.id);
        expect(round.cases).toHaveLength(6);

        const seenCaseIds = new Set<string>();
        for (const item of round.cases) {
          totalCases += 1;
          expect(seenCaseIds.has(item.id)).toBe(false);
          seenCaseIds.add(item.id);
          expect(validTiers.has(item.verdictTier)).toBe(true);
          expect(item.name.trim().length).toBeGreaterThan(0);
          expect(item.subtitle.trim().length).toBeGreaterThan(0);
          expect(item.image?.startsWith(`/cards/cases-${manifest.id}/`)).toBe(true);
          expect(item.imageQuery?.trim().length).toBeGreaterThan(0);
          expect(item.tags.length).toBeGreaterThan(0);
          expect(item.tags.length).toBeLessThanOrEqual(2);
        }
      }

      const deck = caseScenarioRoundsToDeck(rounds, "CASECHECK", manifest.id);
      expect(deck).toHaveLength(4);
      let state = briefcaseEngine.init(deck, { basis: "taste" });
      for (let r = 0; r < 4; r += 1) {
        const openRes = briefcaseEngine.reduce(state, { type: "open", caseIndex: 0 });
        expect(openRes.ok).toBe(true);
        if (!openRes.ok) return;
        state = openRes.state;
        const swapRes = briefcaseEngine.reduce(state, { type: "swap", caseIndex: 2 });
        expect(swapRes.ok).toBe(true);
        if (!swapRes.ok) return;
        state = swapRes.state;
        const reveal = buildBriefcaseRoundReveal(state, r);
        expect(reveal?.cases).toHaveLength(6);
      }
      expect(briefcaseEngine.isOver(state)).toBe(true);
    }

    expect(totalCases).toBe(600);
  });
});
