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
  it("exposes all 12 built-in packs with complete search metadata", () => {
    expect(PACK_MANIFESTS.length).toBe(12);
    for (const manifest of PACK_MANIFESTS) {
      expect(manifest.id.length).toBeGreaterThan(0);
      expect(manifest.name.length).toBeGreaterThan(0);
      expect(manifest.vibeTags.length).toBeGreaterThanOrEqual(8);
      expect(manifest.semanticSummary.length).toBeGreaterThan(20);
      expect(manifest.sampleCardNames.length).toBeGreaterThan(10);
      expect(["portrait", "center", "contain"]).toContain(manifest.imageFit);
    }
    expect(getPackManifest("ipl-legends")?.imageFit).toBe("portrait");
    expect(getPackManifest("fast-food")?.imageFit).toBe("center");
    expect(getAllSearchableManifests().length).toBeGreaterThanOrEqual(12);
  });

  it("loads entity_pool and slot_blueprint packs lazily and caches results", async () => {
    clearPackCache();
    const first = await loadPackWithCards("ipl-legends");
    expect(first).not.toBeNull();
    expect(first?.cards.length).toBe(36);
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
