import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  EntityPoolPackSchema,
  IdentifierSchema,
  PackIndexSchema,
  PackSchema,
  type EntityPoolPack,
  type Pack,
  type PackIndex,
} from "../../src/schemas/pack.ts";

// >>> SERVER PACK STORE
export interface ServerPackStore {
  loadIndex: () => Promise<PackIndex>;
  loadEntityPack: (slug: string) => Promise<EntityPoolPack>;
  loadAnyPack: (slug: string) => Promise<Pack>;
}

export function createServerPackStore(
  packsDir = resolve(process.cwd(), "public/packs"),
): ServerPackStore {
  let cachedIndex: PackIndex | null = null;
  const cachedPacks = new Map<string, EntityPoolPack>();
  const cachedAnyPacks = new Map<string, Pack>();

  async function readJson(filePath: string): Promise<unknown> {
    const raw = await readFile(filePath, "utf8");
    return JSON.parse(raw) as unknown;
  }

  return {
    async loadIndex(): Promise<PackIndex> {
      if (cachedIndex !== null) {
        return cachedIndex;
      }
      const raw = await readJson(resolve(packsDir, "index.json"));
      const parsed = PackIndexSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(
          `Invalid pack index: ${parsed.error.issues[0]?.message ?? "schema check failed"}`,
        );
      }
      cachedIndex = parsed.data;
      return cachedIndex;
    },

    async loadEntityPack(slug: string): Promise<EntityPoolPack> {
      const slugResult = IdentifierSchema.safeParse(slug);
      if (!slugResult.success) {
        throw new Error(`Invalid pack slug "${slug}"`);
      }

      const cached = cachedPacks.get(slugResult.data);
      if (cached !== undefined) {
        return cached;
      }

      const raw = await readJson(resolve(packsDir, `${slugResult.data}.json`));
      const parsed = EntityPoolPackSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(
          `Invalid pack "${slugResult.data}": ${parsed.error.issues[0]?.message ?? "schema check failed"}`,
        );
      }
      if (parsed.data.slug !== slugResult.data) {
        throw new Error(`Pack slug mismatch for "${slugResult.data}"`);
      }

      cachedPacks.set(slugResult.data, parsed.data);
      cachedAnyPacks.set(slugResult.data, parsed.data);
      return parsed.data;
    },

    async loadAnyPack(slug: string): Promise<Pack> {
      const slugResult = IdentifierSchema.safeParse(slug);
      if (!slugResult.success) {
        throw new Error(`Invalid pack slug "${slug}"`);
      }

      const cached = cachedAnyPacks.get(slugResult.data);
      if (cached !== undefined) {
        return cached;
      }

      const raw = await readJson(resolve(packsDir, `${slugResult.data}.json`));
      const parsed = PackSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(
          `Invalid pack "${slugResult.data}": ${parsed.error.issues[0]?.message ?? "schema check failed"}`,
        );
      }
      if (parsed.data.slug !== slugResult.data) {
        throw new Error(`Pack slug mismatch for "${slugResult.data}"`);
      }

      cachedAnyPacks.set(slugResult.data, parsed.data);
      if (parsed.data.modeType === "entity_pool") {
        cachedPacks.set(slugResult.data, parsed.data);
      }
      return parsed.data;
    },
  };
}
