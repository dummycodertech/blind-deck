import { z } from "zod";

// >>> PRIMITIVES AND CONSTANTS
const IDENTIFIER_PATTERN = /^[a-z0-9_-]{1,64}$/;
const WIKIMEDIA_HOST = "upload.wikimedia.org";

export const IdentifierSchema = z
  .string()
  .regex(
    IDENTIFIER_PATTERN,
    "Must be 1-64 chars of lowercase letters, digits, '-' or '_'",
  );

export const LevelSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);

export const PackBasisSchema = z.enum(["taste", "objective"]);
export const PackSourceSchema = z.enum([
  "curated",
  "ai_cached",
  "private_custom",
]);

export const EntityModeKeySchema = z.enum([
  "auction",
  "keep_cut",
  "attack_defend",
  "blind_top",
  "blind_tier",
]);

export const BlueprintModeKeySchema = z.enum(["briefcase", "budget"]);

export const WikimediaImageUrlSchema = z.string().refine(
  (value) => {
    try {
      const parsed = new URL(value);
      return (
        parsed.protocol === "https:" &&
        parsed.hostname === WIKIMEDIA_HOST &&
        parsed.username === "" &&
        parsed.password === ""
      );
    } catch {
      return false;
    }
  },
  {
    message: "Image URL must use https://upload.wikimedia.org exactly",
  },
);

// >>> SHARED PACK BASE
const packBaseShape = {
  schema: z.literal(1),
  id: IdentifierSchema,
  slug: IdentifierSchema,
  version: z.number().int().min(1),
  title: z.string().min(1).max(60),
  description: z.string().min(1).max(140),
  basis: PackBasisSchema,
  source: PackSourceSchema,
};

// >>> ENTITY POOL SCHEMA
export const EntityItemSchema = z.object({
  id: IdentifierSchema,
  name: z.string().min(1).max(40),
  subtitle: z.string().min(1).max(96).optional(),
  image: WikimediaImageUrlSchema.optional(),
  wikiTitle: z.string().min(1).max(120).optional(),
  tier: LevelSchema,
  sabotage: z.boolean().optional(),
  catch: z.string().min(1).max(160).optional(),
  revealNote: z.string().min(1).max(160).optional(),
  tags: z.array(z.string().min(1).max(32)),
});

export const EntityPoolPackSchema = z
  .object({
    ...packBaseShape,
    modeType: z.literal("entity_pool"),
    compatibleModes: z.array(EntityModeKeySchema).min(1),
    items: z.array(EntityItemSchema),
  })
  .superRefine((pack, ctx) => {
    const isPrivate = pack.source === "private_custom";
    const minItems = isPrivate ? 10 : 30;
    const maxItems = isPrivate ? 100 : 50;

    if (pack.items.length < minItems || pack.items.length > maxItems) {
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: `${pack.source} entity_pool packs require ${minItems}-${maxItems} items (got ${pack.items.length})`,
      });
    }

    const seenIds = new Set<string>();
    pack.items.forEach((item, index) => {
      if (seenIds.has(item.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "id"],
          message: `Duplicate item id "${item.id}"`,
        });
      }
      seenIds.add(item.id);
    });
  });

// >>> SLOT BLUEPRINT SCHEMA
export const SlotOptionSchema = z.object({
  id: IdentifierSchema,
  name: z.string().min(1).max(40),
  subtitle: z.string().min(1).max(96).optional(),
  image: WikimediaImageUrlSchema.optional(),
  wikiTitle: z.string().min(1).max(120).optional(),
  cost: LevelSchema,
  powerScore: LevelSchema.optional(),
  sabotage: z.boolean().optional(),
  catch: z.string().min(1).max(160).optional(),
  revealNote: z.string().min(1).max(160).optional(),
});

export const BlueprintSlotSchema = z
  .object({
    id: IdentifierSchema,
    label: z.string().min(1).max(40),
    options: z.array(SlotOptionSchema).min(6).max(10),
  })
  .superRefine((slot, ctx) => {
    const seenOptionIds = new Set<string>();
    const costsPresent = new Set<number>();

    slot.options.forEach((option, index) => {
      if (seenOptionIds.has(option.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["options", index, "id"],
          message: `Duplicate option id "${option.id}" in slot "${slot.id}"`,
        });
      }
      seenOptionIds.add(option.id);
      costsPresent.add(option.cost);
    });

    for (const cost of [1, 2, 3, 4, 5]) {
      if (!costsPresent.has(cost)) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: `Slot "${slot.id}" is missing an option with cost ${cost}`,
        });
      }
    }
  });

export const SlotBlueprintPackSchema = z
  .object({
    ...packBaseShape,
    modeType: z.literal("slot_blueprint"),
    compatibleModes: z.array(BlueprintModeKeySchema).min(1),
    defaultBudget: z.number().int().min(1).default(15),
    slots: z.array(BlueprintSlotSchema).min(4).max(5),
  })
  .superRefine((pack, ctx) => {
    const seenSlotIds = new Set<string>();

    pack.slots.forEach((slot, slotIndex) => {
      if (seenSlotIds.has(slot.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["slots", slotIndex, "id"],
          message: `Duplicate slot id "${slot.id}"`,
        });
      }
      seenSlotIds.add(slot.id);

      if (pack.basis === "taste") {
        slot.options.forEach((option, optionIndex) => {
          if (option.powerScore !== undefined) {
            ctx.addIssue({
              code: "custom",
              path: ["slots", slotIndex, "options", optionIndex, "powerScore"],
              message: "powerScore is allowed only when basis is 'objective'",
            });
          }
        });
      }
    });
  });

// >>> UNION AND INDEX SCHEMAS
export const PackSchema = z.discriminatedUnion("modeType", [
  EntityPoolPackSchema,
  SlotBlueprintPackSchema,
]);

const indexEntryBaseShape = {
  id: IdentifierSchema,
  slug: IdentifierSchema,
  version: z.number().int().min(1),
  title: z.string().min(1).max(60),
  description: z.string().min(1).max(140),
  basis: PackBasisSchema,
  itemCount: z.number().int().min(1),
};

export const PackIndexEntrySchema = z.discriminatedUnion("modeType", [
  z.object({
    ...indexEntryBaseShape,
    modeType: z.literal("entity_pool"),
    compatibleModes: z.array(EntityModeKeySchema).min(1),
  }),
  z.object({
    ...indexEntryBaseShape,
    modeType: z.literal("slot_blueprint"),
    compatibleModes: z.array(BlueprintModeKeySchema).min(1),
  }),
]);

export const PackIndexSchema = z
  .object({
    schema: z.literal(1),
    packs: z.array(PackIndexEntrySchema),
  })
  .superRefine((index, ctx) => {
    const seenIds = new Set<string>();
    const seenSlugs = new Set<string>();

    index.packs.forEach((entry, i) => {
      if (seenIds.has(entry.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["packs", i, "id"],
          message: `Duplicate pack id "${entry.id}" in index`,
        });
      }
      seenIds.add(entry.id);

      if (seenSlugs.has(entry.slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["packs", i, "slug"],
          message: `Duplicate pack slug "${entry.slug}" in index`,
        });
      }
      seenSlugs.add(entry.slug);
    });
  });

// >>> INFERRED TYPES
export type Level = z.infer<typeof LevelSchema>;
export type PackBasis = z.infer<typeof PackBasisSchema>;
export type PackSource = z.infer<typeof PackSourceSchema>;
export type EntityModeKey = z.infer<typeof EntityModeKeySchema>;
export type BlueprintModeKey = z.infer<typeof BlueprintModeKeySchema>;
export type EntityItem = z.infer<typeof EntityItemSchema>;
export type EntityPoolPack = z.infer<typeof EntityPoolPackSchema>;
export type SlotOption = z.infer<typeof SlotOptionSchema>;
export type BlueprintSlot = z.infer<typeof BlueprintSlotSchema>;
export type SlotBlueprintPack = z.infer<typeof SlotBlueprintPackSchema>;
export type Pack = z.infer<typeof PackSchema>;
export type PackIndexEntry = z.infer<typeof PackIndexEntrySchema>;
export type PackIndex = z.infer<typeof PackIndexSchema>;
