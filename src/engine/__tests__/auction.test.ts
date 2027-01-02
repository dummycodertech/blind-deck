import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { EntityItem } from "../../schemas/pack.ts";
import { auctionEngine, getMaxLegalBid } from "../auction.ts";
import { mulberry32 } from "../rng.ts";
import type { AuctionConfig } from "../types.ts";

// >>> FIXTURES
function makeDeck(count: number): EntityItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `auc-item-${idx + 1}`,
    name: `Player ${idx + 1}`,
    subtitle: `Sub ${idx + 1}`,
    tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    sabotage: idx === count - 2,
    tags: ["tag"],
  }));
}

function makeConfig(overrides: Partial<AuctionConfig> = {}): AuctionConfig {
  return {
    budget: 20,
    rosterSize: 5,
    bidding: "open",
    playerIds: ["p1", "p2"],
    basis: "taste",
    ...overrides,
  };
}

// >>> OPEN BIDDING TESTS
describe("auctionEngine open bidding", () => {
  it("alternates opener strictly, forbids opening pass, supports raise/fold, and auto-folds when opponent max <= bid", () => {
    const deck = makeDeck(10);
    let state = auctionEngine.init(deck, makeConfig({ bidding: "open" }));

    expect(state.turnPlayerId).toBe("p1");
    // Opening pass is forbidden.
    const openingFold = auctionEngine.reduce(state, { type: "fold", playerId: "p1" });
    expect(openingFold.ok).toBe(false);
    if (!openingFold.ok) expect(openingFold.error.code).toBe("NO_OPENING_PASS");

    // Wrong turn rejected.
    const wrongTurn = auctionEngine.reduce(state, { type: "bid", playerId: "p2", amount: 1 });
    expect(wrongTurn.ok).toBe(false);
    if (!wrongTurn.ok) expect(wrongTurn.error.code).toBe("NOT_YOUR_TURN");

    // p1 bids $16 (exact maxLegalBid for rosterSize 5); p2 has max $16 <= $16 -> auto-folds!
    expect(getMaxLegalBid(20, 5, 0)).toBe(16);
    const overMax = auctionEngine.reduce(state, { type: "bid", playerId: "p1", amount: 17 });
    expect(overMax.ok).toBe(false);
    if (!overMax.ok) expect(overMax.error.code).toBe("INVALID_BID");

    const autoFoldWin = auctionEngine.reduce(state, { type: "bid", playerId: "p1", amount: 16 });
    expect(autoFoldWin.ok).toBe(true);
    if (!autoFoldWin.ok) return;
    state = autoFoldWin.state;

    expect(state.lastAward?.winnerId).toBe("p1");
    expect(state.lastAward?.price).toBe(16);
    expect(state.lastAward?.autoFolded).toBe(true);
    expect(state.players[0].budget).toBe(4);
    // Next opener alternates to p2!
    expect(state.turnPlayerId).toBe("p2");

    // Item 1: p2 opens $1, p1 raises $2? Wait p1 has $4 and 4 empty slots -> maxLegalBid = 4 - 3 = 1!
    // So p2 bidding $1 auto-folds p1 immediately!
    expect(getMaxLegalBid(4, 5, 1)).toBe(1);
    const win2 = auctionEngine.reduce(state, { type: "bid", playerId: "p2", amount: 1 });
    expect(win2.ok).toBe(true);
    if (!win2.ok) return;
    expect(win2.state.lastAward?.winnerId).toBe("p2");
    expect(win2.state.lastAward?.autoFolded).toBe(true);
  });

  it("auto-fills remaining items one card per flip at $1 once one roster is full", () => {
    const deck = makeDeck(8);
    let state = auctionEngine.init(deck, makeConfig({ rosterSize: 4, bidding: "open" }));

    // Let p1 win the first 4 items for $1 each (opener on 0, 2; p2 folds on 1, 3? Actually bid $1 -> raise $2 -> fold).
    for (let itemIdx = 0; itemIdx < 4; itemIdx += 1) {
      const opener = state.turnPlayerId;
      const other = opener === "p1" ? "p2" : "p1";
      const r1 = auctionEngine.reduce(state, { type: "bid", playerId: opener, amount: 1 });
      if (r1.ok) state = r1.state;
      if (opener === "p1") {
        const fold = auctionEngine.reduce(state, { type: "fold", playerId: other });
        if (fold.ok) state = fold.state;
      } else {
        const raise = auctionEngine.reduce(state, { type: "bid", playerId: "p1", amount: 2 });
        if (raise.ok) state = raise.state;
        const fold = auctionEngine.reduce(state, { type: "fold", playerId: "p2" });
        if (fold.ok) state = fold.state;
      }
    }

    expect(state.players[0].roster).toHaveLength(4);
    expect(state.players[1].roster).toHaveLength(0);

    // Normal bid rejected during auto-fill.
    const badBid = auctionEngine.reduce(state, { type: "bid", playerId: "p2", amount: 1 });
    expect(badBid.ok).toBe(false);
    if (!badBid.ok) expect(badBid.error.code).toBe("AUTO_FILL_REQUIRED");

    // Wrong player rejected during auto-fill.
    const wrongClaim = auctionEngine.reduce(state, { type: "claimAutoFill", playerId: "p1" });
    expect(wrongClaim.ok).toBe(false);

    // Each claimAutoFill flips exactly one item into p2's roster at $1.
    for (let step = 0; step < 4; step += 1) {
      const view = auctionEngine.view(state, "p2");
      expect(view.isAutoFill).toBe(true);
      expect(view.autoFillPlayerId).toBe("p2");

      const claim = auctionEngine.reduce(state, { type: "claimAutoFill", playerId: "p2" });
      expect(claim.ok).toBe(true);
      if (claim.ok) state = claim.state;
      expect(state.players[1].roster).toHaveLength(step + 1);
      expect(state.lastAward?.autoFill).toBe(true);
      expect(state.lastAward?.price).toBe(1);
    }

    expect(auctionEngine.isOver(state)).toBe(true);
    expect(state.players[1].budget).toBe(16);
  });
});

// >>> SEALED BIDDING AND SECRECY TESTS
describe("auctionEngine sealed bidding and leak protection", () => {
  it("resolves higher bid, priority ties, both-zero $1 rule, and hides opponent prices/wallets/tiers until end", () => {
    const deck = makeDeck(8);
    let state = auctionEngine.init(deck, makeConfig({ rosterSize: 4, bidding: "sealed" }));

    // Item 0 (priority p1): both 0 -> p1 takes it for $1.
    let res = auctionEngine.reduce(state, { type: "sealedBid", playerId: "p1", amount: 0 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    state = res.state;

    // Duplicate sealed bid rejected.
    const dup = auctionEngine.reduce(state, { type: "sealedBid", playerId: "p1", amount: 2 });
    expect(dup.ok).toBe(false);

    // p2 must NOT see p1's bid value or future items or tier/sabotage.
    const midP2View = auctionEngine.view(state, "p2");
    const midP2Json = JSON.stringify(midP2View);
    expect(midP2Json).not.toContain("auc-item-2");
    expect(midP2Json).not.toContain('"tier"');
    expect(midP2Json).not.toContain('"sabotage"');
    expect(midP2View.players[0].hasSubmittedSealed).toBe(true);
    expect(midP2View.players[0].budget).toBeNull();

    res = auctionEngine.reduce(state, { type: "sealedBid", playerId: "p2", amount: 0 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    state = res.state;
    expect(state.lastAward?.winnerId).toBe("p1");
    expect(state.lastAward?.price).toBe(1);
    expect(state.lastAward?.bothZero).toBe(true);

    // From p2's view (and spectator view), p1's price, wallet, bothZero, and tiedPriority stay hidden!
    const p2After = auctionEngine.view(state, "p2");
    expect(p2After.lastAward?.price).toBeNull();
    expect(p2After.lastAward?.bothZero).toBe(false);
    expect(p2After.players[0].budget).toBeNull();
    expect(p2After.players[1].budget).toBe(20);

    const specView = auctionEngine.view(state, "spectator");
    expect(specView.lastAward?.price).toBeNull();
    expect(specView.players[0].budget).toBeNull();
    expect(specView.players[1].budget).toBeNull();

    // Item 1 (priority p2): tie at $4 -> p2 wins and pays $4.
    state = auctionEngine.reduce(state, { type: "sealedBid", playerId: "p1", amount: 4 }).ok
      ? (auctionEngine.reduce(state, { type: "sealedBid", playerId: "p1", amount: 4 }) as { ok: true; state: typeof state }).state
      : state;
    const tie = auctionEngine.reduce(state, { type: "sealedBid", playerId: "p2", amount: 4 });
    expect(tie.ok).toBe(true);
    if (tie.ok) state = tie.state;
    expect(state.lastAward?.winnerId).toBe("p2");
    expect(state.lastAward?.price).toBe(4);
    expect(state.lastAward?.tiedPriority).toBe(true);

    // Play out remaining items with autoAction.
    const rng = mulberry32(42);
    while (!auctionEngine.isOver(state)) {
      const a0 = auctionEngine.legalActions(state, "p1");
      const a1 = auctionEngine.legalActions(state, "p2");
      const pick = a0.length > 0 ? auctionEngine.autoAction(state, "p1", rng) : auctionEngine.autoAction(state, "p2", rng);
      const next = auctionEngine.reduce(state, pick);
      expect(next.ok).toBe(true);
      if (next.ok) state = next.state;
      if (a0.length === 0 && a1.length === 0) break;
    }

    const endView = auctionEngine.view(state, "p2");
    expect(endView.isOver).toBe(true);
    expect(endView.summary).not.toBeNull();
    expect(endView.summary?.players[0].deckRating).toBeGreaterThanOrEqual(0);
    expect(endView.summary?.players[1].biggestSteal).not.toBeNull();
  });

  it("handles malformed actions and post-game actions without throwing", () => {
    const state = auctionEngine.init(makeDeck(8), makeConfig({ rosterSize: 4 }));
    const bad = auctionEngine.reduce(
      state,
      { type: "undo" } as unknown as Parameters<typeof auctionEngine.reduce>[1],
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe("INVALID_ACTION");

    const unknown = auctionEngine.reduce(state, { type: "fold", playerId: "stranger" });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error.code).toBe("UNKNOWN_PLAYER");
  });
});

// >>> 10,000-GAME FAST-CHECK PROPERTY TEST (SPEC SECTION 12)
describe("auctionEngine 10,000-game property test", () => {
  it("ends every game with full rosters, non-negative wallets, budget >= emptySlots at every step, and spend <= 20", () => {
    const deck8 = makeDeck(8);
    const deck10 = makeDeck(10);

    fc.assert(
      fc.property(
        fc.constantFrom("open" as const, "sealed" as const),
        fc.constantFrom(4 as const, 5 as const),
        fc.array(fc.integer({ min: 0, max: 1_000_000 }), { minLength: 16, maxLength: 160 }),
        (bidding, rosterSize, choices) => {
          const deck = rosterSize === 4 ? deck8 : deck10;
          let state = auctionEngine.init(deck, makeConfig({ bidding, rosterSize }));
          let cursor = 0;

          while (!auctionEngine.isOver(state)) {
            // Assert reserve invariant before every single step.
            for (const p of state.players) {
              const emptySlots = rosterSize - p.roster.length;
              expect(p.budget).toBeGreaterThanOrEqual(0);
              expect(p.budget).toBeGreaterThanOrEqual(emptySlots);
            }

            const a0 = auctionEngine.legalActions(state, "p1");
            const a1 = auctionEngine.legalActions(state, "p2");
            const combined = [...a0, ...a1];
            expect(combined.length).toBeGreaterThan(0);

            const pickIndex = (choices[cursor % choices.length] ?? 0) % combined.length;
            cursor += 1;
            const action = combined[pickIndex]!; // bounded modulo length
            const reduced = auctionEngine.reduce(state, action);
            expect(reduced.ok).toBe(true);
            if (!reduced.ok) break;
            state = reduced.state;
          }

          expect(auctionEngine.isOver(state)).toBe(true);
          const sum = auctionEngine.summary(state);
          for (let idx = 0; idx < 2; idx += 1) {
            const p = state.players[idx]!; // tuple of 2
            const ps = sum.players[idx]!; // tuple of 2
            expect(p.roster).toHaveLength(rosterSize);
            expect(p.budget).toBeGreaterThanOrEqual(0);
            expect(ps.totalSpend).toBeLessThanOrEqual(20);
            expect(ps.totalSpend).toBe(20 - p.budget);
          }
        },
      ),
      { numRuns: 10_000 },
    );
  }, 30_000);

  it("tracks lotBids on open auction and resets cleanly when a new lot starts", () => {
    const deck = makeDeck(10);
    let state = auctionEngine.init(
      deck,
      makeConfig({ bidding: "open", basis: "objective" }),
    );

    expect(auctionEngine.view(state, "p1").lotBids).toEqual([]);

    const b1 = auctionEngine.reduce(state, { type: "bid", playerId: "p1", amount: 1 });
    expect(b1.ok).toBe(true);
    if (!b1.ok) return;
    state = b1.state;

    // Self-bid rejected while already high bidder.
    const selfBid = auctionEngine.reduce(state, { type: "bid", playerId: "p1", amount: 2 });
    expect(selfBid.ok).toBe(false);

    const b2 = auctionEngine.reduce(state, { type: "bid", playerId: "p2", amount: 2 });
    expect(b2.ok).toBe(true);
    if (!b2.ok) return;
    state = b2.state;

    const b3 = auctionEngine.reduce(state, { type: "bid", playerId: "p1", amount: 3 });
    expect(b3.ok).toBe(true);
    if (!b3.ok) return;
    state = b3.state;

    expect(auctionEngine.view(state, "p1").lotBids).toEqual([
      { playerId: "p1", amount: 1 },
      { playerId: "p2", amount: 2 },
      { playerId: "p1", amount: 3 },
    ]);

    const fold = auctionEngine.reduce(state, { type: "fold", playerId: "p2" });
    expect(fold.ok).toBe(true);
    if (!fold.ok) return;
    state = fold.state;

    // New lot starts fresh with zero carried-over bid history.
    expect(state.currentIndex).toBe(1);
    expect(auctionEngine.view(state, "p1").lotBids).toEqual([]);
    expect(auctionEngine.view(state, "p1").currentBid).toBe(0);
    expect(auctionEngine.view(state, "p1").isOpeningBid).toBe(true);
  });
});
