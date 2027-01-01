import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EntityPoolPack, PackIndex } from "../../schemas/pack.ts";
import { clearPackCache, loadEntityPack, loadPackIndex } from "../packs.ts";

// >>> FIXTURES
function makePack(): EntityPoolPack {
  return {
    schema: 1,
    id: "fast-food",
    slug: "fast-food",
    version: 1,
    title: "Fast Food",
    description: "Test fast food pack.",
    basis: "taste",
    source: "curated",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut"],
    items: Array.from({ length: 30 }, (_, idx) => ({
      id: `food-${idx + 1}`,
      name: `Food ${idx + 1}`,
      tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
      sabotage: idx >= 26,
      tags: [],
    })),
  };
}

function makeIndex(): PackIndex {
  return {
    schema: 1,
    packs: [
      {
        id: "fast-food",
        slug: "fast-food",
        version: 1,
        title: "Fast Food",
        description: "Test fast food pack.",
        basis: "taste",
        modeType: "entity_pool",
        compatibleModes: ["keep_cut"],
        itemCount: 30,
      },
    ],
  };
}

function mockFetchOk(payload: unknown) {
  return vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => payload,
  })) as unknown as typeof fetch;
}

beforeEach(() => {
  clearPackCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearPackCache();
});

// >>> LOADER TESTS
describe("packs loader", () => {
  it("loads and caches index.json", async () => {
    const fetchMock = mockFetchOk(makeIndex());
    vi.stubGlobal("fetch", fetchMock);

    const first = await loadPackIndex();
    const second = await loadPackIndex();

    expect(first.packs).toHaveLength(1);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("loads and caches entity packs by slug", async () => {
    const fetchMock = mockFetchOk(makePack());
    vi.stubGlobal("fetch", fetchMock);

    const first = await loadEntityPack("fast-food");
    const second = await loadEntityPack("fast-food");

    expect(first.slug).toBe("fast-food");
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid slug, HTTP errors, bad payloads, and slug mismatch", async () => {
    const fetchMock = mockFetchOk(makePack());
    vi.stubGlobal("fetch", fetchMock);

    await expect(loadEntityPack("../secret")).rejects.toThrow("Invalid pack slug");
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 404,
        json: async () => ({}),
      })) as unknown as typeof fetch,
    );
    await expect(loadEntityPack("missing-pack")).rejects.toThrow("HTTP 404");

    vi.stubGlobal("fetch", mockFetchOk({ schema: 99, packs: [] }));
    await expect(loadPackIndex()).rejects.toThrow("Invalid pack index");

    vi.stubGlobal("fetch", mockFetchOk({ ...makePack(), items: [] }));
    await expect(loadEntityPack("fast-food")).rejects.toThrow('Invalid pack "fast-food"');

    vi.stubGlobal("fetch", mockFetchOk({ ...makePack(), slug: "other-pack" }));
    await expect(loadEntityPack("fast-food")).rejects.toThrow("Pack slug mismatch");
  });
});
