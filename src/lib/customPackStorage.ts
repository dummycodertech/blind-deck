import type { Pack } from "../schemas/pack.ts";
import { CUSTOM_PACKS_STORAGE_KEY, validateCustomPack } from "./customPacks.ts";

// >>> LOCALSTORAGE PERSISTENCE (VERSIONED KEY, TRY/CATCH)
export function loadSavedCustomPacks(): Pack[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(CUSTOM_PACKS_STORAGE_KEY);
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: Pack[] = [];
    for (const entry of parsed) {
      const checked = validateCustomPack(entry);
      if (checked.ok) {
        valid.push(checked.pack);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveCustomPacks(packs: readonly Pack[]): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const validated: Pack[] = [];
    for (const p of packs) {
      const checked = validateCustomPack(p);
      if (checked.ok) {
        validated.push(checked.pack);
      }
    }
    window.localStorage.setItem(
      CUSTOM_PACKS_STORAGE_KEY,
      JSON.stringify(validated),
    );
    return true;
  } catch {
    return false;
  }
}
