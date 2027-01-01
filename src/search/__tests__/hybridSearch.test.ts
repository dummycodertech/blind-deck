import { describe, expect, it } from "vitest";
import { PACK_MANIFESTS } from "../../data/packs/registry.ts";
import { expandConceptTerms } from "../conceptMap.ts";
import { fuseHybridResults } from "../hybridSearch.ts";
import { createLexicalIndex } from "../lexicalSearch.ts";

// >>> HYBRID PACK SEARCH TESTS
describe("lexical, concept, and hybrid RRF pack search", () => {
  const index = createLexicalIndex(PACK_MANIFESTS);

  it("ranks direct pack title matches first as EXACT", () => {
    const hits = index.search("IPL Legends");
    expect(hits[0]?.packId).toBe("ipl-legends");
    expect(hits[0]?.matchKind).toBe("exact");

    const foodHits = index.search("Fast Food");
    expect(foodHits[0]?.packId).toBe("fast-food");
    expect(foodHits[0]?.matchKind).toBe("exact");
  });

  it("handles fuzzy typos cleanly", () => {
    expect(index.search("criket").map((h) => h.packId)).toContain("ipl-legends");
    expect(index.search("milksake").map((h) => h.packId)).toContain("dream-milkshake");
    expect(index.search("bollywod").map((h) => h.packId)).toContain("movies");
    expect(index.search("superheros").map((h) => h.packId)).toContain("superheroes");
  });

  it("discovers packs by card name or alias and returns matchedCards", () => {
    const kohli = index.search("Virat Kohli");
    expect(kohli[0]?.packId).toBe("ipl-legends");
    expect(kohli[0]?.matchKind).toBe("card");
    expect(kohli[0]?.matchedCards).toContain("Virat Kohli");

    const goku = index.search("Goku");
    expect(goku[0]?.packId).toBe("anime-fighters");
    expect(goku[0]?.matchedCards).toContain("Goku");

    const spidey = index.search("Spider-Man");
    expect(spidey[0]?.packId).toBe("superheroes");
    expect(spidey[0]?.matchedCards).toContain("Spider-Man");

    const alias = index.search("Thala");
    expect(alias[0]?.packId).toBe("ipl-legends");
    expect(alias[0]?.matchedCards).toContain("Thala");

    expect(index.search("Suryakumar Yadav")[0]?.packId).toBe("ipl-legends");
    expect(index.search("Sung Jin-Woo")[0]?.packId).toBe("anime-fighters");
    expect(index.search("Big Mac")[0]?.packId).toBe("fast-food");
    expect(index.search("Kite Man")[0]?.packId).toBe("superheroes");
    expect(index.search("Harry Maguire")[0]?.packId).toBe("football-legends");
    expect(index.search("Morbius")[0]?.packId).toBe("movies");
    expect(index.search("Wasabi Paste")[0]?.packId).toBe("dream-milkshake");
    expect(index.search("Quokka")[0]?.packId).toBe("animals");
    expect(index.search("Kimi Antonelli")[0]?.packId).toBe("f1-drivers");
    expect(index.search("Hera Pheri")[0]?.packId).toBe("bollywood-classics");
    expect(index.search("Charizard")[0]?.packId).toBe("iconic-pokemon");
    expect(index.search("Mirzapur")[0]?.packId).toBe("binge-tv-shows");
    expect(index.search("Undertaker")[0]?.packId).toBe("wwe-superstars");
    expect(index.search("desi movies").map((h) => h.packId)).toContain("bollywood-classics");
    expect(index.search("racing speed").map((h) => h.packId)).toContain("f1-drivers");
    expect(index.search("Pani Puri")[0]?.packId).toBe("indian-street-food");
    expect(index.search("Bugatti Tourbillon")[0]?.packId).toBe("dream-cars");
    expect(index.search("Arijit Singh")[0]?.packId).toBe("global-music-icons");
    expect(index.search("Sun Wukong")[0]?.packId).toBe("mythology-legends");
    expect(index.search("Katana")[0]?.packId).toBe("zombie-apocalypse-kit");
    expect(index.search("Kunafa")[0]?.packId).toBe("world-desserts");
    expect(index.search("spicy desi snacks").map((h) => h.packId)).toContain("indian-street-food");
    expect(index.search("survive end of the world").map((h) => h.packId)).toContain("zombie-apocalypse-kit");
    expect(index.search("fast luxury cars").map((h) => h.packId)).toContain("dream-cars");
    expect(index.search("ancient greek monsters").map((h) => h.packId)).toContain("mythology-legends");
  });

  it("expands casual vibe queries into instant concept hits", () => {
    expect(expandConceptTerms("desi classics")).toContain("cricket");
    expect(expandConceptTerms("late night food")).toContain("snacks");

    const desiIds = index.search("desi").map((h) => h.packId);
    expect(desiIds).toContain("ipl-legends");
    expect(desiIds).toContain("fast-food");

    const lateNightIds = index.search("late night food").map((h) => h.packId);
    expect(lateNightIds).toContain("fast-food");
    expect(lateNightIds).toContain("dream-milkshake");

    const fightIds = index.search("fighting").map((h) => h.packId);
    expect(fightIds).toContain("anime-fighters");
    expect(fightIds).toContain("superheroes");

    const speedIds = index.search("speed").map((h) => h.packId);
    expect(speedIds).toContain("build-gta-vii");
  });

  it("fuses lexical and semantic rankings with exact RRF weights and badges", () => {
    const lexicalHits = index.search("Virat Kohli");
    const fused = fuseHybridResults(PACK_MANIFESTS, lexicalHits, [
      { packId: "ipl-legends", score: 0.92, rank: 1 },
      { packId: "movies", score: 0.55, rank: 2 },
    ]);

    const ipl = fused.find((f) => f.packId === "ipl-legends");
    const movies = fused.find((f) => f.packId === "movies");

    expect(ipl).toBeDefined();
    expect(ipl?.matchReason).toBe("CARD MATCH");
    expect(ipl?.score).toBeCloseTo(0.62 / (40 + 1) + 0.38 / (40 + 1), 8);

    expect(movies).toBeDefined();
    expect(movies?.matchReason).toBe("SEMANTIC");
    expect(movies?.score).toBeCloseTo(0.38 / (40 + 2), 8);
    expect(fused[0]?.packId).toBe("ipl-legends");
  });
});

