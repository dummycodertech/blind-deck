import { describe, expect, it } from "vitest";
import {
  CARD_FRAME_STYLES,
  fnv1aHash,
  getCardFrameStyle,
  getEditorialFallbackTone,
} from "../cardFrameStyle.ts";

// >>> CARD FRAME STYLE TESTS
describe("cardFrameStyle", () => {
  it("defines 6 distinct non-spoiler studio card frames", () => {
    expect(CARD_FRAME_STYLES).toHaveLength(6);
    const ids = new Set(CARD_FRAME_STYLES.map((f) => f.id));
    expect(ids.size).toBe(6);
  });

  it("maps card IDs deterministically via FNV-1a so every room player sees the same frame", () => {
    const a = getCardFrameStyle("virat-kohli");
    const b = getCardFrameStyle("virat-kohli");
    expect(a.id).toBe(b.id);
    expect(fnv1aHash("virat-kohli")).toBe(fnv1aHash("virat-kohli"));
  });

  it("reaches all 6 frames across realistic card IDs", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i += 1) {
      seen.add(getCardFrameStyle(`card-item-${i}`).id);
    }
    expect(seen.size).toBe(6);
  });

  it("returns deterministic matte editorial fallback tones without shields", () => {
    const t1 = getEditorialFallbackTone("ipl-legends:Virat Kohli");
    const t2 = getEditorialFallbackTone("ipl-legends:Virat Kohli");
    expect(t1).toEqual(t2);
    expect(t1.bg).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(t1.fg).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});
