import fs from "node:fs";
import path from "node:path";
import { PACK_MANIFESTS } from "../src/data/packs/registry.ts";
import type { PackCard } from "../src/types/pack.ts";

// >>> TYPES
interface ExportedPack {
  id: string;
  name: string;
  category: string;
  shortHook: string;
  accentColor: string;
  imageFit: string;
  vibeTags: string[];
  semanticSummary: string;
  sampleCardNames: string[];
  cards: PackCard[];
}

// >>> EXPORT PIPELINE
const OUT_PATH = path.resolve("scripts/.catalog-export.json");

const entityManifests = PACK_MANIFESTS.filter(
  (manifest) => manifest.modeType === "entity_pool",
);

if (entityManifests.length !== 28) {
  throw new Error(
    `Expected 28 entity_pool packs in registry, found ${entityManifests.length}.`,
  );
}

const exported: ExportedPack[] = [];
let totalCards = 0;

for (const manifest of entityManifests) {
  const cards = await manifest.loadCards();
  if (cards.length !== 50) {
    throw new Error(
      `Pack "${manifest.id}" expected 50 cards, got ${cards.length}.`,
    );
  }

  const seenIds = new Set<string>();
  for (const card of cards) {
    if (seenIds.has(card.id)) {
      throw new Error(`Duplicate card id "${card.id}" in pack "${manifest.id}".`);
    }
    seenIds.add(card.id);
    if (card.imageQuery === undefined || card.imageQuery.trim().length === 0) {
      throw new Error(
        `Missing imageQuery for "${card.id}" in pack "${manifest.id}".`,
      );
    }
  }

  totalCards += cards.length;
  exported.push({
    id: manifest.id,
    name: manifest.name,
    category: manifest.category,
    shortHook: manifest.shortHook,
    accentColor: manifest.accentColor,
    imageFit: manifest.imageFit,
    vibeTags: manifest.vibeTags.slice(),
    semanticSummary: manifest.semanticSummary,
    sampleCardNames: manifest.sampleCardNames.slice(),
    cards,
  });
}

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(exported, null, 2), "utf8");

console.log(`Exported ${exported.length} packs (${totalCards} cards) -> ${OUT_PATH}`);
for (const pack of exported) {
  console.log(
    `  ${pack.id.padEnd(24)} ${String(pack.cards.length).padStart(2)} cards  fit=${pack.imageFit.padEnd(8)}  cat=${pack.category}`,
  );
}
