import { create } from "zustand";
import { sampleEntityDeck } from "../engine/sampler.ts";
import { twoBucketEngine } from "../engine/twoBucket.ts";
import {
  KEEP_CUT_CONFIG,
  type TwoBucketId,
  type TwoBucketState,
} from "../engine/types.ts";
import { loadEntityPack, loadPackIndex } from "../lib/packs.ts";
import { generateSeed, hasPackVersionMismatch } from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import type { EntityPoolPack, PackIndexEntry } from "../schemas/pack.ts";

// >>> STORE TYPES
interface StartOptions {
  seed?: string;
  requestedVersion?: number | null;
}

interface StartOutcome {
  ok: boolean;
  slug: string;
  version?: number;
  seed?: string;
}

interface GameStoreState {
  soundEnabled: boolean;
  packIndex: PackIndexEntry[];
  indexLoading: boolean;
  indexError: string | null;

  activePack: EntityPoolPack | null;
  activeSeed: string | null;
  requestedVersion: number | null;
  versionMismatch: boolean;
  gameState: TwoBucketState | null;
  gameLoading: boolean;
  gameError: string | null;
  lastActionError: string | null;

  toggleSound: () => void;
  fetchIndex: () => Promise<void>;
  startKeepCut: (slug: string, options?: StartOptions) => Promise<StartOutcome>;
  placeCurrentItem: (bucket: TwoBucketId) => void;
  clearGame: () => void;
}

// >>> ASYNC REQUEST GUARD
let startRequestCounter = 0;

// >>> ZUSTAND STORE
export const useGameStore = create<GameStoreState>((set, get) => ({
  soundEnabled: false,
  packIndex: [],
  indexLoading: false,
  indexError: null,

  activePack: null,
  activeSeed: null,
  requestedVersion: null,
  versionMismatch: false,
  gameState: null,
  gameLoading: false,
  gameError: null,
  lastActionError: null,

  toggleSound: () => {
    const nextEnabled = !get().soundEnabled;
    set({ soundEnabled: nextEnabled });
    if (nextEnabled) {
      playCue("flip", true);
    }
  },

  fetchIndex: async () => {
    if (get().indexLoading) {
      return;
    }
    set({ indexLoading: true, indexError: null });
    try {
      const index = await loadPackIndex();
      set({
        packIndex: index.packs.filter(
          (entry) =>
            entry.modeType === "entity_pool" &&
            entry.compatibleModes.includes("keep_cut"),
        ),
        indexLoading: false,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not load packs";
      set({ indexError: message, indexLoading: false });
    }
  },

  startKeepCut: async (slug, options) => {
    const requestId = ++startRequestCounter;
    const seed = options?.seed ?? generateSeed();
    const requestedVersion = options?.requestedVersion ?? null;

    set({
      gameLoading: true,
      gameError: null,
      lastActionError: null,
      activePack: null,
      activeSeed: seed,
      requestedVersion,
      versionMismatch: false,
      gameState: null,
    });

    try {
      const pack = await loadEntityPack(slug);
      if (requestId !== startRequestCounter) {
        return { ok: false, slug };
      }

      if (!pack.compatibleModes.includes("keep_cut")) {
        set({
          gameError: `"${pack.title}" does not support Keep 5 / Cut 5.`,
          gameLoading: false,
        });
        return { ok: false, slug };
      }

      const sampled = sampleEntityDeck(pack, 10, "keep_cut", seed);
      if (!sampled.ok) {
        set({
          gameError: sampled.error.message,
          gameLoading: false,
        });
        return { ok: false, slug };
      }

      const gameState = twoBucketEngine.init(sampled.deck, {
        ...KEEP_CUT_CONFIG,
        basis: pack.basis,
      });

      const versionMismatch = hasPackVersionMismatch(
        requestedVersion,
        pack.version,
      );

      set({
        activePack: pack,
        activeSeed: seed,
        requestedVersion,
        versionMismatch,
        gameState,
        gameLoading: false,
        gameError: null,
        lastActionError: null,
      });

      playCue("flip", get().soundEnabled);

      return { ok: true, slug: pack.slug, version: pack.version, seed };
    } catch (err) {
      if (requestId !== startRequestCounter) {
        return { ok: false, slug };
      }
      const message =
        err instanceof Error ? err.message : "Could not start this deck";
      set({ gameError: message, gameLoading: false });
      return { ok: false, slug };
    }
  },

  placeCurrentItem: (bucket) => {
    const state = get().gameState;
    if (state === null) {
      return;
    }

    const result = twoBucketEngine.reduce(state, { type: "place", bucket });
    if (!result.ok) {
      set({ lastActionError: result.error.message });
      return;
    }

    const nextView = twoBucketEngine.view(result.state, "solo");
    const soundEnabled = get().soundEnabled;

    set({
      gameState: result.state,
      lastActionError: null,
    });

    if (nextView.forced !== null) {
      playCue("forced", soundEnabled);
      vibrate([24, 30, 24], soundEnabled);
    } else if (!nextView.isOver) {
      playCue("lock", soundEnabled);
      vibrate(18, soundEnabled);
    } else {
      playCue("lock", soundEnabled);
      vibrate([30, 20, 45], soundEnabled);
    }
  },

  clearGame: () => {
    startRequestCounter += 1;
    set({
      activePack: null,
      activeSeed: null,
      requestedVersion: null,
      versionMismatch: false,
      gameState: null,
      gameLoading: false,
      gameError: null,
      lastActionError: null,
    });
  },
}));
