import { describe, expect, it } from "vitest";
import type { Level } from "../../schemas/pack.ts";
import { briefcaseEngine, buildBriefcaseRoundReveal } from "../briefcase.ts";
import { createSeededRng } from "../rng.ts";
import type { BriefcaseRoundSample } from "../types.ts";

// >>> FIXTURES
function makeRounds(): BriefcaseRoundSample[] {
  return [0, 1].map((r) => ({
    slotId: `slot-${r}`,
    label: `Round ${r + 1}`,
    cases: [1, 2, 3, 4, 5, 1].map((cost, idx) => ({
      id: `r${r}-opt-${idx}`,
      name: `R${r} Option ${idx}`,
      cost: cost as Level,
      powerScore: (idx % 5 + 1) as Level,
      ...(idx === 5 ? { sabotage: true } : {}),
    })),
  }));
}

// >>> TESTS
describe("briefcaseEngine", () => {
  it("supports opening one case, locking or swapping exactly once, and exposes reveal relations", () => {
    const rounds = makeRounds();
    let state = briefcaseEngine.init(rounds, { basis: "objective" });

    // Round 0: open case 1, swap into case 4 (immediate lock).
    const opened = briefcaseEngine.reduce(state, { type: "open", caseIndex: 1 });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    state = opened.state;

    // Cannot open a second case with "open" or swap into same case.
    expect(briefcaseEngine.reduce(state, { type: "open", caseIndex: 2 }).ok).toBe(false);
    expect(briefcaseEngine.reduce(state, { type: "swap", caseIndex: 1 }).ok).toBe(false);

    const swapped = briefcaseEngine.reduce(state, { type: "swap", caseIndex: 4 });
    expect(swapped.ok).toBe(true);
    if (!swapped.ok) return;
    state = swapped.state;

    expect(state.currentIndex).toBe(1);
    expect(state.openedCaseIndex).toBeNull();
    const rev0 = buildBriefcaseRoundReveal(state, 0);
    expect(rev0).not.toBeNull();
    expect(rev0?.originalCaseIndex).toBe(1);
    expect(rev0?.swappedCaseIndex).toBe(4);
    expect(rev0?.cases[1]?.relation).toBe("original");
    expect(rev0?.cases[4]?.relation).toBe("swapped");
    expect(rev0?.cases[0]?.relation).toBe("unpicked");

    // Round 1: open case 0, lock case 0 directly.
    state = (briefcaseEngine.reduce(state, { type: "open", caseIndex: 0 }) as { ok: true; state: typeof state }).state;
    state = (briefcaseEngine.reduce(state, { type: "lock" }) as { ok: true; state: typeof state }).state;
    expect(briefcaseEngine.isOver(state)).toBe(true);

    const sum = briefcaseEngine.summary(state);
    expect(sum.totalCost).toBe(5 + 1);
    expect(sum.totalPower).toBe(5 + 1);
  });

  it("locks already-opened case on timeout instead of picking a random new one", () => {
    let state = briefcaseEngine.init(makeRounds(), { basis: "taste" });

    // No open case yet -> openAndLock random valid index.
    const autoBeforeOpen = briefcaseEngine.autoAction(state, "p1", createSeededRng("abc"));
    expect(autoBeforeOpen.type).toBe("openAndLock");

    state = (briefcaseEngine.reduce(state, { type: "open", caseIndex: 2 }) as { ok: true; state: typeof state }).state;
    const autoAfterOpen = briefcaseEngine.autoAction(state, "p1", createSeededRng("abc"));
    expect(autoAfterOpen).toEqual({ type: "lock" });

    state = (briefcaseEngine.reduce(state, autoAfterOpen) as { ok: true; state: typeof state }).state;
    expect(state.rounds[0]?.lockedCaseIndex).toBe(2);
    expect(state.rounds[0]?.swappedCaseIndex).toBeNull();
    expect(briefcaseEngine.summary(state).totalPower).toBeNull();
  });

  it("never leaks unopened case IDs, names, future rounds, cost, powerScore, or sabotage in view()", () => {
    let state = briefcaseEngine.init(makeRounds(), { basis: "objective" });

    const beforeOpen = JSON.stringify(briefcaseEngine.view(state, "p1"));
    for (let idx = 0; idx < 6; idx += 1) {
      expect(beforeOpen).not.toContain(`r0-opt-${idx}`);
      expect(beforeOpen).not.toContain(`R0 Option ${idx}`);
      expect(beforeOpen).not.toContain(`r1-opt-${idx}`);
    }
    expect(beforeOpen).not.toContain('"cost"');
    expect(beforeOpen).not.toContain('"powerScore"');
    expect(beforeOpen).not.toContain('"sabotage"');

    state = (briefcaseEngine.reduce(state, { type: "open", caseIndex: 5 }) as { ok: true; state: typeof state }).state;
    const afterOpen = JSON.stringify(briefcaseEngine.view(state, "p1"));
    expect(afterOpen).toContain("r0-opt-5");
    for (let idx = 0; idx < 5; idx += 1) {
      expect(afterOpen).not.toContain(`r0-opt-${idx}`);
      expect(afterOpen).not.toContain(`R0 Option ${idx}`);
    }
    expect(afterOpen).not.toContain('"cost"');
    expect(afterOpen).not.toContain('"powerScore"');
    expect(afterOpen).not.toContain('"sabotage"');
  });

  it("rejects out-of-bounds, lock-without-open, and post-game actions cleanly", () => {
    const state = briefcaseEngine.init(makeRounds(), { basis: "taste" });
    expect(briefcaseEngine.reduce(state, { type: "lock" }).ok).toBe(false);
    expect(briefcaseEngine.reduce(state, { type: "swap", caseIndex: 0 }).ok).toBe(false);
    expect(briefcaseEngine.reduce(state, { type: "open", caseIndex: 6 }).ok).toBe(false);
    expect(briefcaseEngine.reduce(state, { type: "openAndLock", caseIndex: -1 }).ok).toBe(false);

    const openAndLocked = briefcaseEngine.reduce(state, { type: "openAndLock", caseIndex: 3 });
    expect(openAndLocked.ok).toBe(true);
    if (!openAndLocked.ok) return;
    const done = briefcaseEngine.reduce(openAndLocked.state, { type: "openAndLock", caseIndex: 2 });
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(briefcaseEngine.reduce(done.state, { type: "open", caseIndex: 0 }).ok).toBe(false);
    expect(briefcaseEngine.legalActions(done.state, "p1")).toEqual([]);
  });
});
