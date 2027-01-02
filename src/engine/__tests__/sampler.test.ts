import { describe, expect, it } from "vitest";
import type { BlueprintSlot, EntityItem, Level } from "../../schemas/pack.ts";
import {
  sampleBriefcaseDeck,
  sampleBudgetDeck,
  sampleEntityDeck,
} from "../sampler.ts";
import type { DeckSize } from "../types.ts";

// >>> FIXTURE HELPERS
function makeStandardItems(): EntityItem[] {
  const items: EntityItem[] = [];
  for (let i = 1; i <= 6; i += 1) {
    items.push({ id: `t5-${i}`, name: `T5 ${i}`, tier: 5, tags: [] });
  }
  for (let i = 1; i <= 8; i += 1) {
    items.push({ id: `t4-${i}`, name: `T4 ${i}`, tier: 4, tags: [] });
  }
  for (let i = 1; i <= 8; i += 1) {
    items.push({ id: `t3-${i}`, name: `T3 ${i}`, tier: 3, tags: [] });
  }
  for (let i = 1; i <= 4; i += 1) {
    items.push({ id: `t2-${i}`, name: `T2 ${i}`, tier: 2, tags: [] });
  }
  for (let i = 1; i <= 4; i += 1) {
    items.push({
      id: `trap-${i}`,
      name: `Trap ${i}`,
      tier: 1,
      sabotage: true,
      tags: [],
    });
  }
  return items;
}

function countByTier(deck: readonly EntityItem[]): Record<Level, number> {
  const counts: Record<Level, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const item of deck) {
    if (item.sabotage !== true) {
      counts[item.tier] += 1;
    }
  }
  return counts;
}

// >>> GOLDEN DETERMINISM AND ORDER INVARIANCE
describe("sampleEntityDeck determinism", () => {
  it("matches reviewed golden deck IDs for fixture@1:keep_cut:SEED2345", () => {
    const pack = { id: "fixture", version: 1, items: makeStandardItems() };
    const result = sampleEntityDeck(pack, 10, "keep_cut", "SEED2345");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.deck.map((item) => item.id)).toEqual([
      "t4-4",
      "t5-3",
      "t4-6",
      "t3-8",
      "t5-6",
      "t4-3",
      "trap-2",
      "t3-1",
      "t3-4",
      "t2-2",
    ]);
  });

  it("produces identical output regardless of input JSON item order", () => {
    const forward = makeStandardItems();
    const reversed = forward.slice().reverse();
    const interleaved = [
      ...forward.filter((_, i) => i % 3 === 2),
      ...forward.filter((_, i) => i % 3 === 0),
      ...forward.filter((_, i) => i % 3 === 1),
    ];

    const a = sampleEntityDeck(
      { id: "fixture", version: 1, items: forward },
      10,
      "keep_cut",
      "ORDER234",
    );
    const b = sampleEntityDeck(
      { id: "fixture", version: 1, items: reversed },
      10,
      "keep_cut",
      "ORDER234",
    );
    const c = sampleEntityDeck(
      { id: "fixture", version: 1, items: interleaved },
      10,
      "keep_cut",
      "ORDER234",
    );

    expect(a.ok && b.ok && c.ok).toBe(true);
    if (a.ok && b.ok && c.ok) {
      expect(a.deck).toEqual(b.deck);
      expect(a.deck).toEqual(c.deck);
    }
  });
});

// >>> CURVE TABLE AND VALIDATION
describe("sampleEntityDeck curve table", () => {
  const cases: Array<{
    size: DeckSize;
    eliteMin: number;
    eliteMax: number;
    traps: number;
    weak: number;
  }> = [
    { size: 5, eliteMin: 1, eliteMax: 2, traps: 1, weak: 0 },
    { size: 8, eliteMin: 1, eliteMax: 2, traps: 1, weak: 1 },
    { size: 10, eliteMin: 1, eliteMax: 3, traps: 1, weak: 1 },
    { size: 12, eliteMin: 2, eliteMax: 3, traps: 1, weak: 2 },
    { size: 15, eliteMin: 2, eliteMax: 4, traps: 2, weak: 2 },
  ];

  for (const row of cases) {
    it(`satisfies section 5.1 curve and uniqueness for size ${row.size}`, () => {
      const pack = { id: "curve-pack", version: 1, items: makeStandardItems() };
      const seenElites = new Set<number>();

      for (let i = 0; i < 60; i += 1) {
        const result = sampleEntityDeck(pack, row.size, "keep_cut", `CURVE${i}`);
        expect(result.ok).toBe(true);
        if (!result.ok) continue;

        expect(result.deck).toHaveLength(row.size);
        const ids = new Set(result.deck.map((item) => item.id));
        expect(ids.size).toBe(row.size);

        const traps = result.deck.filter((item) => item.sabotage === true).length;
        const tiers = countByTier(result.deck);
        const elites = tiers[5];
        const remainder = row.size - elites - traps - row.weak;

        expect(traps).toBe(row.traps);
        expect(elites).toBeGreaterThanOrEqual(row.eliteMin);
        expect(elites).toBeLessThanOrEqual(row.eliteMax);
        expect(tiers[2]).toBe(row.weak);
        expect(tiers[4]).toBe(Math.ceil(remainder / 2));
        expect(tiers[3]).toBe(Math.floor(remainder / 2));
        expect(tiers[1]).toBe(0);
        seenElites.add(elites);
      }

      // Confirm elite count actually spans the full allowed range.
      for (let e = row.eliteMin; e <= row.eliteMax; e += 1) {
        expect(seenElites.has(e)).toBe(true);
      }
    });
  }

  it("returns validation errors without throwing for bad size, small pool, or duplicates", () => {
    const pack = { id: "err-pack", version: 1, items: makeStandardItems() };
    const badSize = sampleEntityDeck(pack, 9, "keep_cut", "BADSIZE1");
    expect(badSize.ok).toBe(false);
    if (!badSize.ok) expect(badSize.error.code).toBe("INVALID_DECK_SIZE");

    const smallPool = sampleEntityDeck(
      { id: "small", version: 1, items: makeStandardItems().slice(0, 7) },
      8,
      "keep_cut",
      "SMALL123",
    );
    expect(smallPool.ok).toBe(false);
    if (!smallPool.ok) expect(smallPool.error.code).toBe("INSUFFICIENT_ITEMS");

    const dupItems = makeStandardItems();
    dupItems[1] = { ...dupItems[1]!, id: dupItems[0]!.id }; // 30 fixture items
    const dupResult = sampleEntityDeck(
      { id: "dup", version: 1, items: dupItems },
      10,
      "keep_cut",
      "DUP12345",
    );
    expect(dupResult.ok).toBe(false);
    if (!dupResult.ok) expect(dupResult.error.code).toBe("DUPLICATE_ITEM_ID");
  });

  it("rejects misspelled modes at compile time via SamplerMode union", () => {
    const pack = { id: "type-pack", version: 1, items: makeStandardItems() };
    // @ts-expect-error misspelled mode slug must fail typecheck
    const misspelled = sampleEntityDeck(pack, 10, "keep-cut", "TYPE1234");
    expect(misspelled.ok).toBe(true);
  });
});

// >>> TRAP POOL AND SHORTFALL RULES
describe("sampleEntityDeck trap and shortfall rules", () => {
  it("routes sabotage items to the trap pool regardless of tier", () => {
    const items: EntityItem[] = [
      { id: "fake-elite", name: "Fake Elite", tier: 5, sabotage: true, tags: [] },
      { id: "e1", name: "E1", tier: 5, tags: [] },
      { id: "e2", name: "E2", tier: 5, tags: [] },
      { id: "t4-1", name: "T4 1", tier: 4, tags: [] },
      { id: "t3-1", name: "T3 1", tier: 3, tags: [] },
    ];
    const result = sampleEntityDeck(
      { id: "disjoint", version: 1, items },
      5,
      "keep_cut",
      "DISJOINT",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const traps = result.deck.filter((item) => item.sabotage === true);
    expect(traps.map((item) => item.id)).toEqual(["fake-elite"]);
    expect(result.deck.filter((item) => item.sabotage !== true && item.tier === 5).length).toBeGreaterThanOrEqual(1);
  });

  it("falls back to tier 1 and then nearest lower tier when traps are absent", () => {
    const withTier1: EntityItem[] = [
      { id: "e1", name: "E1", tier: 5, tags: [] },
      { id: "e2", name: "E2", tier: 5, tags: [] },
      { id: "t4", name: "T4", tier: 4, tags: [] },
      { id: "t3", name: "T3", tier: 3, tags: [] },
      { id: "t1", name: "T1", tier: 1, tags: [] },
    ];
    const res1 = sampleEntityDeck(
      { id: "no-trap-t1", version: 1, items: withTier1 },
      5,
      "keep_cut",
      "NOTRAP01",
    );
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.deck.some((item) => item.id === "t1")).toBe(true);
    }

    const withoutTier1: EntityItem[] = [
      { id: "e1", name: "E1", tier: 5, tags: [] },
      { id: "e2", name: "E2", tier: 5, tags: [] },
      { id: "t4", name: "T4", tier: 4, tags: [] },
      { id: "t3", name: "T3", tier: 3, tags: [] },
      { id: "t2", name: "T2", tier: 2, tags: [] },
    ];
    const res2 = sampleEntityDeck(
      { id: "no-trap-t2", version: 1, items: withoutTier1 },
      5,
      "keep_cut",
      "NOTRAP02",
    );
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.deck.some((item) => item.id === "t2")).toBe(true);
    }
  });

  it("breaks shortfall ties toward the lower tier", () => {
    // Size 5 has 1 trap, 1-2 elites, 0 weak, and remaining tier 4/3 items.
    // With 0 tier 4 items, deficit for tier 4 must take tier 3 before tier 5.
    const items: EntityItem[] = [
      { id: "trap-1", name: "Trap", tier: 1, sabotage: true, tags: [] },
      { id: "e1", name: "E1", tier: 5, tags: [] },
      { id: "e2", name: "E2", tier: 5, tags: [] },
      { id: "e3", name: "E3", tier: 5, tags: [] },
      { id: "t3-1", name: "T3 1", tier: 3, tags: [] },
      { id: "t3-2", name: "T3 2", tier: 3, tags: [] },
      { id: "t3-3", name: "T3 3", tier: 3, tags: [] },
    ];
    const result = sampleEntityDeck(
      { id: "tie-lower", version: 1, items },
      5,
      "keep_cut",
      "TIELOWER",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const counts = countByTier(result.deck);
    // All tier 4 deficit slots must pull from tier 3 instead of spare tier 5s.
    expect(counts[3] + counts[5]).toBe(4);
    expect(counts[5]).toBeLessThanOrEqual(2);
    expect(counts[3]).toBeGreaterThanOrEqual(2);
  });

  it("fills remaining slots with unused traps on a trap-heavy 10-item pack", () => {
    const items: EntityItem[] = [
      { id: "e1", name: "E1", tier: 5, tags: [] },
      { id: "e2", name: "E2", tier: 5, tags: [] },
      { id: "t4-1", name: "T4 1", tier: 4, tags: [] },
      { id: "t3-1", name: "T3 1", tier: 3, tags: [] },
      { id: "t3-2", name: "T3 2", tier: 3, tags: [] },
      { id: "t2-1", name: "T2 1", tier: 2, tags: [] },
      { id: "trap-1", name: "Trap 1", tier: 1, sabotage: true, tags: [] },
      { id: "trap-2", name: "Trap 2", tier: 1, sabotage: true, tags: [] },
      { id: "trap-3", name: "Trap 3", tier: 1, sabotage: true, tags: [] },
      { id: "trap-4", name: "Trap 4", tier: 1, sabotage: true, tags: [] },
    ];
    const result = sampleEntityDeck(
      { id: "trap-heavy", version: 1, items },
      10,
      "keep_cut",
      "HEAVY234",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.deck).toHaveLength(10);
    expect(new Set(result.deck.map((item) => item.id)).size).toBe(10);
    expect(result.deck.filter((item) => item.sabotage === true)).toHaveLength(4);
  });
});

// >>> STATISTICAL LATE-TRAP DISTRIBUTION
describe("sampleEntityDeck late-trap distribution", () => {
  it("places table traps in the last 40% at rate 0.70 +/- 0.03 over 5,000 seeds", () => {
    const pack = { id: "stats-pack", version: 1, items: makeStandardItems() };
    const trials = 5_000;
    let lateCountTwoBucket = 0;
    let lateCountAuction = 0;

    for (let i = 0; i < trials; i += 1) {
      const seed = `S${i.toString(36).toUpperCase()}`;

      const kc = sampleEntityDeck(pack, 10, "keep_cut", seed);
      expect(kc.ok).toBe(true);
      if (kc.ok) {
        const trapIndex = kc.deck.findIndex((item) => item.sabotage === true);
        if (trapIndex >= 6) {
          lateCountTwoBucket += 1;
        }
      }

      const auc = sampleEntityDeck(pack, 10, "auction", seed);
      expect(auc.ok).toBe(true);
      if (auc.ok) {
        const trapIndex = auc.deck.findIndex((item) => item.sabotage === true);
        if (trapIndex >= 6) {
          lateCountAuction += 1;
        }
      }
    }

    const twoBucketRate = lateCountTwoBucket / trials;
    const auctionRate = lateCountAuction / trials;

    expect(twoBucketRate).toBeGreaterThanOrEqual(0.67);
    expect(twoBucketRate).toBeLessThanOrEqual(0.73);

    // Phase 2 rule: auction deals zero traps across all 5,000 seeds.
    expect(auctionRate).toBe(0);
  });
});

// >>> BLUEPRINT SAMPLER TESTS (SECTION 5.2)
function makeSlot(
  id: string,
  label: string,
  extra?: { id: string; cost: Level; sabotage?: boolean },
): BlueprintSlot {
  const options = [1, 2, 3, 4, 5].map((cost) => ({
    id: `${id}-c${cost}`,
    name: `${label} ${cost}`,
    cost: cost as Level,
  }));
  if (extra !== undefined) {
    options.push({
      id: extra.id,
      name: `${label} Extra`,
      cost: extra.cost,
      ...(extra.sabotage !== undefined ? { sabotage: extra.sabotage } : {}),
    });
  } else {
    options.push({
      id: `${id}-extra`,
      name: `${label} Extra`,
      cost: 3 as Level,
    });
  }
  return { id, label, options };
}

describe("blueprint deck samplers", () => {
  it("samples 4 ordered slots with costs 1..5 ascending for budget and ignores option order", () => {
    const slots = [
      makeSlot("s1", "One"),
      makeSlot("s2", "Two"),
      makeSlot("s3", "Three"),
      makeSlot("s4", "Four"),
      makeSlot("s5", "Five"),
    ];
    const reversedSlots = slots.map((slot) => ({
      ...slot,
      options: slot.options.slice().reverse(),
    }));

    const a = sampleBudgetDeck({ id: "bp", version: 1, slots }, "BUDGET01");
    const b = sampleBudgetDeck({ id: "bp", version: 1, slots: reversedSlots }, "BUDGET01");
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;

    expect(a.deck).toEqual(b.deck);
    expect(a.deck).toHaveLength(4);

    // Original slot order must be preserved.
    const slotOrder = a.deck.map((s) => slots.findIndex((x) => x.id === s.slotId));
    expect(slotOrder).toEqual(slotOrder.slice().sort((x, y) => x - y));

    for (const sampledSlot of a.deck) {
      expect(sampledSlot.options.map((o) => o.cost)).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it("picks 6 briefcase cases prioritizing sabotage, then cost 2-4, then remaining unused", () => {
    const slots: BlueprintSlot[] = [
      makeSlot("sab", "Sabotage", { id: "sab-trap", cost: 1, sabotage: true }),
      makeSlot("mid", "Mid", { id: "mid-4", cost: 4 }),
      makeSlot("fb", "Fallback", { id: "fb-5", cost: 5 }),
      {
        id: "sab-vs-mid",
        label: "Priority",
        options: [
          { id: "p-1", name: "P1", cost: 1 },
          { id: "p-2", name: "P2", cost: 2 },
          { id: "p-3", name: "P3", cost: 3 },
          { id: "p-4", name: "P4", cost: 4 },
          { id: "p-5", name: "P5", cost: 5 },
          { id: "p-mid-extra", name: "PM", cost: 3 },
          { id: "p-trap", name: "PT", cost: 1, sabotage: true },
        ],
      },
    ];

    const res = sampleBriefcaseDeck({ id: "case", version: 1, slots }, "CASE0001");
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.deck).toHaveLength(4);
    for (const round of res.deck) {
      expect(round.cases).toHaveLength(6);
      const costs = round.cases.map((c) => c.cost);
      for (const req of [1, 2, 3, 4, 5] as const) {
        expect(costs).toContain(req);
      }
    }

    // Sabotage beats mid-cost extra.
    const priorityRound = res.deck[3]!; // length === 4
    expect(priorityRound.cases.some((c) => c.id === "p-trap")).toBe(true);
    // Fallback picks cost 5 when no sabotage or cost 2-4 extra exists.
    const fallbackRound = res.deck[2]!; // length === 4
    expect(fallbackRound.cases.some((c) => c.id === "fb-5")).toBe(true);
  });

  it("returns validation errors for too few slots or missing cost", () => {
    const shortPack = { id: "short", version: 1, slots: [makeSlot("a", "A")] };
    expect(sampleBudgetDeck(shortPack, "ERR1").ok).toBe(false);
    expect(sampleBriefcaseDeck(shortPack, "ERR1").ok).toBe(false);

    const missingCostSlots = [
      makeSlot("a", "A"),
      makeSlot("b", "B"),
      makeSlot("c", "C"),
      {
        id: "d",
        label: "D",
        options: [1, 2, 3, 4].map((c) => ({ id: `d-${c}`, name: `D${c}`, cost: c as Level })),
      },
    ];
    expect(sampleBudgetDeck({ id: "mc", version: 1, slots: missingCostSlots }, "ERR2").ok).toBe(false);
  });

  it("deals zero traps in non-keep_cut entity modes and 1-2 hidden traps in keep_cut", () => {
    const pack = { id: "ipl-legends", version: 1, items: makeStandardItems() };
    const noTrapModes = [
      "blind_top",
      "blind_tier",
      "attack_defend",
      "auction",
    ] as const;

    for (const mode of noTrapModes) {
      const size: DeckSize = mode === "blind_tier" ? 12 : 10;
      for (let i = 0; i < 10; i += 1) {
        const res = sampleEntityDeck(pack, size, mode, `PURE${i}`);
        expect(res.ok).toBe(true);
        if (!res.ok) continue;
        expect(res.deck.filter((item) => item.sabotage === true)).toHaveLength(0);
      }
    }

    const kc10 = sampleEntityDeck(pack, 10, "keep_cut", "KC10");
    expect(kc10.ok).toBe(true);
    if (kc10.ok) {
      const count = kc10.deck.filter((item) => item.sabotage === true).length;
      expect(count).toBeGreaterThanOrEqual(1);
      expect(count).toBeLessThanOrEqual(2);
    }

    const kc15 = sampleEntityDeck(pack, 15, "keep_cut", "KC15");
    expect(kc15.ok).toBe(true);
    if (kc15.ok) {
      const count = kc15.deck.filter((item) => item.sabotage === true).length;
      expect(count).toBeGreaterThanOrEqual(1);
      expect(count).toBeLessThanOrEqual(2);
    }
  });
});
