import fs from "node:fs";
import path from "node:path";
import { BUDGET_SCENARIO_MANIFESTS } from "../src/data/packs/budgetRegistry.ts";
import { CASES_SCENARIO_MANIFESTS } from "../src/data/packs/casesRegistry.ts";
import { PACK_MANIFESTS } from "../src/data/packs/registry.ts";
import type { ImageFitMode, PackKind } from "../src/types/pack.ts";

// >>> TYPES
export interface ExportedItem {
  id: string;
  name: string;
  subtitle: string;
  image?: string | undefined;
  imageQuery: string;
  imageFit: ImageFitMode;
  priorityRank: number;
}

export interface ExportedPack {
  id: string;
  compositeId: string;
  storageKey: string;
  packKind: PackKind;
  name: string;
  category: string;
  shortHook: string;
  missionOrPremise: string;
  accentColor: string;
  imageFit: ImageFitMode;
  vibeTags: string[];
  semanticSummary: string;
  sampleItemNames: string[];
  items: ExportedItem[];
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
if (BUDGET_SCENARIO_MANIFESTS.length !== 25) {
  throw new Error(
    `Expected 25 budget_scenario packs in registry, found ${BUDGET_SCENARIO_MANIFESTS.length}.`,
  );
}
if (CASES_SCENARIO_MANIFESTS.length !== 25) {
  throw new Error(
    `Expected 25 case_scenario packs in registry, found ${CASES_SCENARIO_MANIFESTS.length}.`,
  );
}

const exported: ExportedPack[] = [];
let entityItemsCount = 0;
let budgetItemsCount = 0;
let caseItemsCount = 0;

function assertUniqueAndQueried(packLabel: string, items: readonly ExportedItem[]): void {
  const seenIds = new Set<string>();
  for (const item of items) {
    if (seenIds.has(item.id)) {
      throw new Error(`Duplicate item id "${item.id}" in pack "${packLabel}".`);
    }
    seenIds.add(item.id);
    if (item.imageQuery.trim().length === 0) {
      throw new Error(`Missing imageQuery for "${item.id}" in pack "${packLabel}".`);
    }
  }
}

// 1. Classic 28 entity_pool packs
for (const manifest of entityManifests) {
  const cards = await manifest.loadCards();
  if (cards.length !== 50) {
    throw new Error(`Pack "${manifest.id}" expected 50 cards, got ${cards.length}.`);
  }

  const items: ExportedItem[] = cards.map((card) => ({
    id: card.id,
    name: card.name,
    subtitle: card.subtitle,
    image: card.image,
    imageQuery: card.imageQuery ?? card.name,
    imageFit: card.imageFit ?? manifest.imageFit,
    priorityRank: card.qualityTier === 5 ? 1 : card.qualityTier === 4 ? 2 : 3,
  }));

  assertUniqueAndQueried(manifest.id, items);
  entityItemsCount += items.length;

  exported.push({
    id: manifest.id,
    compositeId: manifest.id,
    storageKey: manifest.id,
    packKind: "entity_pool",
    name: manifest.name,
    category: manifest.category,
    shortHook: manifest.shortHook,
    missionOrPremise: manifest.shortHook,
    accentColor: manifest.accentColor,
    imageFit: manifest.imageFit,
    vibeTags: manifest.vibeTags.slice(),
    semanticSummary: manifest.semanticSummary,
    sampleItemNames: manifest.sampleCardNames.slice(),
    items,
  });
}

// 2. Budget Builder 25 scenario packs
for (const scenario of BUDGET_SCENARIO_MANIFESTS) {
  const levels = await scenario.loadLevels();
  if (levels.length !== 4) {
    throw new Error(`Budget pack "${scenario.id}" expected 4 levels, got ${levels.length}.`);
  }

  const items: ExportedItem[] = [];
  for (const lvl of levels) {
    if (lvl.options.length !== 5) {
      throw new Error(
        `Budget pack "${scenario.id}" level "${lvl.id}" expected 5 options, got ${lvl.options.length}.`,
      );
    }
    for (const opt of lvl.options) {
      items.push({
        id: opt.id,
        name: opt.name,
        subtitle: opt.subtitle,
        image: opt.image,
        imageQuery: opt.imageQuery ?? opt.name,
        imageFit: opt.imageFit ?? "center",
        priorityRank: opt.cost >= 4 ? 1 : opt.cost === 3 ? 2 : 3,
      });
    }
  }

  assertUniqueAndQueried(`budget:${scenario.id}`, items);
  budgetItemsCount += items.length;

  exported.push({
    id: scenario.id,
    compositeId: `budget:${scenario.id}`,
    storageKey: `budget-${scenario.id}`,
    packKind: "budget_scenario",
    name: scenario.name,
    category: scenario.category,
    shortHook: scenario.shortHook,
    missionOrPremise: scenario.mission,
    accentColor: scenario.accentColor,
    imageFit: "center",
    vibeTags: scenario.vibeTags.slice(),
    semanticSummary: scenario.semanticSummary,
    sampleItemNames: scenario.sampleItemNames.slice(),
    items,
  });
}

// 3. Pick A Case 25 scenario packs
for (const scenario of CASES_SCENARIO_MANIFESTS) {
  const rounds = await scenario.loadRounds();
  if (rounds.length !== 4) {
    throw new Error(`Case pack "${scenario.id}" expected 4 rounds, got ${rounds.length}.`);
  }

  const items: ExportedItem[] = [];
  for (const round of rounds) {
    if (round.cases.length !== 6) {
      throw new Error(
        `Case pack "${scenario.id}" round "${round.id}" expected 6 cases, got ${round.cases.length}.`,
      );
    }
    for (const c of round.cases) {
      items.push({
        id: c.id,
        name: c.name,
        subtitle: c.subtitle,
        image: c.image,
        imageQuery: c.imageQuery ?? c.name,
        imageFit: c.imageFit ?? "center",
        priorityRank: c.verdictTier === "legend" ? 1 : c.verdictTier === "good" ? 2 : 3,
      });
    }
  }

  assertUniqueAndQueried(`cases:${scenario.id}`, items);
  caseItemsCount += items.length;

  exported.push({
    id: scenario.id,
    compositeId: `cases:${scenario.id}`,
    storageKey: `cases-${scenario.id}`,
    packKind: "case_scenario",
    name: scenario.name,
    category: scenario.category,
    shortHook: scenario.shortHook,
    missionOrPremise: scenario.premise,
    accentColor: scenario.accentColor,
    imageFit: "center",
    vibeTags: scenario.vibeTags.slice(),
    semanticSummary: scenario.semanticSummary,
    sampleItemNames: scenario.sampleItemNames.slice(),
    items,
  });
}

const grandTotal = entityItemsCount + budgetItemsCount + caseItemsCount;
if (exported.length !== 78 || grandTotal !== 2500) {
  throw new Error(
    `Catalog assertion failed: expected 78 packs / 2500 items, got ${exported.length} packs / ${grandTotal} items.`,
  );
}

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(exported, null, 2), "utf8");

console.log(
  `Exported ${exported.length} packs (${grandTotal} items) -> ${OUT_PATH}`,
);
console.log(
  `  entity_pool:     ${entityManifests.length} packs (${entityItemsCount} items)`,
);
console.log(
  `  budget_scenario: ${BUDGET_SCENARIO_MANIFESTS.length} packs (${budgetItemsCount} items)`,
);
console.log(
  `  case_scenario:   ${CASES_SCENARIO_MANIFESTS.length} packs (${caseItemsCount} items)`,
);
