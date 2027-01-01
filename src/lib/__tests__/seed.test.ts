import { describe, expect, it } from "vitest";
import type { EntityPoolPack } from "../../schemas/pack.ts";
import { sampleEntityDeck } from "../../engine/sampler.ts";
import {
  SEED_ALPHABET,
  SEED_LENGTH,
  buildKeepCutUrl,
  generateSeed,
  hasPackVersionMismatch,
  parseKeepCutUrl,
} from "../seed.ts";

// >>> FIXTURE
function makePackFixture(version: number): EntityPoolPack {
  const items = Array.from({ length: 30 }, (_, idx) => ({
    id: `item-${idx + 1}`,
    name: `Item ${idx + 1}`,
    tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    sabotage: idx >= 26,
    tags: [],
  }));
  return {
    schema: 1,
    id: "ipl-legends",
    slug: "ipl-legends",
    version,
    title: "IPL Legends",
    description: "Test fixture pack.",
    basis: "taste",
    source: "curated",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut"],
    items,
  };
}

// >>> SEED GENERATION TESTS
describe("generateSeed", () => {
  it("returns 8 chars exclusively from the 32-symbol unbiased alphabet", () => {
    expect(SEED_ALPHABET).toHaveLength(32);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const seed = generateSeed();
      expect(seed).toHaveLength(SEED_LENGTH);
      for (const ch of seed) {
        expect(SEED_ALPHABET.includes(ch)).toBe(true);
      }
      seen.add(seed);
    }
    expect(seen.size).toBeGreaterThan(190);
  });
});

// >>> URL ROUND-TRIP AND CROSS-DEVICE DETERMINISM
describe("Keep/Cut seed URL helpers", () => {
  it("round-trips buildKeepCutUrl and parseKeepCutUrl", () => {
    const url = buildKeepCutUrl(
      "ipl-legends",
      2,
      "ABCD2345",
      "https://example.com/",
    );
    expect(url).toBe("https://example.com/play/keep-cut?pack=ipl-legends&v=2&seed=ABCD2345");

    const parsed = parseKeepCutUrl(url.split("?")[1] ?? "");
    expect(parsed).toEqual({
      pack: "ipl-legends",
      version: 2,
      seed: "ABCD2345",
    });
  });

  it("rejects malformed query parameters safely", () => {
    expect(parseKeepCutUrl("?pack=BAD!PACK&v=0&seed=a+b")).toEqual({
      pack: null,
      version: null,
      seed: null,
    });
    expect(parseKeepCutUrl("?pack=fast-food&v=abc&seed=")).toEqual({
      pack: "fast-food",
      version: null,
      seed: null,
    });
    expect(parseKeepCutUrl("?pack=fast-food&v=2abc&seed=GOOD2345")).toEqual({
      pack: "fast-food",
      version: null,
      seed: "GOOD2345",
    });
  });

  it("derives the exact same deck across two simulated devices and detects version mismatch", () => {
    const sharedUrl = buildKeepCutUrl("ipl-legends", 1, "ZK7P2M9Q");
    const deviceAParams = parseKeepCutUrl(sharedUrl.split("?")[1] ?? "");
    const deviceBParams = parseKeepCutUrl(sharedUrl.split("?")[1] ?? "");

    const packDeviceA = makePackFixture(1);
    const packDeviceB = {
      ...makePackFixture(1),
      items: makePackFixture(1).items.slice().reverse(),
    };

    const deckA = sampleEntityDeck(
      packDeviceA,
      10,
      "keep_cut",
      deviceAParams.seed ?? "",
    );
    const deckB = sampleEntityDeck(
      packDeviceB,
      10,
      "keep_cut",
      deviceBParams.seed ?? "",
    );

    expect(deckA.ok && deckB.ok).toBe(true);
    if (deckA.ok && deckB.ok) {
      expect(deckA.deck).toEqual(deckB.deck);
    }

    expect(hasPackVersionMismatch(deviceAParams.version, 1)).toBe(false);
    expect(hasPackVersionMismatch(deviceAParams.version, 2)).toBe(true);
    expect(hasPackVersionMismatch(null, 2)).toBe(false);
  });
});
