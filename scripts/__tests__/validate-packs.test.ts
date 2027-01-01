import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { EntityItem, EntityPoolPack, PackIndex } from "../../src/schemas/pack.ts";
import { validatePacksDirectory } from "../validate-packs.ts";

// >>> TEMP FIXTURE HELPERS
const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "party-game-packs-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function makeValidCuratedItems(): EntityItem[] {
  const items: EntityItem[] = [];
  for (let i = 1; i <= 6; i += 1) {
    items.push({ id: `t5-${i}`, name: `T5 ${i}`, tier: 5, tags: [] });
  }
  for (let i = 1; i <= 8; i += 1) {
    items.push({ id: `t4-${i}`, name: `T4 ${i}`, tier: 4, tags: [] });
  }
  for (let i = 1; i <= 8; i += 1) {
    items.push({ id: `t3-${i}`, name: `T3 ${i}`, tier: 3, tags: [] });
  }
  for (let i = 1; i <= 4; i += 1) {
    items.push({ id: `t2-${i}`, name: `T2 ${i}`, tier: 2, tags: [] });
  }
  for (let i = 1; i <= 4; i += 1) {
    items.push({
      id: `trap-${i}`,
      name: `Trap ${i}`,
      tier: 1,
      sabotage: true,
      tags: [],
    });
  }
  return items;
}

function makePack(overrides: Partial<EntityPoolPack> = {}): EntityPoolPack {
  return {
    schema: 1,
    id: "test-pack",
    slug: "test-pack",
    version: 1,
    title: "Test Pack",
    description: "Valid test pack.",
    basis: "taste",
    source: "curated",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut"],
    items: makeValidCuratedItems(),
    ...overrides,
  };
}

function makeIndex(pack: EntityPoolPack): PackIndex {
  return {
    schema: 1,
    packs: [
      {
        id: pack.id,
        slug: pack.slug,
        version: pack.version,
        title: pack.title,
        description: pack.description,
        basis: pack.basis,
        modeType: "entity_pool",
        compatibleModes: pack.compatibleModes,
        itemCount: pack.items.length,
      },
    ],
  };
}

function writeJson(dir: string, name: string, value: unknown): void {
  writeFileSync(join(dir, name), JSON.stringify(value, null, 2), "utf8");
}

// >>> VALIDATOR TESTS
describe("validatePacksDirectory", () => {
  it("accepts a valid curated pack matching index.json", () => {
    const dir = createTempDir();
    const pack = makePack();
    writeJson(dir, "test-pack.json", pack);
    writeJson(dir, "index.json", makeIndex(pack));

    const result = validatePacksDirectory(dir);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.packCount).toBe(1);
  });

  it("rejects tier shortfall when sabotage items mask the tier count", () => {
    const dir = createTempDir();
    const items = makeValidCuratedItems();
    // Turning one tier-5 item into sabotage drops non-sabotage tier-5 count to 5.
    items[0] = { ...items[0]!, sabotage: true }; // fixture has 30 items
    const pack = makePack({ items });
    writeJson(dir, "test-pack.json", pack);
    writeJson(dir, "index.json", makeIndex(pack));

    const result = validatePacksDirectory(dir);
    expect(result.ok).toBe(false);
    expect(result.errors.some((msg) => msg.includes("tier 5 count 5"))).toBe(true);
  });

  it("rejects bad item count, duplicate ids, and non-Wikimedia image URLs", () => {
    const dirBadCount = createTempDir();
    const shortPack = makePack({ items: makeValidCuratedItems().slice(0, 29) });
    writeJson(dirBadCount, "test-pack.json", shortPack);
    writeJson(dirBadCount, "index.json", makeIndex(shortPack));
    expect(validatePacksDirectory(dirBadCount).ok).toBe(false);

    const dirDup = createTempDir();
    const dupItems = makeValidCuratedItems();
    dupItems[1] = { ...dupItems[1]!, id: "t5-1" }; // fixture has 30 items
    const dupPack = makePack({ items: dupItems });
    writeJson(dirDup, "test-pack.json", dupPack);
    writeJson(dirDup, "index.json", makeIndex(dupPack));
    expect(validatePacksDirectory(dirDup).ok).toBe(false);

    const dirImg = createTempDir();
    const imgItems = makeValidCuratedItems();
    imgItems[0] = {
      ...imgItems[0]!, // fixture has 30 items
      image: "https://upload.wikimedia.org.evil.com/spoof.png",
    };
    const imgPack = makePack({ items: imgItems });
    writeJson(dirImg, "test-pack.json", imgPack);
    writeJson(dirImg, "index.json", makeIndex(imgPack));
    expect(validatePacksDirectory(dirImg).ok).toBe(false);
  });

  it("rejects powerScore on a taste blueprint pack", () => {
    const dir = createTempDir();
    const makeSlot = (id: string) => ({
      id,
      label: id,
      options: [
        { id: `${id}-1`, name: "A", cost: 1, powerScore: 2 },
        { id: `${id}-2`, name: "B", cost: 2 },
        { id: `${id}-3`, name: "C", cost: 3 },
        { id: `${id}-4`, name: "D", cost: 4 },
        { id: `${id}-5`, name: "E", cost: 5 },
        { id: `${id}-6`, name: "F", cost: 3 },
      ],
    });
    const bp = {
      schema: 1,
      id: "bp-taste",
      slug: "bp-taste",
      version: 1,
      title: "Taste BP",
      description: "Invalid taste blueprint.",
      basis: "taste",
      source: "curated",
      modeType: "slot_blueprint",
      compatibleModes: ["budget"],
      defaultBudget: 15,
      slots: [makeSlot("s1"), makeSlot("s2"), makeSlot("s3"), makeSlot("s4")],
    };
    const idx = {
      schema: 1,
      packs: [
        {
          id: "bp-taste",
          slug: "bp-taste",
          version: 1,
          title: "Taste BP",
          description: "Invalid taste blueprint.",
          basis: "taste",
          modeType: "slot_blueprint",
          compatibleModes: ["budget"],
          itemCount: 4,
        },
      ],
    };
    writeJson(dir, "bp-taste.json", bp);
    writeJson(dir, "index.json", idx);

    const result = validatePacksDirectory(dir);
    expect(result.ok).toBe(false);
    expect(result.errors.some((msg) => msg.includes("powerScore"))).toBe(true);
  });

  it("rejects index.json metadata mismatches, orphan files, and missing files", () => {
    const dirMismatch = createTempDir();
    const pack = makePack();
    const badIndex = makeIndex(pack);
    badIndex.packs[0] = { ...badIndex.packs[0]!, version: 2 }; // fixture has 1 entry
    writeJson(dirMismatch, "test-pack.json", pack);
    writeJson(dirMismatch, "index.json", badIndex);
    expect(validatePacksDirectory(dirMismatch).ok).toBe(false);

    const dirOrphan = createTempDir();
    const otherPack = makePack({ id: "orphan", slug: "orphan" });
    writeJson(dirOrphan, "test-pack.json", pack);
    writeJson(dirOrphan, "orphan.json", otherPack);
    writeJson(dirOrphan, "index.json", makeIndex(pack));
    expect(validatePacksDirectory(dirOrphan).ok).toBe(false);

    const dirMissing = createTempDir();
    writeJson(dirMissing, "index.json", makeIndex(pack));
    expect(validatePacksDirectory(dirMissing).ok).toBe(false);
  });

  it("rejects objective blueprint packs missing powerScore on any option", () => {
    const dir = createTempDir();
    const makeSlot = (id: string, omitPower: boolean) => ({
      id,
      label: id,
      options: [1, 2, 3, 4, 5, 3].map((cost, i) => ({
        id: `${id}-${i + 1}`,
        name: `Opt ${i + 1}`,
        cost,
        ...(omitPower && i === 0 ? {} : { powerScore: cost }),
      })),
    });
    const bp = {
      schema: 1,
      id: "bp-obj",
      slug: "bp-obj",
      version: 1,
      title: "Obj BP",
      description: "Missing power score.",
      basis: "objective",
      source: "curated",
      modeType: "slot_blueprint",
      compatibleModes: ["budget"],
      defaultBudget: 15,
      slots: [
        makeSlot("s1", true),
        makeSlot("s2", false),
        makeSlot("s3", false),
        makeSlot("s4", false),
      ],
    };
    const idx = {
      schema: 1,
      packs: [
        {
          id: "bp-obj",
          slug: "bp-obj",
          version: 1,
          title: "Obj BP",
          description: "Missing power score.",
          basis: "objective",
          modeType: "slot_blueprint",
          compatibleModes: ["budget"],
          itemCount: 4,
        },
      ],
    };
    writeJson(dir, "bp-obj.json", bp);
    writeJson(dir, "index.json", idx);

    const result = validatePacksDirectory(dir);
    expect(result.ok).toBe(false);
    expect(result.errors.some((msg) => msg.includes("missing powerScore"))).toBe(true);
  });
});
