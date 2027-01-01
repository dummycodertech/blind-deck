import { describe, expect, it } from "vitest";
import { PACK_MANIFESTS } from "../../data/packs/registry.ts";
import { fuseHybridResults } from "../hybridSearch.ts";
import { createLexicalIndex } from "../lexicalSearch.ts";

// >>> HYBRID DIRECT + SEMANTIC PACK SEARCH TESTS
describe("hybrid pack search", () => {
  const index = createLexicalIndex(PACK_MANIFESTS);

  it("ranks exact pack title queries first with EXACT reason", () => {
    const lex = index.search("IPL Legends");
    const fused = fuseHybridResults(PACK_MANIFESTS, lex, []);
    expect(fused[0]?.packId).toBe("ipl-legends");
    expect(fused[0]?.matchReason).toBe("EXACT");

    const food = fuseHybridResults(PACK_MANIFESTS, index.search("Fast Food"), []);
    expect(food[0]?.packId).toBe("fast-food");
    expect(food[0]?.matchReason).toBe("EXACT");
  });

  it("tolerates typos via MiniSearch fuzzy matching", () => {
    const cricket = index.search("criket");
    expect(cricket.slice(0, 3).map((h) => h.packId)).toContain("ipl-legends");

    const shake = index.search("milksake");
    expect(shake[0]?.packId).toBe("dream-milkshake");

    const bollywood = index.search("bollywod");
    expect(bollywood.slice(0, 3).map((h) => h.packId)).toContain("movies");

    const heroes = index.search("superheros");
    expect(heroes.slice(0, 2).map((h) => h.packId)).toContain("superheroes");
  });

  it("matches individual cards and aliases with CARD MATCH badge", () => {
    const kohli = fuseHybridResults(PACK_MANIFESTS, index.search("Virat Kohli"), []);
    expect(kohli[0]?.packId).toBe("ipl-legends");
    expect(kohli[0]?.matchReason).toBe("CARD MATCH");
    expect(kohli[0]?.matchedCards).toContain("Virat Kohli");

    const kingKohli = fuseHybridResults(PACK_MANIFESTS, index.search("King Kohli"), []);
    expect(kingKohli[0]?.packId).toBe("ipl-legends");
    expect(kingKohli[0]?.matchReason).toBe("CARD MATCH");

    const goku = fuseHybridResults(PACK_MANIFESTS, index.search("Goku"), []);
    expect(goku[0]?.packId).toBe("anime-fighters");
    expect(goku[0]?.matchReason).toBe("CARD MATCH");
    expect(goku[0]?.matchedCards).toContain("Goku");

    const spidey = fuseHybridResults(PACK_MANIFESTS, index.search("Spider-Man"), []);
    expect(spidey[0]?.packId).toBe("superheroes");
    expect(spidey[0]?.matchedCards).toContain("Spider-Man");

    const pavBhaji = fuseHybridResults(PACK_MANIFESTS, index.search("Pav Bhaji"), []);
    expect(pavBhaji[0]?.packId).toBe("fast-food");
    expect(pavBhaji[0]?.matchedCards).toContain("Pav Bhaji");
  });

  it("expands casual vibe queries at 0ms via concept synonym map", () => {
    const lateNight = index.search("late night food").map((h) => h.packId);
    expect(lateNight.slice(0, 3)).toContain("fast-food");
    expect(lateNight.slice(0, 3)).toContain("dream-milkshake");

    const desi = index.search("desi").map((h) => h.packId);
    expect(desi.slice(0, 4)).toContain("ipl-legends");
    expect(desi.slice(0, 4)).toContain("fast-food");

    const hungry = index.search("hungry").map((h) => h.packId);
    expect(hungry.slice(0, 2)).toContain("fast-food");

    const fighting = index.search("fighting").map((h) => h.packId);
    expect(fighting.slice(0, 3)).toContain("anime-fighters");
    expect(fighting.slice(0, 4)).toContain("superheroes");

    const speed = index.search("speed").map((h) => h.packId);
    expect(speed.slice(0, 4)).toContain("build-gta-vii");
  });

  it("fuses lexical and semantic rankings using exact RRF formula", () => {
    const lex = index.search("Fast Food").slice(0, 2);
    const sem = [
      { packId: "movies", score: 0.85, rank: 1 },
      { packId: "fast-food", score: 0.72, rank: 2 },
    ];
    const fused = fuseHybridResults(PACK_MANIFESTS, lex, sem);

    const fastFoodHit = fused.find((r) => r.packId === "fast-food");
    const moviesHit = fused.find((r) => r.packId === "movies");

    expect(fastFoodHit).toBeDefined();
    expect(moviesHit).toBeDefined();

    const expectedFastFood = 0.62 / (40 + 1) + 0.38 / (40 + 2);
    expect(fastFoodHit?.score).toBeCloseTo(expectedFastFood, 8);

    const lexMovies = lex.find((h) => h.packId === "movies");
    if (lexMovies === undefined) {
      expect(moviesHit?.matchReason).toBe("SEMANTIC");
      expect(moviesHit?.score).toBeCloseTo(0.38 / (40 + 1), 8);
    }
  });
});
