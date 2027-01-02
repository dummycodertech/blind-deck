import { useEffect, useState } from "react";
import { loadSavedCustomPacks } from "../../lib/customPackStorage.ts";
import type { Pack } from "../../schemas/pack.ts";
import type { LoadedPack, PackCard, PackManifest } from "../../types/pack.ts";
import {
  BUDGET_SCENARIO_MANIFESTS,
  budgetScenarioToSearchManifest,
} from "./budgetRegistry.ts";
import {
  CASES_SCENARIO_MANIFESTS,
  caseScenarioToSearchManifest,
} from "./casesRegistry.ts";
import { PACK_MANIFESTS } from "./registry.ts";

// >>> CONSTANTS
export const CUSTOM_CARD_IMAGES_STORAGE_KEY = "blind-deck:custom-card-images:v1";

const loadedCache = new Map<string, LoadedPack>();

// >>> SIDECAR CUSTOM CARD IMAGE STORAGE
// Keeps WikimediaImageUrlSchema in src/schemas/pack.ts untouched while allowing
// user URLs and compressed 160x160 WebP data URIs on custom packs.
export function loadCustomCardImages(): Record<string, string> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_CARD_IMAGES_STORAGE_KEY);
    if (raw === null) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string" && value.length > 0 && value.length <= 120_000) {
        clean[key] = value;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function customCardImageKey(packSlug: string, cardId: string): string {
  return `${packSlug}:${cardId}`;
}

export function getCustomCardImage(packSlug: string, cardId: string): string | undefined {
  const map = loadCustomCardImages();
  return map[customCardImageKey(packSlug, cardId)];
}

export function saveCustomCardImage(
  packSlug: string,
  cardId: string,
  imageValue: string | undefined,
): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const map = loadCustomCardImages();
    const key = customCardImageKey(packSlug, cardId);
    if (imageValue === undefined || imageValue.trim().length === 0) {
      delete map[key];
    } else {
      map[key] = imageValue.trim();
    }
    window.localStorage.setItem(CUSTOM_CARD_IMAGES_STORAGE_KEY, JSON.stringify(map));
    loadedCache.delete(packSlug);
    return true;
  } catch {
    return false;
  }
}

export function removeCustomCardImagesForPack(packSlug: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const map = loadCustomCardImages();
    const prefix = `${packSlug}:`;
    let changed = false;
    for (const key of Object.keys(map)) {
      if (key.startsWith(prefix)) {
        delete map[key];
        changed = true;
      }
    }
    if (changed) {
      window.localStorage.setItem(CUSTOM_CARD_IMAGES_STORAGE_KEY, JSON.stringify(map));
      loadedCache.delete(packSlug);
    }
  } catch {
    // Ignore storage errors silently.
  }
}

// >>> CUSTOM PACK TO MANIFEST ADAPTER
function customPackToCards(pack: Pack, imageMap: Record<string, string>): PackCard[] {
  if (pack.modeType === "entity_pool") {
    return pack.items.map((item) => {
      const override = imageMap[customCardImageKey(pack.slug, item.id)];
      return {
        id: item.id,
        name: item.name,
        subtitle: item.subtitle ?? "",
        tags: item.tags.slice(0, 2),
        image: override ?? item.image,
        imageFit: "center",
        qualityTier: item.tier,
      };
    });
  }

  const cards: PackCard[] = [];
  for (const slot of pack.slots) {
    for (const opt of slot.options) {
      const override = imageMap[customCardImageKey(pack.slug, opt.id)];
      cards.push({
        id: opt.id,
        name: opt.name,
        subtitle: opt.subtitle ?? slot.label,
        tags: [slot.label, opt.sabotage === true ? "trap" : `$${opt.cost}`],
        image: override ?? opt.image,
        imageFit: "center",
        qualityTier: opt.powerScore ?? opt.cost,
      });
    }
  }
  return cards;
}

export function customPackToManifest(pack: Pack): PackManifest {
  const sampleCardNames =
    pack.modeType === "entity_pool"
      ? pack.items.map((item) => item.name)
      : pack.slots.flatMap((slot) => slot.options.map((opt) => opt.name));

  return {
    id: pack.slug,
    name: pack.title,
    shortHook: pack.description,
    category: "custom",
    accentColor: "#FF5A1F",
    imageFit: "center",
    cardCount: pack.modeType === "entity_pool" ? pack.items.length : pack.slots.length,
    modeType: pack.modeType,
    version: pack.version,
    recommendedModes: pack.compatibleModes.slice(),
    vibeTags: ["custom", "private", "friends", pack.basis],
    semanticSummary: `${pack.title}. ${pack.description} Custom deck containing ${sampleCardNames.slice(0, 8).join(", ")}.`,
    sampleCardNames,
    loadCards: async () => customPackToCards(pack, loadCustomCardImages()),
  };
}

// >>> MERGED REGISTRY ACCESSORS
export function getCustomPackManifests(): PackManifest[] {
  return loadSavedCustomPacks().map((pack) => customPackToManifest(pack));
}

export function getAllSearchableManifests(): PackManifest[] {
  const custom = getCustomPackManifests();
  const seenBuiltIn = new Set(PACK_MANIFESTS.map((m) => m.id));
  const merged: PackManifest[] = [...PACK_MANIFESTS];

  for (const scenario of BUDGET_SCENARIO_MANIFESTS) {
    if (!seenBuiltIn.has(scenario.id)) {
      merged.push(budgetScenarioToSearchManifest(scenario));
      seenBuiltIn.add(scenario.id);
    }
  }
  for (const scenario of CASES_SCENARIO_MANIFESTS) {
    if (!seenBuiltIn.has(scenario.id)) {
      merged.push(caseScenarioToSearchManifest(scenario));
      seenBuiltIn.add(scenario.id);
    }
  }
  for (const manifest of custom) {
    if (!seenBuiltIn.has(manifest.id)) {
      merged.push(manifest);
    }
  }
  return merged;
}

// >>> CACHED ASYNC LOADER
export async function loadPackWithCards(packId: string): Promise<LoadedPack | null> {
  const cached = loadedCache.get(packId);
  if (cached !== undefined) {
    return cached;
  }

  const builtIn = PACK_MANIFESTS.find((m) => m.id === packId);
  if (builtIn !== undefined) {
    const cards = await builtIn.loadCards();
    const loaded: LoadedPack = { manifest: builtIn, cards };
    loadedCache.set(packId, loaded);
    return loaded;
  }

  const customMatch = loadSavedCustomPacks().find((p) => p.slug === packId);
  if (customMatch !== undefined) {
    const manifest = customPackToManifest(customMatch);
    const cards = await manifest.loadCards();
    const loaded: LoadedPack = { manifest, cards };
    loadedCache.set(packId, loaded);
    return loaded;
  }

  return null;
}

export function clearPackCache(): void {
  loadedCache.clear();
}

// >>> REACT HOOK
export interface UsePackState {
  pack: LoadedPack | null;
  loading: boolean;
  error: string | null;
}

export function usePack(packId: string | null | undefined): UsePackState {
  const [state, setState] = useState<UsePackState>(() => {
    if (packId === null || packId === undefined || packId.length === 0) {
      return { pack: null, loading: false, error: null };
    }
    const cached = loadedCache.get(packId);
    if (cached !== undefined) {
      return { pack: cached, loading: false, error: null };
    }
    return { pack: null, loading: true, error: null };
  });

  useEffect(() => {
    if (packId === null || packId === undefined || packId.length === 0) {
      setState({ pack: null, loading: false, error: null });
      return;
    }

    const cached = loadedCache.get(packId);
    if (cached !== undefined) {
      setState({ pack: cached, loading: false, error: null });
      return;
    }

    let cancelled = false;
    setState({ pack: null, loading: true, error: null });

    loadPackWithCards(packId)
      .then((loaded) => {
        if (cancelled) return;
        if (loaded === null) {
          setState({ pack: null, loading: false, error: `Pack "${packId}" not found.` });
          return;
        }
        setState({ pack: loaded, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "Failed to load pack cards.";
        setState({ pack: null, loading: false, error: message });
      });

    return () => {
      cancelled = true;
    };
  }, [packId]);

  return state;
}
