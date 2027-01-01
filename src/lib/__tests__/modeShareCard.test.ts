import { describe, expect, it } from "vitest";
import { formatModeShareText } from "../modeShareCard.ts";

// >>> TESTS
describe("formatModeShareText", () => {
  it("formats mode sections, taste opinion disclaimer, seed link, and zero emojis", () => {
    const text = formatModeShareText({
      modeLabel: "Attack vs. Defend",
      packTitle: "Superheroes",
      basis: "taste",
      seed: "AD123456",
      shareUrl: "https://example.com/play/attack-defend?pack=superheroes&v=1&seed=AD123456",
      headline: "5 defending vs 5 attacking",
      sections: [
        { heading: "Defending you", accent: "emerald", lines: ["Superman", "Batman"] },
        { heading: "Coming for you", accent: "crimson", lines: ["Thor", "Hulk"] },
      ],
    });

    expect(text).toContain("Attack vs. Defend: Superheroes");
    expect(text).toContain("Defending you: Superman, Batman");
    expect(text).toContain("opinion, not fact");
    expect(text).toContain("Seed: AD123456");
    expect(/\p{Extended_Pictographic}/u.test(text)).toBe(false);
  });
});
