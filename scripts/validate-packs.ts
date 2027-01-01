import { readdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  PackIndexSchema,
  PackSchema,
  type EntityPoolPack,
  type Pack,
  type SlotBlueprintPack,
} from "../src/schemas/pack.ts";

// >>> CONSTANTS AND TYPES
export const CURATED_TIER_MINIMUMS = {
  tier5: 6,
  tier4: 8,
  tier3: 8,
  tier2: 4,
  traps: 4,
} as const;

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  packCount: number;
}

// >>> TIER COUNT CHECK
export function checkEntityPoolTierMinimums(pack: EntityPoolPack): string[] {
  const errors: string[] = [];
  if (pack.source === "private_custom") {
    return errors;
  }

  let tier5 = 0;
  let tier4 = 0;
  let tier3 = 0;
  let tier2 = 0;
  let traps = 0;

  for (const item of pack.items) {
    if (item.sabotage === true) {
      traps += 1;
      continue;
    }
    if (item.tier === 5) tier5 += 1;
    else if (item.tier === 4) tier4 += 1;
    else if (item.tier === 3) tier3 += 1;
    else if (item.tier === 2) tier2 += 1;
  }

  if (tier5 < CURATED_TIER_MINIMUMS.tier5) {
    errors.push(
      `Pack "${pack.slug}": tier 5 count ${tier5} is below minimum ${CURATED_TIER_MINIMUMS.tier5} (excluding sabotage)`,
    );
  }
  if (tier4 < CURATED_TIER_MINIMUMS.tier4) {
    errors.push(
      `Pack "${pack.slug}": tier 4 count ${tier4} is below minimum ${CURATED_TIER_MINIMUMS.tier4} (excluding sabotage)`,
    );
  }
  if (tier3 < CURATED_TIER_MINIMUMS.tier3) {
    errors.push(
      `Pack "${pack.slug}": tier 3 count ${tier3} is below minimum ${CURATED_TIER_MINIMUMS.tier3} (excluding sabotage)`,
    );
  }
  if (tier2 < CURATED_TIER_MINIMUMS.tier2) {
    errors.push(
      `Pack "${pack.slug}": tier 2 count ${tier2} is below minimum ${CURATED_TIER_MINIMUMS.tier2} (excluding sabotage)`,
    );
  }
  if (traps < CURATED_TIER_MINIMUMS.traps) {
    errors.push(
      `Pack "${pack.slug}": trap count ${traps} is below minimum ${CURATED_TIER_MINIMUMS.traps}`,
    );
  }

  return errors;
}

// >>> OBJECTIVE BLUEPRINT CHECK
export function checkBlueprintObjectivePowerScores(
  pack: SlotBlueprintPack,
): string[] {
  const errors: string[] = [];
  if (pack.basis !== "objective") {
    return errors;
  }
  for (const slot of pack.slots) {
    for (const option of slot.options) {
      if (option.powerScore === undefined) {
        errors.push(
          `Pack "${pack.slug}": objective option "${option.id}" in slot "${slot.id}" is missing powerScore`,
        );
      }
    }
  }
  return errors;
}

// >>> JSON LOADER
function readJsonFile(filePath: string): { ok: true; data: unknown } | { ok: false; error: string } {
  try {
    const raw = readFileSync(filePath, "utf8");
    return { ok: true, data: JSON.parse(raw) as unknown };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Failed to read JSON "${filePath}": ${message}` };
  }
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function getPackItemCount(pack: Pack): number {
  return pack.modeType === "entity_pool" ? pack.items.length : pack.slots.length;
}

// >>> DIRECTORY VALIDATOR
export function validatePacksDirectory(dirPath: string): ValidationResult {
  const errors: string[] = [];

  let entries: string[];
  try {
    entries = readdirSync(dirPath).filter((name) => name.endsWith(".json"));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      errors: [`Cannot read packs directory "${dirPath}": ${message}`],
      packCount: 0,
    };
  }

  if (!entries.includes("index.json")) {
    return {
      ok: false,
      errors: [`Missing index.json in "${dirPath}"`],
      packCount: 0,
    };
  }

  const indexJson = readJsonFile(join(dirPath, "index.json"));
  if (!indexJson.ok) {
    return { ok: false, errors: [indexJson.error], packCount: 0 };
  }

  const parsedIndex = PackIndexSchema.safeParse(indexJson.data);
  if (!parsedIndex.success) {
    for (const issue of parsedIndex.error.issues) {
      errors.push(`index.json [${issue.path.join(".")}]: ${issue.message}`);
    }
    return { ok: false, errors, packCount: 0 };
  }

  const packFiles = entries.filter((name) => name !== "index.json").sort();
  const expectedFiles = parsedIndex.data.packs
    .map((entry) => `${entry.slug}.json`)
    .sort();

  for (const fileName of packFiles) {
    if (!expectedFiles.includes(fileName)) {
      errors.push(`Orphan pack file "${fileName}" is missing from index.json`);
    }
  }
  for (const expectedName of expectedFiles) {
    if (!packFiles.includes(expectedName)) {
      errors.push(`index.json references "${expectedName}", which does not exist`);
    }
  }

  const loadedPacks = new Map<string, Pack>();
  const seenIds = new Set<string>();

  for (const fileName of packFiles) {
    const fileJson = readJsonFile(join(dirPath, fileName));
    if (!fileJson.ok) {
      errors.push(fileJson.error);
      continue;
    }

    const parsedPack = PackSchema.safeParse(fileJson.data);
    if (!parsedPack.success) {
      for (const issue of parsedPack.error.issues) {
        errors.push(`${fileName} [${issue.path.join(".")}]: ${issue.message}`);
      }
      continue;
    }

    const pack = parsedPack.data;
    if (`${pack.slug}.json` !== fileName) {
      errors.push(
        `${fileName}: filename does not match pack slug "${pack.slug}"`,
      );
    }

    if (seenIds.has(pack.id)) {
      errors.push(`${fileName}: duplicate pack id "${pack.id}" across files`);
    }
    seenIds.add(pack.id);

    if (pack.modeType === "entity_pool") {
      errors.push(...checkEntityPoolTierMinimums(pack));
    } else {
      errors.push(...checkBlueprintObjectivePowerScores(pack));
    }

    loadedPacks.set(pack.slug, pack);
  }

  for (const entry of parsedIndex.data.packs) {
    const pack = loadedPacks.get(entry.slug);
    if (pack === undefined) {
      continue;
    }

    if (pack.id !== entry.id) {
      errors.push(`index.json "${entry.slug}": id mismatch (${entry.id} vs ${pack.id})`);
    }
    if (pack.version !== entry.version) {
      errors.push(
        `index.json "${entry.slug}": version mismatch (${entry.version} vs ${pack.version})`,
      );
    }
    if (pack.title !== entry.title) {
      errors.push(`index.json "${entry.slug}": title mismatch`);
    }
    if (pack.description !== entry.description) {
      errors.push(`index.json "${entry.slug}": description mismatch`);
    }
    if (pack.basis !== entry.basis) {
      errors.push(
        `index.json "${entry.slug}": basis mismatch (${entry.basis} vs ${pack.basis})`,
      );
    }
    if (pack.modeType !== entry.modeType) {
      errors.push(
        `index.json "${entry.slug}": modeType mismatch (${entry.modeType} vs ${pack.modeType})`,
      );
    }
    if (!sameStringArray(pack.compatibleModes, entry.compatibleModes)) {
      errors.push(`index.json "${entry.slug}": compatibleModes mismatch`);
    }
    const actualCount = getPackItemCount(pack);
    if (entry.itemCount !== actualCount) {
      errors.push(
        `index.json "${entry.slug}": itemCount mismatch (${entry.itemCount} vs ${actualCount})`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    packCount: loadedPacks.size,
  };
}

// >>> CLI ENTRYPOINT
const entryArg = process.argv[1];
if (entryArg !== undefined && import.meta.url === pathToFileURL(resolve(entryArg)).href) {
  const packsDir = resolve(process.cwd(), "public/packs");
  const result = validatePacksDirectory(packsDir);
  if (!result.ok) {
    console.error("Pack validation failed:");
    for (const error of result.errors) {
      console.error(`- ${error}`);
    }
    process.exit(1);
  }
  console.log(`Validated ${result.packCount} pack(s) in ${packsDir}.`);
}
