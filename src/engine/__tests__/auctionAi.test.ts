import { describe, expect, it } from "vitest";
import type { EntityItem } from "../../schemas/pack.ts";
import { auctionEngine, getMaxLegalBid } from "../auction.ts";
import {
  chooseAuctionAiAction,
  computeAuctionAiCeiling,
  getAuctionAiNoise,
  getAuctionItemBase,
} from "../auctionAi.ts";
import type { AuctionConfig } from "../types.ts";

// >>> FIXTURES
function makeDeck(count: number): EntityItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `ai-item-${idx + 1}`,
    name: `Card ${idx + 1}`,
    tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    sabotage: idx === 3,
    tags: [],
  }));
}

function makeConfig(overrides: Partial<AuctionConfig> = {}): AuctionConfig {
  return {
    budget: 20,
    rosterSize: 5,
    bidding: "open",
    playerIds: ["human", "ai"],
    basis: "taste",
    ...overrides,
  };
}

// >>> TESTS
describe("auctionAi", () => {
  it("uses base values 8,6,4,2,1 and treats traps as 1 regardless of tier", () => {
    expect(getAuctionItemBase({ tier: 5 })).toBe(8);
    expect(getAuctionItemBase({ tier: 4 })).toBe(6);
    expect(getAuctionItemBase({ tier: 3 })).toBe(4);
    expect(getAuctionItemBase({ tier: 2 })).toBe(2);
    expect(getAuctionItemBase({ tier: 1 })).toBe(1);
    expect(getAuctionItemBase({ tier: 5, sabotage: true })).toBe(1);
  });

  it("computes deterministic item-indexed noise in [0.8, 1.2) and clamps ceiling to [1, maxLegalBid]", () => {
    for (let i = 0; i < 100; i += 1) {
      const n = getAuctionAiNoise("AISEED12", i);
      expect(n).toBeGreaterThanOrEqual(0.8);
      expect(n).toBeLessThan(1.2);
      expect(getAuctionAiNoise("AISEED12", i)).toBe(n);
    }

    const ceiling = computeAuctionAiCeiling({
      item: { tier: 5 },
      budget: 20,
      rosterSize: 5,
      rosterLength: 0,
      seed: "AISEED12",
      itemIndex: 0,
    });
    expect(ceiling).toBeGreaterThanOrEqual(1);
    expect(ceiling).toBeLessThanOrEqual(getMaxLegalBid(20, 5, 0));

    // Guard when rosterLength === rosterSize (emptySlots >= 1).
    const clampedAtFull = computeAuctionAiCeiling({
      item: { tier: 5 },
      budget: 4,
      rosterSize: 5,
      rosterLength: 4,
      seed: "AISEED12",
      itemIndex: 8,
    });
    expect(clampedAtFull).toBeGreaterThanOrEqual(1);
    expect(clampedAtFull).toBeLessThanOrEqual(4);
  });

  it("never re-rolls noise across raises and never reads future deck items", () => {
    const deckA = makeDeck(10);
    const deckB = makeDeck(10);
    deckB[1] = { id: "changed-future", name: "Future", tier: 5, tags: [] };

    let stateA = auctionEngine.init(deckA, makeConfig({ bidding: "open" }));
    let stateB = auctionEngine.init(deckB, makeConfig({ bidding: "open" }));

    const humanOpenA = auctionEngine.reduce(stateA, { type: "bid", playerId: "human", amount: 1 });
    const humanOpenB = auctionEngine.reduce(stateB, { type: "bid", playerId: "human", amount: 1 });
    if (humanOpenA.ok && humanOpenB.ok) {
      stateA = humanOpenA.state;
      stateB = humanOpenB.state;
    }

    const aiActionA = chooseAuctionAiAction(stateA, "ai", "SAMEITEM");
    const aiActionB = chooseAuctionAiAction(stateB, "ai", "SAMEITEM");
    expect(aiActionA).toEqual(aiActionB);
    expect(chooseAuctionAiAction(stateA, "ai", "SAMEITEM")).toEqual(aiActionA);

    // At currentBid === ceiling, AI must fold instead of exceeding ceiling.
    const ceiling = computeAuctionAiCeiling({
      item: deckA[0]!, // length 10
      budget: 20,
      rosterSize: 5,
      rosterLength: 0,
      seed: "SAMEITEM",
      itemIndex: 0,
    });
    const atCeiling = { ...stateA, currentBid: ceiling };
    expect(chooseAuctionAiAction(atCeiling, "ai", "SAMEITEM")).toEqual({
      type: "fold",
      playerId: "ai",
    });
  });

  it("completes full open and sealed AI-vs-AI games legally", () => {
    for (const bidding of ["open", "sealed"] as const) {
      const deck = makeDeck(10);
      let state = auctionEngine.init(deck, makeConfig({ bidding, playerIds: ["ai1", "ai2"] }));

      for (let guard = 0; guard < 100 && !auctionEngine.isOver(state); guard += 1) {
        const a1 = auctionEngine.legalActions(state, "ai1");
        const activeId = a1.length > 0 ? "ai1" : "ai2";
        const action = chooseAuctionAiAction(
          state,
          activeId,
          `${activeId}-${bidding}-SEED`,
        );
        const next = auctionEngine.reduce(state, action);
        expect(next.ok).toBe(true);
        if (next.ok) state = next.state;
      }

      expect(auctionEngine.isOver(state)).toBe(true);
      expect(state.players[0].roster).toHaveLength(5);
      expect(state.players[1].roster).toHaveLength(5);
    }
  });
});
