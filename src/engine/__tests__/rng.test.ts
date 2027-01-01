import { describe, expect, it } from "vitest";
import {
  buildSeedString,
  createSeededRng,
  cyrb128,
  mulberry32,
  shuffle,
} from "../rng.ts";

// >>> SEED STRING AND GOLDEN DETERMINISM
describe("rng determinism", () => {
  it("formats seed string as packId@version:mode:seed", () => {
    expect(buildSeedString("ipl-legends", 1, "keep_cut", "ABCD2345")).toBe(
      "ipl-legends@1:keep_cut:ABCD2345",
    );
  });

  it("matches reviewed golden cyrb128 hashes", () => {
    expect(cyrb128("apple")).toEqual([
      1165469771,
      1967222260,
      3348355334,
      304515996,
    ]);
    expect(cyrb128("ipl-legends@1:keep_cut:ABCD2345")).toEqual([
      1530530332,
      4007530599,
      2417442362,
      1851178046,
    ]);
  });

  it("matches reviewed golden mulberry32 outputs", () => {
    const rngZero = mulberry32(0);
    expect([rngZero(), rngZero(), rngZero()]).toEqual([
      0.26642920868471265,
      0.0003297457005828619,
      0.2232720274478197,
    ]);

    const seeded = createSeededRng("ipl-legends@1:keep_cut:ABCD2345");
    expect([seeded(), seeded(), seeded(), seeded(), seeded()]).toEqual([
      0.659132901346311,
      0.20533848833292723,
      0.16207340196706355,
      0.5896544363349676,
      0.2192582266870886,
    ]);
  });

  it("keeps all generated numbers within [0, 1)", () => {
    const rng = createSeededRng("bounds-check@1:keep_cut:23456789");
    for (let i = 0; i < 10_000; i += 1) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("produces different sequences for different seeds", () => {
    const a = createSeededRng("pack@1:keep_cut:AAAA2222");
    const b = createSeededRng("pack@1:keep_cut:BBBB3333");
    const seqA = Array.from({ length: 5 }, () => a());
    const seqB = Array.from({ length: 5 }, () => b());
    expect(seqA).not.toEqual(seqB);
  });
});

// >>> FISHER-YATES SHUFFLE
describe("shuffle", () => {
  it("does not mutate the input array and preserves all elements", () => {
    const input = ["a", "b", "c", "d", "e", "f"];
    const snapshot = input.slice();
    const rng = createSeededRng("shuffle-test@1:keep_cut:ZZZZ9999");
    const result = shuffle(input, rng);

    expect(input).toEqual(snapshot);
    expect(result).not.toBe(input);
    expect(result.slice().sort()).toEqual(snapshot.slice().sort());
  });

  it("handles empty and single-element arrays", () => {
    const rng = mulberry32(42);
    expect(shuffle([], rng)).toEqual([]);
    expect(shuffle(["only"], rng)).toEqual(["only"]);
  });

  it("reaches all 6 permutations of 3 elements with fair frequencies", () => {
    const counts = new Map<string, number>();
    const trials = 6_000;
    for (let i = 0; i < trials; i += 1) {
      const rng = createSeededRng(`perm@1:keep_cut:${i}`);
      const key = shuffle(["a", "b", "c"], rng).join("");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    expect(counts.size).toBe(6);
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(800);
      expect(count).toBeLessThan(1200);
    }
  });
});
