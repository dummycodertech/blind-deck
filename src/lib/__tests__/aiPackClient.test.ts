import { afterEach, describe, expect, it, vi } from "vitest";
import { reportAiPack, requestAiPack } from "../aiPackClient.ts";

// >>> TESTS
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("aiPackClient", () => {
  it("validates generated pack payloads and returns Try a ready-made pack on 429", async () => {
    const validPack = {
      schema: 1,
      id: "ai-snacks",
      slug: "ai-snacks",
      version: 1,
      title: "AI Snacks",
      description: "Generated snack deck.",
      basis: "taste",
      source: "ai_cached",
      modeType: "entity_pool",
      compatibleModes: ["keep_cut"],
      items: Array.from({ length: 30 }, (_, i) => ({
        id: `s-${i}`,
        name: `Snack ${i}`,
        tier: (((i % 5) + 1) as 1 | 2 | 3 | 4 | 5),
        tags: [],
      })),
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ pack: validPack, cached: false, regenerated: false }),
      })) as unknown as typeof fetch,
    );
    const ok = await requestAiPack("https://api.example", {
      topic: "Snacks",
      modeType: "entity_pool",
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.pack.source).toBe("ai_cached");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 429,
        json: async () => ({ message: "Too many" }),
      })) as unknown as typeof fetch,
    );
    const capped = await requestAiPack("https://api.example", {
      topic: "Tea",
      modeType: "entity_pool",
    });
    expect(capped.ok).toBe(false);
    if (!capped.ok) {
      expect(capped.status).toBe(429);
      expect(capped.message).toBe("Try a ready-made pack");
    }

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, slug: "ai-snacks", count: 2 }),
      })) as unknown as typeof fetch,
    );
    expect(await reportAiPack("https://api.example", { slug: "ai-snacks", reason: "Bad item" })).toEqual({
      ok: true,
      count: 2,
    });
  });
});
