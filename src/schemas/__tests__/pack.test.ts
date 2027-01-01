import { describe, expect, it } from "vitest";
import {
  EntityPoolPackSchema,
  PackIndexSchema,
  PackSchema,
  SlotBlueprintPackSchema,
  WikimediaImageUrlSchema,
  type EntityItem,
  type EntityPoolPack,
  type SlotBlueprintPack,
} from "../pack.ts";

// >>> FIXTURE BUILDERS
function makeEntityItems(count: number): EntityItem[] {
  const items: EntityItem[] = [];
  for (let i = 0; i < count; i += 1) {
    const tier = ((i % 5) + 1) as 1 | 2 | 3 | 4 | 5;
    items.push({
      id: `item_${i + 1}`,
      name: `Item ${i + 1}`,
      tier,
      tags: i % 2 === 0 ? ["tag-a"] : [],
    });
  }
  return items;
}

function makeEntityPack(overrides: Partial<EntityPoolPack> = {}): EntityPoolPack {
  return {
    schema: 1,
    id: "sample-pack",
    slug: "sample-pack",
    version: 1,
    title: "Sample Pack",
    description: "A test pack for schema validation.",
    basis: "taste",
    source: "curated",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut"],
    items: makeEntityItems(30),
    ...overrides,
  };
}

function makeBlueprintSlot(id: string) {
  return {
    id,
    label: `Slot ${id}`,
    options: [
      { id: `${id}-1`, name: "Cost 1", cost: 1 as const },
      { id: `${id}-2`, name: "Cost 2", cost: 2 as const },
      { id: `${id}-3`, name: "Cost 3", cost: 3 as const },
      { id: `${id}-4`, name: "Cost 4", cost: 4 as const },
      { id: `${id}-5`, name: "Cost 5", cost: 5 as const },
      { id: `${id}-6`, name: "Extra", cost: 3 as const, sabotage: true },
    ],
  };
}

function makeBlueprintPack(
  overrides: Partial<SlotBlueprintPack> = {},
): SlotBlueprintPack {
  return {
    schema: 1,
    id: "sample-blueprint",
    slug: "sample-blueprint",
    version: 1,
    title: "Sample Blueprint",
    description: "A test blueprint pack.",
    basis: "taste",
    source: "curated",
    modeType: "slot_blueprint",
    compatibleModes: ["briefcase", "budget"],
    defaultBudget: 15,
    slots: [
      makeBlueprintSlot("slot-a"),
      makeBlueprintSlot("slot-b"),
      makeBlueprintSlot("slot-c"),
      makeBlueprintSlot("slot-d"),
    ],
    ...overrides,
  };
}

// >>> WIKIMEDIA URL TESTS
describe("WikimediaImageUrlSchema", () => {
  it("accepts exact https upload.wikimedia.org URLs", () => {
    const valid = "https://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg";
    expect(WikimediaImageUrlSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects http, prefix spoofing, credentials, and other hosts", () => {
    const invalidUrls = [
      "http://upload.wikimedia.org/wikipedia/commons/a/a9/Example.jpg",
      "https://upload.wikimedia.org.evil.com/image.png",
      "https://evil.com/upload.wikimedia.org/image.png",
      "https://sub.upload.wikimedia.org/image.png",
      "https://user:pass@upload.wikimedia.org/image.png",
      "javascript:alert(1)",
      "not-a-url",
    ];
    for (const url of invalidUrls) {
      expect(WikimediaImageUrlSchema.safeParse(url).success, url).toBe(false);
    }
  });
});

// >>> ENTITY POOL PACK TESTS
describe("EntityPoolPackSchema", () => {
  it("accepts valid curated and private_custom entity packs", () => {
    expect(EntityPoolPackSchema.safeParse(makeEntityPack()).success).toBe(true);
    expect(
      EntityPoolPackSchema.safeParse(
        makeEntityPack({
          source: "private_custom",
          items: makeEntityItems(10),
        }),
      ).success,
    ).toBe(true);
    expect(
      PackSchema.safeParse(
        makeEntityPack({
          source: "private_custom",
          items: makeEntityItems(100),
        }),
      ).success,
    ).toBe(true);
  });

  it("accepts valid optional image and wikiTitle fields", () => {
    const items = makeEntityItems(30);
    items[0] = {
      ...items[0]!, // length is 30
      subtitle: "All-rounder, 2008-2024",
      image: "https://upload.wikimedia.org/wikipedia/commons/1/11/Test.jpg",
      wikiTitle: "Test_Article",
      sabotage: false,
      tags: [],
    };
    expect(EntityPoolPackSchema.safeParse(makeEntityPack({ items })).success).toBe(true);
  });

  it("enforces item count bounds by source", () => {
    expect(
      EntityPoolPackSchema.safeParse(
        makeEntityPack({ source: "curated", items: makeEntityItems(29) }),
      ).success,
    ).toBe(false);
    expect(
      EntityPoolPackSchema.safeParse(
        makeEntityPack({ source: "ai_cached", items: makeEntityItems(51) }),
      ).success,
    ).toBe(false);
    expect(
      EntityPoolPackSchema.safeParse(
        makeEntityPack({ source: "private_custom", items: makeEntityItems(9) }),
      ).success,
    ).toBe(false);
    expect(
      EntityPoolPackSchema.safeParse(
        makeEntityPack({ source: "private_custom", items: makeEntityItems(101) }),
      ).success,
    ).toBe(false);
  });

  it("rejects duplicate item ids", () => {
    const items = makeEntityItems(30);
    items[1] = { ...items[1]!, id: "item_1" }; // length is 30
    const result = EntityPoolPackSchema.safeParse(makeEntityPack({ items }));
    expect(result.success).toBe(false);
  });

  it("rejects invalid ids, versions, tiers, missing tags, and overlong strings", () => {
    expect(
      EntityPoolPackSchema.safeParse(makeEntityPack({ id: "Bad ID" })).success,
    ).toBe(false);
    expect(
      EntityPoolPackSchema.safeParse(makeEntityPack({ slug: "a".repeat(65) })).success,
    ).toBe(false);
    expect(
      EntityPoolPackSchema.safeParse(makeEntityPack({ version: 0 })).success,
    ).toBe(false);
    expect(
      EntityPoolPackSchema.safeParse(makeEntityPack({ title: "t".repeat(61) })).success,
    ).toBe(false);
    expect(
      EntityPoolPackSchema.safeParse(makeEntityPack({ description: "d".repeat(141) }))
        .success,
    ).toBe(false);

    const badName = makeEntityItems(30);
    badName[0] = { ...badName[0]!, name: "n".repeat(41) }; // length is 30
    expect(EntityPoolPackSchema.safeParse(makeEntityPack({ items: badName })).success).toBe(
      false,
    );

    const badSubtitle = makeEntityItems(30);
    badSubtitle[0] = { ...badSubtitle[0]!, subtitle: "s".repeat(61) }; // length is 30
    expect(
      EntityPoolPackSchema.safeParse(makeEntityPack({ items: badSubtitle })).success,
    ).toBe(false);

    const missingTags: Record<string, unknown> = { ...makeEntityItems(30)[0] };
    delete missingTags["tags"];
    const itemsWithMissingTags = [...makeEntityItems(29), missingTags];
    expect(
      EntityPoolPackSchema.safeParse({
        ...makeEntityPack(),
        items: itemsWithMissingTags,
      }).success,
    ).toBe(false);
  });
});

// >>> SLOT BLUEPRINT PACK TESTS
describe("SlotBlueprintPackSchema", () => {
  it("accepts valid taste and objective blueprint packs", () => {
    expect(SlotBlueprintPackSchema.safeParse(makeBlueprintPack()).success).toBe(true);

    const objective = makeBlueprintPack({ basis: "objective" });
    objective.slots[0]!.options[0] = { // 4 slots, 6 options
      ...objective.slots[0]!.options[0]!, // 4 slots, 6 options
      powerScore: 3,
    };
    expect(SlotBlueprintPackSchema.safeParse(objective).success).toBe(true);
  });

  it("defaults defaultBudget to 15 when omitted and rejects non-positive values", () => {
    const raw: Record<string, unknown> = { ...makeBlueprintPack() };
    delete raw["defaultBudget"];
    const parsed = SlotBlueprintPackSchema.safeParse(raw);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.defaultBudget).toBe(15);
    }

    expect(
      SlotBlueprintPackSchema.safeParse(makeBlueprintPack({ defaultBudget: 0 })).success,
    ).toBe(false);
    expect(
      SlotBlueprintPackSchema.safeParse(makeBlueprintPack({ defaultBudget: 12.5 })).success,
    ).toBe(false);
  });

  it("rejects powerScore on taste packs", () => {
    const tasteWithPower = makeBlueprintPack({ basis: "taste" });
    tasteWithPower.slots[0]!.options[0] = { // 4 slots, 6 options
      ...tasteWithPower.slots[0]!.options[0]!, // 4 slots, 6 options
      powerScore: 4,
    };
    const result = SlotBlueprintPackSchema.safeParse(tasteWithPower);
    expect(result.success).toBe(false);
  });

  it("rejects duplicate slot ids, duplicate option ids, and missing costs 1-5", () => {
    const dupSlot = makeBlueprintPack();
    dupSlot.slots[1] = makeBlueprintSlot("slot-a");
    expect(SlotBlueprintPackSchema.safeParse(dupSlot).success).toBe(false);

    const dupOpt = makeBlueprintPack();
    dupOpt.slots[0]!.options[5] = { // 4 slots, 6 options
      ...dupOpt.slots[0]!.options[5]!, // 4 slots, 6 options
      id: "slot-a-1",
    };
    expect(SlotBlueprintPackSchema.safeParse(dupOpt).success).toBe(false);

    const missingCost = makeBlueprintPack();
    missingCost.slots[0]!.options[2] = { // 4 slots, 6 options
      ...missingCost.slots[0]!.options[2]!, // 4 slots, 6 options
      cost: 2,
    };
    missingCost.slots[0]!.options[5] = { // 4 slots, 6 options (index 5 also starts at cost 3)
      ...missingCost.slots[0]!.options[5]!, // 4 slots, 6 options
      cost: 2,
    };
    expect(SlotBlueprintPackSchema.safeParse(missingCost).success).toBe(false);
  });

  it("enforces slot and option count bounds", () => {
    expect(
      SlotBlueprintPackSchema.safeParse(
        makeBlueprintPack({
          slots: [
            makeBlueprintSlot("a"),
            makeBlueprintSlot("b"),
            makeBlueprintSlot("c"),
          ],
        }),
      ).success,
    ).toBe(false);

    const tooFewOpts = makeBlueprintPack();
    tooFewOpts.slots[0]!.options = tooFewOpts.slots[0]!.options.slice(0, 5); // 4 slots
    expect(SlotBlueprintPackSchema.safeParse(tooFewOpts).success).toBe(false);
  });
});

// >>> PACK INDEX TESTS
describe("PackIndexSchema", () => {
  it("accepts valid mixed index and rejects duplicates or mismatched modes", () => {
    const valid = {
      schema: 1 as const,
      packs: [
        {
          id: "ipl-legends",
          slug: "ipl-legends",
          version: 1,
          title: "IPL Legends",
          description: "Test IPL pack.",
          basis: "taste" as const,
          modeType: "entity_pool" as const,
          compatibleModes: ["keep_cut" as const],
          itemCount: 36,
        },
        {
          id: "dream-life",
          slug: "dream-life",
          version: 1,
          title: "Dream Life",
          description: "Test blueprint.",
          basis: "taste" as const,
          modeType: "slot_blueprint" as const,
          compatibleModes: ["budget" as const],
          itemCount: 4,
        },
      ],
    };
    expect(PackIndexSchema.safeParse(valid).success).toBe(true);

    const dupSlug = {
      schema: 1 as const,
      packs: [
        valid.packs[0]!, // valid.packs has 2 entries
        { ...valid.packs[1]!, id: "other-id", slug: "ipl-legends" }, // valid.packs has 2 entries
      ],
    };
    expect(PackIndexSchema.safeParse(dupSlug).success).toBe(false);

    const wrongMode = {
      schema: 1 as const,
      packs: [
        { ...valid.packs[0]!, compatibleModes: ["budget"] }, // valid.packs has 2 entries
      ],
    };
    expect(PackIndexSchema.safeParse(wrongMode).success).toBe(false);
  });
});
