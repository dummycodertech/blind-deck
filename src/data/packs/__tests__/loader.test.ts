import { describe, expect, it } from "vitest";
import {
  hasImageFailed,
  markImageFailed,
  resetFailedImageUrls,
} from "../../../components/ui/EntityBadge.tsx";
import {
  clearPackCache,
  getAllSearchableManifests,
  loadPackWithCards,
} from "../loader.ts";
import { getPackManifest, PACK_MANIFESTS } from "../registry.ts";

// >>> PACK REGISTRY & LAZY LOADER TESTS
describe("pack registry and lazy loader", () => {
  it("exposes all 32 built-in packs with complete search metadata", () => {
    expect(PACK_MANIFESTS.length).toBe(32);
    const categoryCounts: Record<string, number> = {};
    for (const manifest of PACK_MANIFESTS) {
      expect(manifest.id.length).toBeGreaterThan(0);
      expect(manifest.name.length).toBeGreaterThan(0);
      expect(manifest.vibeTags.length).toBeGreaterThanOrEqual(8);
      expect(manifest.semanticSummary.length).toBeGreaterThan(20);
      expect(manifest.sampleCardNames.length).toBeGreaterThan(10);
      expect(["portrait", "center", "contain"]).toContain(manifest.imageFit);
      if (manifest.modeType === "entity_pool") {
        categoryCounts[manifest.category] = (categoryCounts[manifest.category] ?? 0) + 1;
      }
    }
    expect(categoryCounts).toEqual({
      sports: 6,
      "anime-gaming": 6,
      "screen-sound": 5,
      "food-drinks": 5,
      "chaos-culture": 6,
    });
    expect(getPackManifest("ipl-legends")?.imageFit).toBe("portrait");
    expect(getPackManifest("fast-food")?.imageFit).toBe("center");
    expect(getPackManifest("iconic-pokemon")?.imageFit).toBe("contain");
    expect(getAllSearchableManifests().length).toBeGreaterThanOrEqual(32);
  });

  it("loads entity_pool and slot_blueprint packs lazily and caches results", async () => {
    clearPackCache();
    const first = await loadPackWithCards("ipl-legends");
    expect(first).not.toBeNull();
    expect(first?.cards.length).toBe(50);
    expect(first?.cards[0]?.image).toBe("/cards/ipl-legends/virat-kohli.webp");
    expect(first?.cards[0]?.imageFit).toBe("portrait");
    expect(first?.cards[0]?.aliases).toContain("King Kohli");

    const second = await loadPackWithCards("ipl-legends");
    expect(second).toBe(first);

    const blueprint = await loadPackWithCards("build-gta-vii");
    expect(blueprint).not.toBeNull();
    expect(blueprint?.cards.length).toBe(30);
    expect(blueprint?.manifest.modeType).toBe("slot_blueprint");

    const missing = await loadPackWithCards("non-existent-pack");
    expect(missing).toBeNull();
  });

  it("upgrades all 28 entity_pool packs to exactly 50 unique cards with balanced tiers", async () => {
    clearPackCache();
    const entityManifests = PACK_MANIFESTS.filter((m) => m.modeType === "entity_pool");
    expect(entityManifests.length).toBe(28);

    for (const manifest of entityManifests) {
      expect(manifest.cardCount).toBe(50);
      const loaded = await loadPackWithCards(manifest.id);
      expect(loaded).not.toBeNull();
      const cards = loaded?.cards ?? [];
      expect(cards.length).toBe(50);

      const ids = new Set<string>();
      const names = new Set<string>();
      const tierCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

      for (const card of cards) {
        expect(/^[a-z0-9-]+$/.test(card.id)).toBe(true);
        expect(ids.has(card.id)).toBe(false);
        ids.add(card.id);

        const lowerName = card.name.toLowerCase();
        expect(names.has(lowerName)).toBe(false);
        names.add(lowerName);

        expect(card.subtitle.trim().length).toBeGreaterThan(0);
        expect(card.tags.length).toBeGreaterThanOrEqual(1);
        expect(card.tags.length).toBeLessThanOrEqual(2);
        expect(card.image).toBe(`/cards/${manifest.id}/${card.id}.webp`);
        expect((card.imageQuery ?? "").trim().length).toBeGreaterThan(0);
        expect((card.aliases ?? []).length).toBeGreaterThanOrEqual(2);
        expect(card.qualityTier).toBeDefined();
        if (card.qualityTier !== undefined) {
          tierCounts[card.qualityTier] = (tierCounts[card.qualityTier] ?? 0) + 1;
        }
      }

      expect(tierCounts[5]).toBe(10);
      expect(tierCounts[4]).toBe(12);
      expect(tierCounts[3]).toBe(12);
      expect(tierCounts[2]).toBe(10);
      expect(tierCounts[1]).toBe(6);
    }

    expect(getPackManifest("animals")?.imageFit).toBe("center");
    expect(getPackManifest("superheroes")?.category).toBe("anime-gaming");
  });

  it("tracks failed image URLs cleanly for silent SVG crest fallback", () => {
    resetFailedImageUrls();
    const url = "/cards/ipl-legends/missing.webp";
    expect(hasImageFailed(url)).toBe(false);
    markImageFailed(url);
    expect(hasImageFailed(url)).toBe(true);
    resetFailedImageUrls();
    expect(hasImageFailed(url)).toBe(false);
  });
});
