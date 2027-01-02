import { describe, expect, it } from "vitest";
import type { PackCard } from "../../../types/pack.ts";
import {
  createInitialHandState,
  drawHeroHand,
  finishPlaceTransition,
  flipNextCard,
  getCardsRemaining,
  getCurrentCard,
  HERO_HAND_SIZE,
  placeRevealedCard,
} from "../heroDeck.ts";

// >>> FIXTURES
const SAMPLE_CARDS: readonly PackCard[] = [
  { id: "c1", name: "Card 1", subtitle: "", tags: [], image: "/cards/p/c1.webp" },
  { id: "c2", name: "Card 2", subtitle: "", tags: [], image: "/cards/p/c2.webp" },
  { id: "c3", name: "Card 3", subtitle: "", tags: [], image: "   " },
  { id: "c4", name: "Card 4", subtitle: "", tags: [] },
  { id: "c5", name: "Card 5", subtitle: "", tags: [], image: "/cards/p/c5.webp" },
  { id: "c6", name: "Card 6", subtitle: "", tags: [], image: "/cards/p/c6.webp" },
  { id: "c7", name: "Card 7", subtitle: "", tags: [], image: "/cards/p/c7.webp" },
  { id: "c8", name: "Card 8", subtitle: "", tags: [], image: "/cards/p/c8.webp" },
  { id: "c1", name: "Duplicate Card 1", subtitle: "", tags: [], image: "/cards/p/c1b.webp" },
];

// >>> TESTS
describe("drawHeroHand", () => {
  it("draws 5 unique cards using only items that have an image", () => {
    const hand = drawHeroHand(SAMPLE_CARDS, "indian-street-food", "Indian Street Food", "TEST1234");
    expect(hand).toHaveLength(HERO_HAND_SIZE);
    const ids = new Set(hand.map((c) => c.id));
    expect(ids.size).toBe(HERO_HAND_SIZE);
    expect(ids.has("c3")).toBe(false);
    expect(ids.has("c4")).toBe(false);
    for (const card of hand) {
      expect(card.image.trim().length).toBeGreaterThan(0);
      expect(card.packId).toBe("indian-street-food");
      expect(card.packName).toBe("Indian Street Food");
    }
  });

  it("excludes known-missing indian-street-food images from hero hands", () => {
    const withMissing: PackCard[] = [
      { id: "chilli-potato", name: "Chilli Potato", subtitle: "", tags: [], image: "/cards/indian-street-food/chilli-potato.webp" },
      { id: "masala-dosa", name: "Masala Dosa", subtitle: "", tags: [], image: "/cards/indian-street-food/masala-dosa.webp" },
      ...SAMPLE_CARDS,
    ];
    const hand = drawHeroHand(withMissing, "indian-street-food", "Indian Street Food", "SAFE2027");
    const ids = new Set(hand.map((c) => c.id));
    expect(ids.has("chilli-potato")).toBe(false);
    expect(ids.has("masala-dosa")).toBe(false);
    expect(hand).toHaveLength(HERO_HAND_SIZE);
  });

  it("is deterministic for a given seed and pack", () => {
    const a = drawHeroHand(SAMPLE_CARDS, "indian-street-food", "Indian Street Food", "SEED9999");
    const b = drawHeroHand(SAMPLE_CARDS, "indian-street-food", "Indian Street Food", "SEED9999");
    expect(a).toEqual(b);
  });
});

describe("hero hand state machine", () => {
  it("plays a full 5-card hand from idle to done without allowing undo or overwrite", () => {
    const deck = drawHeroHand(SAMPLE_CARDS, "indian-street-food", "Indian Street Food", "PLAY2027");
    let state = createInitialHandState(deck);

    expect(state.phase).toBe("idle");
    expect(getCardsRemaining(state)).toBe(5);
    expect(getCurrentCard(state)).toBeNull();

    // Cannot place while idle.
    const earlyPlace = placeRevealedCard(state, 0);
    expect(earlyPlace.ok).toBe(false);
    if (!earlyPlace.ok) {
      expect(earlyPlace.reason).toBe("not_revealed");
    }

    const order = [2, 0, 4, 1, 3];
    for (let i = 0; i < order.length; i += 1) {
      const slot = order[i];
      if (slot === undefined) throw new Error("Missing slot index");

      state = flipNextCard(state);
      expect(state.phase).toBe("revealed");
      expect(getCurrentCard(state)?.id).toBe(deck[i]?.id);
      expect(getCardsRemaining(state)).toBe(5 - i - 1);

      // Cannot flip again until placed.
      const doubleFlip = flipNextCard(state);
      expect(doubleFlip).toBe(state);

      // Reject locked slot if already occupied.
      if (i > 0) {
        const occupiedSlot = order[0];
        if (occupiedSlot === undefined) throw new Error("Missing occupied slot");
        const lockedAttempt = placeRevealedCard(state, occupiedSlot);
        expect(lockedAttempt.ok).toBe(false);
        if (!lockedAttempt.ok) {
          expect(lockedAttempt.reason).toBe("slot_locked");
        }
      }

      const placed = placeRevealedCard(state, slot);
      expect(placed.ok).toBe(true);
      if (!placed.ok) throw new Error("Expected placement to succeed");
      expect(placed.rank).toBe(slot + 1);
      expect(placed.state.phase).toBe("placed");

      // Cannot place again during placed transition.
      const midTransition = placeRevealedCard(placed.state, 0);
      expect(midTransition.ok).toBe(false);

      state = finishPlaceTransition(placed.state);
    }

    expect(state.phase).toBe("done");
    expect(getCardsRemaining(state)).toBe(0);
    expect(getCurrentCard(state)).toBeNull();
    expect(state.slots.every((s) => s !== null)).toBe(true);

    // Flipping in done state is a no-op.
    expect(flipNextCard(state)).toBe(state);
  });

  it("rejects out-of-range slot indexes", () => {
    const deck = drawHeroHand(SAMPLE_CARDS, "movies", "Movies", "SLOTERR1");
    const revealed = flipNextCard(createInitialHandState(deck));

    const neg = placeRevealedCard(revealed, -1);
    expect(neg.ok).toBe(false);
    if (!neg.ok) expect(neg.reason).toBe("invalid_slot");

    const high = placeRevealedCard(revealed, 5);
    expect(high.ok).toBe(false);
    if (!high.ok) expect(high.reason).toBe("invalid_slot");
  });
});
