import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Level } from "../../schemas/pack.ts";
import { budgetEngine, validateBudgetConfig } from "../budget.ts";
import { createSeededRng } from "../rng.ts";
import type { BudgetSlotSample } from "../types.ts";

// >>> FIXTURES
function makeBudgetDeck(): BudgetSlotSample[] {
  return [0, 1, 2, 3].map((slotIdx) => ({
    slotId: `slot-${slotIdx}`,
    label: `Level ${slotIdx + 1}`,
    options: [1, 2, 3, 4, 5].map((cost) => ({
      id: `s${slotIdx}-c${cost}`,
      name: `L${slotIdx + 1} Cost ${cost}`,
      cost: cost as Level,
      powerScore: (cost === 2 ? 4 : cost === 1 ? 3 : cost) as Level,
      ...(cost === 1 ? { sabotage: true } : {}),
    })),
  }));
}

// >>> TESTS
describe("budgetEngine", () => {
  it("always leaves a legal option and never spends more than wallet across random games", () => {
    const deck = makeBudgetDeck();

    fc.assert(
      fc.property(
        fc.integer({ min: 4, max: 25 }),
        fc.array(fc.integer({ min: 0, max: 10 }), { minLength: 4, maxLength: 4 }),
        (budget, choices) => {
          expect(validateBudgetConfig(budget, 4)).toBeNull();
          let state = budgetEngine.init(deck, { budget, basis: "objective" });

          for (let i = 0; i < 4; i += 1) {
            const legal = budgetEngine.legalActions(state, "p1");
            expect(legal.length).toBeGreaterThanOrEqual(1);
            const pick = legal[(choices[i] ?? 0) % legal.length]!; // non-empty
            const res = budgetEngine.reduce(state, pick);
            expect(res.ok).toBe(true);
            if (!res.ok) return;
            state = res.state;
            expect(state.wallet).toBeGreaterThanOrEqual(0);
          }

          expect(budgetEngine.isOver(state)).toBe(true);
          const sum = budgetEngine.summary(state);
          expect(sum.totalSpend).toBeLessThanOrEqual(budget);
          expect(sum.totalSpend + sum.remainingBudget).toBe(budget);
        },
      ),
      { numRuns: 500 },
    );
  });

  it("enforces reserve rule with Keep $1 per level label and rejects invalid budgets", () => {
    expect(validateBudgetConfig(3, 4)?.code).toBe("INVALID_BUDGET");
    const deck = makeBudgetDeck();
    // Wallet = 6 with 4 levels -> maxAffordable on level 0 is 6 - 3 = 3.
    let state = budgetEngine.init(deck, { budget: 6, basis: "objective" });
    const view = budgetEngine.view(state, "p1");
    expect(view.maxAffordable).toBe(3);
    expect(view.options[3]?.affordable).toBe(false);
    expect(view.options[3]?.disabledLabel).toBe("Keep $1 per level");

    const tooExpensive = budgetEngine.reduce(state, { type: "buy", optionId: "s0-c4" });
    expect(tooExpensive.ok).toBe(false);
    if (!tooExpensive.ok) expect(tooExpensive.error.code).toBe("KEEP_RESERVE");

    // autoAction always picks the $1 option.
    expect(budgetEngine.autoAction(state, "p1", createSeededRng("a"))).toEqual({
      type: "buy",
      optionId: "s0-c1",
    });

    // Play out to verify cheapest picks & objective value steals.
    state = (budgetEngine.reduce(state, { type: "buy", optionId: "s0-c1" }) as { ok: true; state: typeof state }).state;
    state = (budgetEngine.reduce(state, { type: "buy", optionId: "s1-c2" }) as { ok: true; state: typeof state }).state;
    state = (budgetEngine.reduce(state, { type: "buy", optionId: "s2-c2" }) as { ok: true; state: typeof state }).state;
    state = (budgetEngine.reduce(state, { type: "buy", optionId: "s3-c1" }) as { ok: true; state: typeof state }).state;

    const sum = budgetEngine.summary(state);
    expect(sum.cheapestPickIds).toEqual(["s0-c1", "s1-c2", "s2-c2", "s3-c1"]);
    // s0-c1: 3-1=2, s1-c2: 4-2=2, s2-c2: 4-2=2, s3-c1: 3-1=2 -> all 4 qualify!
    expect(sum.valueStealIds).toEqual(["s0-c1", "s1-c2", "s2-c2", "s3-c1"]);
    expect(sum.totalPower).toBe(14);
  });

  it("exposes cost during play while hiding future levels, powerScore, and sabotage", () => {
    const deck = makeBudgetDeck();
    let state = budgetEngine.init(deck, { budget: 15, basis: "taste" });

    const before = JSON.stringify(budgetEngine.view(state, "p1"));
    expect(before).toContain('"cost"');
    expect(before).not.toContain("s1-c1");
    expect(before).not.toContain("s2-c1");
    expect(before).not.toContain("s3-c1");
    expect(before).not.toContain('"powerScore"');
    expect(before).not.toContain('"sabotage"');

    // After pick, prior picks still hide powerScore and sabotage until game over.
    state = (budgetEngine.reduce(state, { type: "buy", optionId: "s0-c1" }) as { ok: true; state: typeof state }).state;
    const mid = JSON.stringify(budgetEngine.view(state, "p1"));
    expect(mid).not.toContain('"powerScore"');
    expect(mid).not.toContain('"sabotage"');

    // Finish taste run -> valueStealIds empty and totalPower null.
    state = (budgetEngine.reduce(state, { type: "buy", optionId: "s1-c1" }) as { ok: true; state: typeof state }).state;
    state = (budgetEngine.reduce(state, { type: "buy", optionId: "s2-c1" }) as { ok: true; state: typeof state }).state;
    state = (budgetEngine.reduce(state, { type: "buy", optionId: "s3-c1" }) as { ok: true; state: typeof state }).state;
    const sum = budgetEngine.summary(state);
    expect(sum.valueStealIds).toEqual([]);
    expect(sum.totalPower).toBeNull();
  });
});
