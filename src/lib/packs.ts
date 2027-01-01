import { PACK_MANIFESTS } from "../data/packs/registry.ts";
import {
  EntityPoolPackSchema,
  IdentifierSchema,
  PackIndexSchema,
  PackSchema,
  SlotBlueprintPackSchema,
  type EntityPoolPack,
  type Pack,
  type PackIndex,
  type SlotBlueprintPack,
} from "../schemas/pack.ts";

// >>> BUILT-IN CARD IMAGE HELPER
const BUILT_IN_ENTITY_SLUGS = new Set(
  PACK_MANIFESTS.filter((m) => m.modeType === "entity_pool").map((m) => m.id),
);

function attachBuiltInCardImages(pack: EntityPoolPack): EntityPoolPack {
  if (pack.source !== "curated" || !BUILT_IN_ENTITY_SLUGS.has(pack.slug)) {
    return pack;
  }
  return {
    ...pack,
    items: pack.items.map((item) =>
      item.image !== undefined
        ? item
        : { ...item, image: `/cards/${pack.slug}/${item.id}.webp` },
    ),
  };
}

// >>> IN-MEMORY CACHE
let cachedIndex: PackIndex | null = null;
const cachedEntityPacks = new Map<string, EntityPoolPack>();
const cachedBlueprintPacks = new Map<string, SlotBlueprintPack>();

export function clearPackCache(): void {
  cachedIndex = null;
  cachedEntityPacks.clear();
  cachedBlueprintPacks.clear();
}

// >>> LOADERS
async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Failed to load "${url}" (HTTP ${response.status})`);
  }
  return (await response.json()) as unknown;
}

export async function loadPackIndex(): Promise<PackIndex> {
  if (cachedIndex !== null) {
    return cachedIndex;
  }

  const raw = await fetchJson("/packs/index.json");
  const parsed = PackIndexSchema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new Error(
      `Invalid pack index: ${firstIssue?.message ?? "schema check failed"}`,
    );
  }

  cachedIndex = parsed.data;
  return cachedIndex;
}

export async function loadEntityPack(slug: string): Promise<EntityPoolPack> {
  const slugResult = IdentifierSchema.safeParse(slug);
  if (!slugResult.success) {
    throw new Error(`Invalid pack slug "${slug}"`);
  }

  const cached = cachedEntityPacks.get(slugResult.data);
  if (cached !== undefined) {
    return cached;
  }

  const raw = await fetchJson(`/packs/${slugResult.data}.json`);
  const parsed = EntityPoolPackSchema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new Error(
      `Invalid pack "${slugResult.data}": ${firstIssue?.message ?? "schema check failed"}`,
    );
  }

  if (parsed.data.slug !== slugResult.data) {
    throw new Error(
      `Pack slug mismatch: expected "${slugResult.data}", got "${parsed.data.slug}"`,
    );
  }

  const enriched = attachBuiltInCardImages(parsed.data);
  cachedEntityPacks.set(slugResult.data, enriched);
  return enriched;
}

export async function loadBlueprintPack(slug: string): Promise<SlotBlueprintPack> {
  const slugResult = IdentifierSchema.safeParse(slug);
  if (!slugResult.success) {
    throw new Error(`Invalid pack slug "${slug}"`);
  }

  const cached = cachedBlueprintPacks.get(slugResult.data);
  if (cached !== undefined) {
    return cached;
  }

  const raw = await fetchJson(`/packs/${slugResult.data}.json`);
  const parsed = SlotBlueprintPackSchema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new Error(
      `Invalid blueprint pack "${slugResult.data}": ${firstIssue?.message ?? "schema check failed"}`,
    );
  }

  if (parsed.data.slug !== slugResult.data) {
    throw new Error(
      `Pack slug mismatch: expected "${slugResult.data}", got "${parsed.data.slug}"`,
    );
  }

  cachedBlueprintPacks.set(slugResult.data, parsed.data);
  return parsed.data;
}

export async function loadAnyPack(slug: string): Promise<Pack> {
  const slugResult = IdentifierSchema.safeParse(slug);
  if (!slugResult.success) {
    throw new Error(`Invalid pack slug "${slug}"`);
  }

  const cachedEntity = cachedEntityPacks.get(slugResult.data);
  if (cachedEntity !== undefined) return cachedEntity;
  const cachedBlueprint = cachedBlueprintPacks.get(slugResult.data);
  if (cachedBlueprint !== undefined) return cachedBlueprint;

  const raw = await fetchJson(`/packs/${slugResult.data}.json`);
  const parsed = PackSchema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new Error(
      `Invalid pack "${slugResult.data}": ${firstIssue?.message ?? "schema check failed"}`,
    );
  }

  if (parsed.data.slug !== slugResult.data) {
    throw new Error(
      `Pack slug mismatch: expected "${slugResult.data}", got "${parsed.data.slug}"`,
    );
  }

  if (parsed.data.modeType === "entity_pool") {
    const enriched = attachBuiltInCardImages(parsed.data);
    cachedEntityPacks.set(slugResult.data, enriched);
    return enriched;
  } else {
    cachedBlueprintPacks.set(slugResult.data, parsed.data);
  }
  return parsed.data;
}
