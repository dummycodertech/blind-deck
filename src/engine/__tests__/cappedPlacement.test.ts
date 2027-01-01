import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { EntityItem, Level } from "../../schemas/pack.ts";
import { cappedPlacementEngine } from "../cappedPlacement.ts";
import { createSeededRng } from "../rng.ts";
import {
  createTierCappedConfig,
  createTierClassicConfig,
  TOP_10_CONFIG,
  TOP_5_CONFIG,
} from "../types.ts";

// >>> FIXTURE HELPERS
function makeDeck(count: number): EntityItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `item-${idx}`,
    name: `Item ${idx}`,
    tier: ((idx % 5) + 1) as Level,
    ...(idx === count - 1 ? { sabotage: true } : {}),
    tags: [],
  }));
}

// >>> TESTS
describe("cappedPlacementEngine", () => {
  it("never exceeds slot capacities across random games in all modes", () => {
    const configs = [
      TOP_5_CONFIG,
      TOP_10_CONFIG,
      createTierClassicConfig(12, "taste"),
      createTierClassicConfig(15, "taste"),
      createTierCappedConfig(12, "taste"),
      createTierCappedConfig(15, "objective"),
    ];

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: configs.length - 1 }),
        fc.array(fc.integer({ min: 0, max: 50 }), { minLength: 20, maxLength: 20 }),
        (cfgIdx, choices) => {
          const config = configs[cfgIdx]!; // bounded above
          let state = cappedPlacementEngine.init(makeDeck(config.deckSize), config);

          for (let step = 0; step < config.deckSize; step += 1) {
            const legal = cappedPlacementEngine.legalActions(state, "p1");
            expect(legal.length).toBeGreaterThanOrEqual(1);
            const pick = legal[(choices[step] ?? 0) % legal.length]!; // non-empty
            const res = cappedPlacementEngine.reduce(state, pick);
            expect(res.ok).toBe(true);
            if (!res.ok) return;
            state = res.state;

            for (const slot of state.config.slots) {
              const bucketLen = (state.buckets[slot.id] ?? []).length;
              if (slot.capacity !== null) {
                expect(bucketLen).toBeLessThanOrEqual(slot.capacity);
              }
            }
          }

          expect(cappedPlacementEngine.isOver(state)).toBe(true);
          const totalPlaced = Object.values(state.buckets).reduce(
            (sum, items) => sum + items.length,
            0,
          );
          expect(totalPlaced).toBe(config.deckSize);
          if (config.mode === "tier_list_capped" || config.isRankMode) {
            for (const slot of config.slots) {
              expect((state.buckets[slot.id] ?? []).length).toBe(slot.capacity);
            }
          }
        },
      ),
      { numRuns: 500 },
    );
  });

  it("computes Chaos Score accurately for objective Top N and null for taste", () => {
    const deck: EntityItem[] = [
      { id: "trap", name: "Trap", tier: 1, sabotage: true, tags: [] },
      { id: "e5", name: "Elite", tier: 5, tags: [] },
      { id: "m3", name: "Mid", tier: 3, tags: [] },
    ];
    const objConfig = {
      ...TOP_5_CONFIG,
      deckSize: 5 as const,
      basis: "objective" as const,
      slots: TOP_5_CONFIG.slots.slice(0, 3),
    };
    let state = cappedPlacementEngine.init(deck, objConfig);
    // Worst possible order: #1=trap (eff 0), #2=m3 (3), #3=e5 (5) -> 3/3 inverted = 100
    state = (cappedPlacementEngine.reduce(state, { type: "place", slotId: "1" }) as { ok: true; state: typeof state }).state;
    state = (cappedPlacementEngine.reduce(state, { type: "place", slotId: "3" }) as { ok: true; state: typeof state }).state;
    state = (cappedPlacementEngine.reduce(state, { type: "place", slotId: "2" }) as { ok: true; state: typeof state }).state;

    const sum = cappedPlacementEngine.summary(state);
    expect(sum.chaosScore).toBe(100);
    expect(sum.topTrapBadge).toBe(true);
    expect(sum.topTrapItemName).toBe("Trap");

    // 0 comparable pairs returns 0.
    const tiedDeck: EntityItem[] = [
      { id: "a", name: "A", tier: 3, tags: [] },
      { id: "b", name: "B", tier: 3, tags: [] },
    ];
    let tiedState = cappedPlacementEngine.init(tiedDeck, {
      ...objConfig,
      slots: TOP_5_CONFIG.slots.slice(0, 2),
    });
    tiedState = (cappedPlacementEngine.reduce(tiedState, { type: "place", slotId: "1" }) as { ok: true; state: typeof tiedState }).state;
    tiedState = (cappedPlacementEngine.reduce(tiedState, { type: "place", slotId: "2" }) as { ok: true; state: typeof tiedState }).state;
    expect(cappedPlacementEngine.summary(tiedState).chaosScore).toBe(0);

    // Taste pack returns null chaosScore, still awards S-tier trap badge.
    let tierState = cappedPlacementEngine.init(
      [{ id: "t1", name: "Oops", tier: 1, sabotage: true, tags: [] }],
      createTierCappedConfig(12, "taste"),
    );
    tierState = (cappedPlacementEngine.reduce(tierState, { type: "place", slotId: "S" }) as { ok: true; state: typeof tierState }).state;
    const tierSum = cappedPlacementEngine.summary(tierState);
    expect(tierSum.chaosScore).toBeNull();
    expect(tierSum.topTrapBadge).toBe(true);
  });

  it("never leaks future items, tier, or sabotage before game end and highlights last free slot", () => {
    const deck = makeDeck(5);
    let state = cappedPlacementEngine.init(deck, TOP_5_CONFIG);

    for (let i = 0; i < 4; i += 1) {
      const view = cappedPlacementEngine.view(state, "p1");
      const json = JSON.stringify(view);
      for (let future = i + 1; future < 5; future += 1) {
        expect(json).not.toContain(`"item-${future}"`);
      }
      expect(json).not.toContain('"tier"');
      expect(json).not.toContain('"sabotage"');
      expect(view.summary).toBeNull();
      const res = cappedPlacementEngine.reduce(state, { type: "place", slotId: String(i + 1) });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      state = res.state;
    }

    const lastView = cappedPlacementEngine.view(state, "p1");
    expect(lastView.forcedSlotId).toBe("5");
    expect(lastView.slots[4]?.isOnlyRemainingSlot).toBe(true);
    expect(cappedPlacementEngine.autoAction(state, "p1", createSeededRng("x"))).toEqual({
      type: "place",
      slotId: "5",
    });

    // Reject full slot and invalid slot cleanly.
    const fullErr = cappedPlacementEngine.reduce(state, { type: "place", slotId: "1" });
    expect(fullErr.ok).toBe(false);
    if (!fullErr.ok) expect(fullErr.error.code).toBe("SLOT_FULL");

    const badSlot = cappedPlacementEngine.reduce(state, { type: "place", slotId: "99" });
    expect(badSlot.ok).toBe(false);
    if (!badSlot.ok) expect(badSlot.error.code).toBe("INVALID_SLOT");
  });
});
