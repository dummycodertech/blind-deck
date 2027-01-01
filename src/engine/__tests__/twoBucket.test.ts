import { describe, expect, it } from "vitest";
import type { EntityItem } from "../../schemas/pack.ts";
import { mulberry32 } from "../rng.ts";
import { twoBucketEngine } from "../twoBucket.ts";
import { KEEP_CUT_CONFIG, type TwoBucketConfig, type TwoBucketId } from "../types.ts";

// >>> FIXTURE DECK
function makeDeck10(): EntityItem[] {
  return Array.from({ length: 10 }, (_, idx) => ({
    id: `future-item-${idx + 1}`,
    name: `Card ${idx + 1}`,
    subtitle: `Sub ${idx + 1}`,
    tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    sabotage: idx === 7,
    tags: [`tag-${idx + 1}`],
  }));
}

function generateAll252Paths(): TwoBucketId[][] {
  const paths: TwoBucketId[][] = [];

  function walk(keepLeft: number, cutLeft: number, current: TwoBucketId[]) {
    if (keepLeft === 0 && cutLeft === 0) {
      paths.push(current.slice());
      return;
    }
    if (keepLeft > 0) {
      current.push("keep");
      walk(keepLeft - 1, cutLeft, current);
      current.pop();
    }
    if (cutLeft > 0) {
      current.push("cut");
      walk(keepLeft, cutLeft - 1, current);
      current.pop();
    }
  }

  walk(5, 5, []);
  return paths;
}

// >>> EXHAUSTIVE 252-PATH TEST
describe("twoBucketEngine exhaustive paths", () => {
  it("completes all 252 distinct 5-keep / 5-cut paths with exact outcomes and forced banners", () => {
    const deck = makeDeck10();
    const paths = generateAll252Paths();
    expect(paths).toHaveLength(252);

    for (const path of paths) {
      let state = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);
      let expectedForcedCount = 0;

      for (let i = 0; i < path.length; i += 1) {
        const chosen = path[i]!; // loop guarantees 0 <= i < path.length
        const v = twoBucketEngine.view(state, "solo");
        const legal = twoBucketEngine.legalActions(state, "solo");

        if (v.keepCount === 5) {
          expect(chosen).toBe("cut");
          expect(legal).toEqual([{ type: "place", bucket: "cut" }]);
          expect(v.forced).toEqual({
            bucket: "cut",
            banner: "AUTO-CUT: MISSED",
          });
          const rejected = twoBucketEngine.reduce(state, {
            type: "place",
            bucket: "keep",
          });
          expect(rejected.ok).toBe(false);
          if (!rejected.ok) expect(rejected.error.code).toBe("BUCKET_FULL");
          expectedForcedCount += 1;
        } else if (v.cutCount === 5) {
          expect(chosen).toBe("keep");
          expect(legal).toEqual([{ type: "place", bucket: "keep" }]);
          expect(v.forced).toEqual({
            bucket: "keep",
            banner: "FORCED KEEP",
          });
          const rejected = twoBucketEngine.reduce(state, {
            type: "place",
            bucket: "cut",
          });
          expect(rejected.ok).toBe(false);
          if (!rejected.ok) expect(rejected.error.code).toBe("BUCKET_FULL");
          expectedForcedCount += 1;
        } else {
          expect(v.forced).toBeNull();
          expect(legal).toHaveLength(2);
        }

        const next = twoBucketEngine.reduce(state, {
          type: "place",
          bucket: chosen,
        });
        expect(next.ok).toBe(true);
        if (!next.ok) return;
        state = next.state;
      }

      expect(twoBucketEngine.isOver(state)).toBe(true);
      expect(twoBucketEngine.legalActions(state, "solo")).toEqual([]);

      const sum = twoBucketEngine.summary(state);
      expect(sum.kept).toHaveLength(5);
      expect(sum.cut).toHaveLength(5);
      expect(sum.forcedCount).toBe(expectedForcedCount);
      expect(sum.sequence).toEqual(path.map((b) => (b === "keep" ? "K" : "C")));

      const combinedIds = new Set([
        ...sum.kept.map((item) => item.id),
        ...sum.cut.map((item) => item.id),
      ]);
      expect(combinedIds.size).toBe(10);
    }
  });
});

// >>> FINALITY, ERRORS, AND IMMUTABILITY
describe("twoBucketEngine contract and safety", () => {
  it("never mutates input deck or previous state snapshots", () => {
    const deck = makeDeck10();
    const initial = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);
    const snapshotBefore = JSON.stringify(initial);

    deck[0]!.name = "MUTATED"; // fixture deck has 10 items
    deck[0]!.tags.push("tampered"); // fixture deck has 10 items

    const step = twoBucketEngine.reduce(initial, {
      type: "place",
      bucket: "keep",
    });
    expect(step.ok).toBe(true);
    expect(JSON.stringify(initial)).toBe(snapshotBefore);
  });

  it("returns errors without throwing on malformed or post-game actions", () => {
    const deck = makeDeck10();
    let state = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);

    const badActions: unknown[] = [
      null,
      undefined,
      {},
      { type: "undo" },
      { type: "place", bucket: "sideways" },
    ];
    for (const bad of badActions) {
      const result = twoBucketEngine.reduce(
        state,
        bad as Parameters<typeof twoBucketEngine.reduce>[1],
      );
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe("INVALID_ACTION");
    }

    for (let i = 0; i < 10; i += 1) {
      const bucket: TwoBucketId = i < 5 ? "keep" : "cut";
      const next = twoBucketEngine.reduce(state, { type: "place", bucket });
      expect(next.ok).toBe(true);
      if (next.ok) state = next.state;
    }

    const afterOver = twoBucketEngine.reduce(state, {
      type: "place",
      bucket: "keep",
    });
    expect(afterOver.ok).toBe(false);
    if (!afterOver.ok) expect(afterOver.error.code).toBe("GAME_OVER");
  });

  it("produces deterministic autoAction and respects forced moves", () => {
    const deck = makeDeck10();
    const initial = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);
    const rngA = mulberry32(12345);
    const rngB = mulberry32(12345);
    expect(twoBucketEngine.autoAction(initial, "p1", rngA)).toEqual(
      twoBucketEngine.autoAction(initial, "p1", rngB),
    );

    let state = initial;
    for (let i = 0; i < 5; i += 1) {
      const next = twoBucketEngine.reduce(state, {
        type: "place",
        bucket: "keep",
      });
      if (next.ok) state = next.state;
    }
    expect(twoBucketEngine.autoAction(state, "p1", mulberry32(99))).toEqual({
      type: "place",
      bucket: "cut",
    });
  });

  it("supports alternate mode config labels without engine changes", () => {
    const attackDefendConfig: TwoBucketConfig = {
      mode: "attack_defend",
      capacity: 5,
      keepLabel: "DEFEND",
      cutLabel: "ATTACK",
      forcedKeepBanner: "FORCED TO DEFEND",
      forcedCutBanner: "SENT TO ATTACK",
      keepHeading: "Defending you",
      cutHeading: "Coming for you",
      keepCode: "D",
      cutCode: "A",
      basis: "taste",
    };

    let state = twoBucketEngine.init(makeDeck10(), attackDefendConfig);
    for (let i = 0; i < 5; i += 1) {
      const next = twoBucketEngine.reduce(state, {
        type: "place",
        bucket: "cut",
      });
      if (next.ok) state = next.state;
    }

    const v = twoBucketEngine.view(state, "solo");
    expect(v.forced).toEqual({
      bucket: "keep",
      banner: "FORCED TO DEFEND",
    });
    expect(v.sequence).toEqual(["A", "A", "A", "A", "A"]);
  });
});

// >>> LEAK TEST
describe("twoBucketEngine view leak protection", () => {
  it("never exposes future items, tier, sabotage, or powerScore during active play", () => {
    const deck = makeDeck10();
    let state = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);

    for (let step = 0; step < 10; step += 1) {
      const v = twoBucketEngine.view(state, "solo");
      const serialized = JSON.stringify(v);

      expect(v.isOver).toBe(false);
      expect(v.summary).toBeNull();
      expect(serialized).not.toContain('"tier"');
      expect(serialized).not.toContain('"sabotage"');
      expect(serialized).not.toContain('"powerScore"');

      // Assert no future item IDs appear anywhere in the serialized view.
      for (let futureIdx = step + 1; futureIdx < deck.length; futureIdx += 1) {
        expect(serialized).not.toContain(deck[futureIdx]!.id); // fixture deck has 10 items
      }

      const bucket: TwoBucketId = step % 2 === 0 ? "keep" : "cut";
      const next = twoBucketEngine.reduce(state, { type: "place", bucket });
      expect(next.ok).toBe(true);
      if (next.ok) state = next.state;
    }

    const endView = twoBucketEngine.view(state, "solo");
    expect(endView.isOver).toBe(true);
    expect(endView.currentItem).toBeNull();
    expect(endView.summary).not.toBeNull();
    const endSerialized = JSON.stringify(endView.summary);
    expect(endSerialized).toContain('"tier"');
    expect(endSerialized).toContain('"sabotage":true');
  });
});
