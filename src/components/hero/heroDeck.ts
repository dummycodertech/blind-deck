import { createSeededRng, shuffle } from "../../engine/rng.ts";
import type { ImageFitMode, PackCard } from "../../types/pack.ts";

// >>> HERO PACK LIST
export interface HeroPackOption {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
}

export const HERO_PACK_OPTIONS: readonly HeroPackOption[] = [
  { id: "indian-street-food", label: "Indian Street Food", shortLabel: "Street Food" },
  { id: "ipl-legends", label: "IPL Legends", shortLabel: "IPL" },
  { id: "anime-fighters", label: "Anime Fighters", shortLabel: "Anime" },
  { id: "fast-food", label: "Fast Food", shortLabel: "Fast Food" },
  { id: "movies", label: "Movies", shortLabel: "Movies" },
] as const;

export const DEFAULT_HERO_PACK_ID = "indian-street-food";
export const HERO_HAND_SIZE = 5;

// >>> TYPES
export type HeroHandPhase = "idle" | "revealed" | "placed" | "done";

export interface HeroCardItem {
  readonly id: string;
  readonly name: string;
  readonly image: string;
  readonly imageFit: ImageFitMode;
  readonly packId: string;
  readonly packName: string;
}

export interface HeroHandState {
  readonly phase: HeroHandPhase;
  readonly deck: readonly HeroCardItem[];
  readonly currentIndex: number;
  readonly slots: readonly (HeroCardItem | null)[];
  readonly lastPlacedSlot: number | null;
}

// Cards whose .webp file is intentionally absent on disk (after removing wrong/duplicate art)
// so the hero always draws from verified on-disk images without triggering 404 fallbacks.
const MISSING_IMAGE_IDS_BY_PACK: Readonly<Record<string, ReadonlySet<string>>> = {
  "indian-street-food": new Set([
    "momos-red-chutney",
    "masala-dosa",
    "bun-maska-cutting-chai",
    "egg-roll",
    "amritsari-kulcha",
    "poha-jalebi",
    "hill-station-masala-maggi",
    "kurkure-momos",
    "honey-chilli-potato",
    "ram-ladoo",
    "bedmi-poori-aloo",
    "matar-kulcha",
    "paneer-pakora",
    "kachori-sabzi",
    "thela-veg-chowmein",
    "malai-soya-chaap",
    "chilli-potato",
    "tandoori-chai",
    "masala-shikanji",
    "chocolate-cheese-maggi",
    "oreo-pakora",
  ]),
};

// >>> DECK SAMPLING
// Only cards with a non-empty image URL and no known missing file are eligible for the hero hand.
// Text fallback is reserved strictly for runtime image load failures.
export function drawHeroHand(
  cards: readonly PackCard[],
  packId: string,
  packName: string,
  seed: string,
  defaultFit: ImageFitMode = "center",
): HeroCardItem[] {
  const seen = new Set<string>();
  const excluded = MISSING_IMAGE_IDS_BY_PACK[packId];
  const eligible: HeroCardItem[] = [];

  for (const card of cards) {
    if (seen.has(card.id) || excluded?.has(card.id) === true) {
      continue;
    }
    const image = typeof card.image === "string" ? card.image.trim() : "";
    if (image.length === 0) {
      continue;
    }
    seen.add(card.id);
    eligible.push({
      id: card.id,
      name: card.name,
      image,
      imageFit: card.imageFit ?? defaultFit,
      packId,
      packName,
    });
  }

  eligible.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const rng = createSeededRng(`hero:${packId}:${seed}`);
  const shuffled = shuffle(eligible, rng);
  return shuffled.slice(0, HERO_HAND_SIZE);
}

// >>> HAND STATE MACHINE
export function createInitialHandState(deck: readonly HeroCardItem[]): HeroHandState {
  return {
    phase: "idle",
    deck: deck.slice(0, HERO_HAND_SIZE),
    currentIndex: 0,
    slots: [null, null, null, null, null],
    lastPlacedSlot: null,
  };
}

export function getCardsRemaining(state: HeroHandState): number {
  const usedCount =
    state.phase === "idle"
      ? state.currentIndex
      : state.phase === "done"
        ? state.deck.length
        : state.currentIndex + 1;
  return Math.max(0, state.deck.length - usedCount);
}

export function getCurrentCard(state: HeroHandState): HeroCardItem | null {
  if (state.phase === "idle" || state.phase === "done") {
    return null;
  }
  return state.deck[state.currentIndex] ?? null;
}

export function flipNextCard(state: HeroHandState): HeroHandState {
  if (state.phase !== "idle") {
    return state;
  }
  if (state.currentIndex >= state.deck.length) {
    return { ...state, phase: "done" };
  }
  return {
    ...state,
    phase: "revealed",
    lastPlacedSlot: null,
  };
}

export type PlaceCardOutcome =
  | { readonly ok: true; readonly state: HeroHandState; readonly card: HeroCardItem; readonly rank: number }
  | { readonly ok: false; readonly reason: "not_revealed" | "invalid_slot" | "slot_locked" };

export function placeRevealedCard(
  state: HeroHandState,
  slotIndex: number,
): PlaceCardOutcome {
  if (state.phase !== "revealed") {
    return { ok: false, reason: "not_revealed" };
  }
  if (slotIndex < 0 || slotIndex >= HERO_HAND_SIZE || !Number.isInteger(slotIndex)) {
    return { ok: false, reason: "invalid_slot" };
  }
  if (state.slots[slotIndex] !== null) {
    return { ok: false, reason: "slot_locked" };
  }
  const card = state.deck[state.currentIndex];
  if (card === undefined) {
    return { ok: false, reason: "not_revealed" };
  }

  const nextSlots = state.slots.slice();
  nextSlots[slotIndex] = card;

  return {
    ok: true,
    card,
    rank: slotIndex + 1,
    state: {
      ...state,
      phase: "placed",
      slots: nextSlots,
      lastPlacedSlot: slotIndex,
    },
  };
}

export function finishPlaceTransition(state: HeroHandState): HeroHandState {
  if (state.phase !== "placed") {
    return state;
  }
  const nextIndex = state.currentIndex + 1;
  const allFilled = state.slots.every((slot) => slot !== null);
  if (allFilled || nextIndex >= state.deck.length) {
    return {
      ...state,
      phase: "done",
      currentIndex: state.deck.length,
    };
  }
  return {
    ...state,
    phase: "idle",
    currentIndex: nextIndex,
  };
}
