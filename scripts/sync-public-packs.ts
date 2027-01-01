import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { PACK_MANIFESTS } from "../src/data/packs/registry.ts";
import {
  EntityPoolPackSchema,
  PackIndexSchema,
  SlotBlueprintPackSchema,
  type EntityItem,
  type EntityPoolPack,
  type PackIndex,
  type PackIndexEntry,
} from "../src/schemas/pack.ts";

// >>> CONSTANTS
const PACKS_DIR = resolve(process.cwd(), "public/packs");
const ENTITY_COMPATIBLE_MODES = [
  "keep_cut",
  "auction",
  "attack_defend",
  "blind_top",
  "blind_tier",
] as const;

// >>> SYNC PIPELINE
async function main(): Promise<void> {
  const indexEntries: PackIndexEntry[] = [];
  let entityCount = 0;
  let blueprintCount = 0;

  for (const manifest of PACK_MANIFESTS) {
    if (manifest.modeType !== "entity_pool") {
      continue;
    }

    const cards = await manifest.loadCards();
    const items: EntityItem[] = cards.map((card) => {
      const tier = card.qualityTier ?? 3;
      const item: EntityItem = {
        id: card.id,
        name: card.name,
        subtitle: card.subtitle,
        tier,
        tags: card.tags.slice(),
      };
      if (tier === 1) {
        item.sabotage = true;
      }
      return item;
    });

    const pack: EntityPoolPack = {
      schema: 1,
      id: manifest.id,
      slug: manifest.id,
      version: manifest.version ?? 1,
      title: manifest.name,
      description: manifest.shortHook,
      basis: "taste",
      source: "curated",
      modeType: "entity_pool",
      compatibleModes: [...ENTITY_COMPATIBLE_MODES],
      items,
    };

    const parsed = EntityPoolPackSchema.safeParse(pack);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(
        `Pack "${manifest.id}" failed schema validation at ${issue?.path.join(".") ?? "?"}: ${issue?.message ?? "unknown error"}`,
      );
    }

    const outPath = resolve(PACKS_DIR, `${manifest.id}.json`);
    writeFileSync(outPath, `${JSON.stringify(parsed.data, null, 2)}\n`, "utf8");

    indexEntries.push({
      id: parsed.data.id,
      slug: parsed.data.slug,
      version: parsed.data.version,
      title: parsed.data.title,
      description: parsed.data.description,
      basis: parsed.data.basis,
      modeType: parsed.data.modeType,
      compatibleModes: parsed.data.compatibleModes,
      itemCount: parsed.data.items.length,
    });
    entityCount += 1;
  }

  for (const manifest of PACK_MANIFESTS) {
    if (manifest.modeType !== "slot_blueprint") {
      continue;
    }
    const bpPath = resolve(PACKS_DIR, `${manifest.id}.json`);
    if (!existsSync(bpPath)) {
      throw new Error(`Missing blueprint pack JSON: ${bpPath}`);
    }
    const raw = JSON.parse(readFileSync(bpPath, "utf8")) as unknown;
    const parsed = SlotBlueprintPackSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(
        `Blueprint pack "${manifest.id}" failed validation: ${issue?.message ?? "unknown error"}`,
      );
    }
    indexEntries.push({
      id: parsed.data.id,
      slug: parsed.data.slug,
      version: parsed.data.version,
      title: parsed.data.title,
      description: parsed.data.description,
      basis: parsed.data.basis,
      modeType: parsed.data.modeType,
      compatibleModes: parsed.data.compatibleModes,
      itemCount: parsed.data.slots.length,
    });
    blueprintCount += 1;
  }

  const indexData: PackIndex = {
    schema: 1,
    packs: indexEntries,
  };
  const parsedIndex = PackIndexSchema.safeParse(indexData);
  if (!parsedIndex.success) {
    const issue = parsedIndex.error.issues[0];
    throw new Error(`Pack index failed validation: ${issue?.message ?? "unknown error"}`);
  }

  writeFileSync(
    resolve(PACKS_DIR, "index.json"),
    `${JSON.stringify(parsedIndex.data, null, 2)}\n`,
    "utf8",
  );

  console.log(
    `Synced ${entityCount} entity_pool packs and ${blueprintCount} slot_blueprint packs into ${PACKS_DIR}.`,
  );
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
