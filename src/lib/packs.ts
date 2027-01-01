import {
  EntityPoolPackSchema,
  IdentifierSchema,
  PackIndexSchema,
  type EntityPoolPack,
  type PackIndex,
} from "../schemas/pack.ts";

// >>> IN-MEMORY CACHE
let cachedIndex: PackIndex | null = null;
const cachedEntityPacks = new Map<string, EntityPoolPack>();

export function clearPackCache(): void {
  cachedIndex = null;
  cachedEntityPacks.clear();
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

  cachedEntityPacks.set(slugResult.data, parsed.data);
  return parsed.data;
}
