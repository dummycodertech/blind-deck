import { describe, expect, it } from "vitest";
import type { TwoBucketSummary } from "../../engine/types.ts";
import { formatShareText } from "../shareCard.ts";

// >>> FIXTURE
function makeSummary(): TwoBucketSummary {
  return {
    mode: "keep_cut",
    basis: "taste",
    kept: [
      { id: "k1", name: "Virat Kohli", tier: 5, tags: [] },
      { id: "k2", name: "MS Dhoni", tier: 5, tags: [] },
      { id: "k3", name: "Jasprit Bumrah", tier: 5, tags: [] },
      { id: "k4", name: "Andre Russell", tier: 4, tags: [] },
      { id: "k5", name: "Gully Cricket Uncle", tier: 1, sabotage: true, tags: [] },
    ],
    cut: [
      { id: "c1", name: "Rohit Sharma", tier: 5, tags: [] },
      { id: "c2", name: "Lasith Malinga", tier: 5, tags: [] },
      { id: "c3", name: "Sunil Narine", tier: 5, tags: [] },
      { id: "c4", name: "Rashid Khan", tier: 4, tags: [] },
      { id: "c5", name: "Chris Gayle", tier: 4, tags: [] },
    ],
    sequence: ["K", "C", "K", "C", "K", "C", "K", "C", "C", "K"],
    forcedCount: 1,
  };
}

// >>> TESTS
describe("formatShareText", () => {
  it("includes pack title, exact K/C sequence, kept/missed names, seed, and link", () => {
    const text = formatShareText({
      packTitle: "IPL Legends",
      packBasis: "taste",
      seed: "ABCD2345",
      shareUrl: "https://example.com/play/keep-cut?pack=ipl-legends&v=1&seed=ABCD2345",
      summary: makeSummary(),
    });

    expect(text).toContain("Keep 5 / Cut 5: IPL Legends");
    expect(text).toContain("Sequence: K C K C K C K C C K");
    expect(text).toContain("Kept: Virat Kohli, MS Dhoni, Jasprit Bumrah, Andre Russell, Gully Cricket Uncle");
    expect(text).toContain("Missed: Rohit Sharma, Lasith Malinga, Sunil Narine, Rashid Khan, Chris Gayle");
    expect(text).toContain("Seed: ABCD2345");
    expect(text).toContain("https://example.com/play/keep-cut?pack=ipl-legends&v=1&seed=ABCD2345");
  });

  it("contains zero emoji or pictographic characters", () => {
    const text = formatShareText({
      packTitle: "Anime Fighters",
      packBasis: "taste",
      seed: "ZK7P2M9Q",
      shareUrl: "https://example.com/play/keep-cut?pack=anime-fighters&v=1&seed=ZK7P2M9Q",
      summary: makeSummary(),
    });

    expect(/\p{Extended_Pictographic}/u.test(text)).toBe(false);
  });
});
