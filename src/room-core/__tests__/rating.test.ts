import { describe, expect, it } from "vitest";
import {
  computeCumulativeMatchPercent,
  computeDeckRating,
  computeRoundMatchPercent,
  effectiveTier,
} from "../rating.ts";
import type { RoomRoundEntry } from "../types.ts";

// >>> RATING TESTS
describe("effectiveTier and computeDeckRating", () => {
  it("treats sabotage items as effectiveTier 0 regardless of tier", () => {
    expect(effectiveTier({ tier: 5 })).toBe(5);
    expect(effectiveTier({ tier: 3, sabotage: false })).toBe(3);
    expect(effectiveTier({ tier: 5, sabotage: true })).toBe(0);
    expect(effectiveTier({ tier: 1, sabotage: true })).toBe(0);
  });

  it("sums effectiveTier across kept items", () => {
    expect(
      computeDeckRating([
        { tier: 5 },
        { tier: 4 },
        { tier: 3 },
        { tier: 2 },
        { tier: 1, sabotage: true },
      ]),
    ).toBe(14);
    expect(computeDeckRating([])).toBe(0);
  });
});

// >>> MATCH PERCENTAGE TESTS
describe("live match percentage", () => {
  it("computes round match percentage excluding self and left players", () => {
    const choices = {
      p1: "keep" as const,
      p2: "keep" as const,
      p3: "cut" as const,
      p4: "keep" as const,
    };

    // Only p1, p2, p3 are active (p4 explicitly left mid-game).
    expect(computeRoundMatchPercent(choices, ["p1", "p2", "p3"], "p1")).toBe(50);
    expect(computeRoundMatchPercent(choices, ["p1", "p2", "p3"], "p3")).toBe(0);
    expect(computeRoundMatchPercent(choices, ["p1", "p2", "p3"], "spec")).toBeNull();
    expect(computeRoundMatchPercent({ p1: "keep" }, ["p1"], "p1")).toBeNull();
  });

  it("computes cumulative match percentage across multiple rounds", () => {
    const history: RoomRoundEntry[] = [
      {
        itemId: "i1",
        choices: { p1: "keep", p2: "keep", p3: "cut" },
        forcedByPlayer: {},
      },
      {
        itemId: "i2",
        choices: { p1: "cut", p2: "cut", p3: "cut" },
        forcedByPlayer: {},
      },
    ];

    // For p1 vs [p2, p3]: round 1 = 1/2, round 2 = 2/2 -> 3/4 = 75%.
    expect(computeCumulativeMatchPercent(history, ["p1", "p2", "p3"], "p1")).toBe(75);
    // For p3 vs [p1, p2]: round 1 = 0/2, round 2 = 2/2 -> 2/4 = 50%.
    expect(computeCumulativeMatchPercent(history, ["p1", "p2", "p3"], "p3")).toBe(50);
    // Spectator or lone active player returns null.
    expect(computeCumulativeMatchPercent(history, ["p1"], "p1")).toBeNull();
    expect(computeCumulativeMatchPercent([], ["p1", "p2"], "p1")).toBeNull();
  });
});
