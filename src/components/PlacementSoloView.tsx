import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cappedPlacementEngine } from "../engine/cappedPlacement.ts";
import { sampleEntityDeck } from "../engine/sampler.ts";
import {
  createTierCappedConfig,
  createTierClassicConfig,
  TOP_10_CONFIG,
  TOP_5_CONFIG,
  type PlacementConfig,
  type PlacementModeKey,
  type PlacementState,
} from "../engine/types.ts";
import { getModeDef, isPackCompatibleWithMode } from "../lib/modes.ts";
import { loadEntityPack } from "../lib/packs.ts";
import {
  buildModeUrl,
  generateSeed,
  hasPackVersionMismatch,
  type ModeUrlParams,
} from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import type { EntityPoolPack, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { ModeShareCardModal } from "./ModeShareCardModal.tsx";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface PlacementSoloViewProps {
  mode: PlacementModeKey;
  packs: readonly PackIndexEntry[];
  urlParams: ModeUrlParams;
  onNavigateUrl: (url: string, replace?: boolean) => void;
  onHome: () => void;
}

function buildConfig(
  mode: PlacementModeKey,
  tierSize: 12 | 15,
  basis: "taste" | "objective",
): PlacementConfig {
  if (mode === "top_5") return { ...TOP_5_CONFIG, basis };
  if (mode === "top_10") return { ...TOP_10_CONFIG, basis };
  if (mode === "tier_list_classic") return createTierClassicConfig(tierSize, basis);
  return createTierCappedConfig(tierSize, basis);
}

// >>> COMPONENT
export function PlacementSoloView({
  mode,
  packs,
  urlParams,
  onNavigateUrl,
  onHome,
}: PlacementSoloViewProps) {
  const modeDef = getModeDef(mode);
  const isTierMode = mode === "tier_list_classic" || mode === "tier_list_capped";
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const compatPacks = packs.filter((p) => isPackCompatibleWithMode(p, mode));

  const [selectedSlug, setSelectedSlug] = useState(
    urlParams.pack ?? compatPacks[0]?.slug ?? "movies",
  );
  const [tierSize, setTierSize] = useState<12 | 15>(urlParams.size ?? 12);
  const [activePack, setActivePack] = useState<EntityPoolPack | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [state, setState] = useState<PlacementState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const startedKeyRef = useRef<string | null>(null);

  async function startRound(
    slug: string,
    seed: string,
    size: 12 | 15,
    requestedVersion: number | null,
    syncUrl: boolean,
  ) {
    setLoading(true);
    setError(null);
    setShareOpen(false);
    try {
      const pack = await loadEntityPack(slug);
      const config = buildConfig(mode, size, pack.basis);
      const samplerMode = isTierMode ? "blind_tier" : "blind_top";
      const sampled = sampleEntityDeck(pack, config.deckSize, samplerMode, seed);
      if (!sampled.ok) {
        setError(sampled.error.message);
        setLoading(false);
        return;
      }
      setActivePack(pack);
      setActiveSeed(seed);
      setVersionMismatch(hasPackVersionMismatch(requestedVersion, pack.version));
      setState(cappedPlacementEngine.init(sampled.deck, config));
      setLoading(false);
      playCue("flip", soundEnabled);

      if (syncUrl) {
        startedKeyRef.current = `${mode}|${pack.slug}|${seed}|${size}`;
        onNavigateUrl(
          buildModeUrl(modeDef.slug, pack.slug, pack.version, seed, {
            ...(isTierMode ? { size } : {}),
          }),
          true,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load pack.");
      setLoading(false);
    }
  }

  useEffect(() => {
    setState(null);
    setActivePack(null);
    setActiveSeed(null);
    startedKeyRef.current = null;
  }, [mode]);

  useEffect(() => {
    if (urlParams.pack === null || urlParams.seed === null) return;
    const size = urlParams.size ?? 12;
    const key = `${mode}|${urlParams.pack}|${urlParams.seed}|${size}`;
    if (startedKeyRef.current === key) return;
    startedKeyRef.current = key;
    void startRound(urlParams.pack, urlParams.seed, size, urlParams.version, false);
  }, [mode, urlParams]);

  function handlePlace(slotId: string) {
    if (state === null) return;
    const res = cappedPlacementEngine.reduce(state, { type: "place", slotId });
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setError(null);
    const forcedNow = cappedPlacementEngine.view(state, "solo").forcedSlotId !== null;
    playCue(forcedNow ? "forced" : "lock", soundEnabled);
    vibrate(18, soundEnabled);
    setState(res.state);
  }

  // >>> SETUP
  if (state === null || activePack === null || activeSeed === null) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button type="button" onClick={onHome} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card">
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">Solo Blind Placement</div>
            <h1 className="font-display text-xl font-extrabold text-card">{modeDef.label}</h1>
          </div>
          <SoundToggle />
        </header>

        {isTierMode && (
          <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
            <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">Deck Size</h2>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {([12, 15] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setTierSize(sz)}
                  className={`font-tabular min-h-12 rounded-xl border font-mono text-xs font-bold uppercase ${
                    tierSize === sz ? "border-gold bg-gold text-canvas" : "border-zinc-700 bg-canvas text-card"
                  }`}
                >
                  {sz} Cards
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">Pick a Pack</h2>
          <div className="mt-2.5 flex flex-col gap-2">
            {compatPacks.map((pack) => (
              <button
                key={pack.slug}
                type="button"
                onClick={() => setSelectedSlug(pack.slug)}
                className={`flex min-h-12 items-center justify-between rounded-xl border px-3 font-display text-sm font-bold ${
                  selectedSlug === pack.slug ? "border-accent bg-canvas text-accent" : "border-zinc-700 bg-canvas text-card"
                }`}
              >
                <span>{pack.title}</span>
                <span className="font-mono text-[10px] uppercase">{selectedSlug === pack.slug ? "Selected" : "Choose"}</span>
              </button>
            ))}
          </div>
        </section>

        {error !== null && <p role="alert" className="text-center font-mono text-xs text-crimson">{error}</p>}

        <button
          type="button"
          disabled={loading || compatPacks.length === 0}
          onClick={() => void startRound(selectedSlug, generateSeed(), tierSize, null, true)}
          className="mt-auto min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase text-canvas disabled:opacity-40"
        >
          {loading ? "Shuffling..." : "Start Round"}
        </button>
      </div>
    );
  }

  const view = cappedPlacementEngine.view(state, "solo");

  // >>> RESULTS
  if (view.isOver && view.summary !== null) {
    const shareUrl = buildModeUrl(modeDef.slug, activePack.slug, activePack.version, activeSeed, {
      ...(isTierMode ? { size: tierSize } : {}),
      ...(typeof window !== "undefined" ? { origin: window.location.origin } : {}),
    });

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button type="button" onClick={onHome} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card">
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">{modeDef.label}</div>
            <h1 className="font-display text-xl font-extrabold text-card">{activePack.title}</h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-gold bg-surface p-4 text-center">
          <p className="font-tabular font-mono text-xs text-gold">SEED {activeSeed}</p>
          {view.summary.chaosScore !== null && (
            <p className="font-tabular mt-1 font-display text-2xl font-extrabold text-accent">
              Chaos Score: {view.summary.chaosScore}%
            </p>
          )}
          {view.summary.topTrapBadge && (
            <p className="mt-1.5 inline-block rounded-lg border border-crimson bg-canvas px-3 py-1 font-mono text-xs font-bold uppercase text-crimson">
              Trap Badge: {view.summary.topTrapItemName} at {isTierMode ? "S" : "#1"}
            </p>
          )}
          {view.summary.basis === "taste" && (
            <p className="mt-1.5 text-[11px] text-zinc-400">Taste pack: rankings are your opinion, not fact.</p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setShareOpen(true)} className="min-h-12 rounded-xl bg-accent px-3 font-display text-sm font-extrabold uppercase text-canvas">
              Share Card
            </button>
            <button type="button" onClick={() => void startRound(activePack.slug, generateSeed(), tierSize, null, true)} className="min-h-12 rounded-xl bg-gold px-3 font-display text-sm font-bold text-canvas">
              New Seed
            </button>
          </div>
        </section>

        <main className="flex flex-col gap-2">
          {view.summary.slots.map((slot) => (
            <section key={slot.id} className="rounded-2xl border border-zinc-800 bg-surface p-3">
              <div className="mb-1.5 flex items-center justify-between font-mono text-xs font-bold text-gold">
                <span>{slot.label}</span>
                <span className="font-tabular text-zinc-400">{slot.items.length}{slot.capacity !== null ? `/${slot.capacity}` : ""}</span>
              </div>
              {slot.items.length === 0 ? (
                <p className="text-xs text-zinc-500">Empty</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {slot.items.map((item) => (
                    <MonogramCard
                      key={item.id}
                      id={item.id}
                      name={item.name}
                      subtitle={item.subtitle}
                      tags={item.tags}
                      compact
                      highlight={item.sabotage === true ? "trap" : "keep"}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}
        </main>

        {shareOpen && (
          <ModeShareCardModal
            data={{
              modeLabel: modeDef.label,
              packTitle: activePack.title,
              basis: view.summary.basis,
              seed: activeSeed,
              shareUrl,
              headline:
                view.summary.chaosScore !== null
                  ? `Chaos Score: ${view.summary.chaosScore}%`
                  : view.summary.topTrapBadge
                    ? `Trap at ${isTierMode ? "S" : "#1"}: ${view.summary.topTrapItemName}`
                    : `${view.summary.deckSize} cards ranked blind`,
              sections: view.summary.slots.map((slot) => ({
                heading: slot.label,
                accent: slot.items.some((i) => i.sabotage === true) ? "crimson" : "emerald",
                lines: slot.items.map((i) => i.name),
              })),
            }}
            onClose={() => setShareOpen(false)}
          />
        )}
      </div>
    );
  }

  // >>> ACTIVE DECISION (NO-SCROLL 360x640)
  const gridCols =
    mode === "top_10"
      ? "grid-cols-5"
      : mode === "top_5"
        ? "grid-cols-5"
        : "grid-cols-3";

  return (
    <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
      <header className="flex shrink-0 items-center justify-between gap-2">
        <button type="button" onClick={() => setState(null)} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card">
          Quit
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-xs font-bold text-zinc-300">{activePack.title}</div>
          <div className="font-tabular font-mono text-xs font-bold text-gold">
            ITEM {view.currentIndex + 1} / {view.totalItems}
          </div>
        </div>
        <SoundToggle />
      </header>

      {versionMismatch && (
        <div className="shrink-0 rounded-lg border border-gold/60 bg-surface px-3 py-1 text-center font-mono text-[10px] font-bold text-gold">
          Pack version differs from link; deck may differ.
        </div>
      )}

      <main className="relative flex min-h-0 flex-1 items-center justify-center py-0.5">
        {view.currentItem !== null && (
          <motion.div
            key={`${view.currentIndex}-${view.currentItem.id}`}
            initial={{ rotateY: -80, opacity: 0 }}
            animate={{ rotateY: 0, opacity: 1 }}
            transition={{ duration: 0.28 }}
            className="h-full w-full"
          >
            <MonogramCard
              id={view.currentItem.id}
              name={view.currentItem.name}
              subtitle={view.currentItem.subtitle}
              tags={view.currentItem.tags}
            />
          </motion.div>
        )}
      </main>

      {error !== null && <p role="alert" className="shrink-0 text-center font-mono text-xs text-crimson">{error}</p>}

      {view.forcedSlotId !== null && (
        <div className="shrink-0 rounded-lg border border-gold bg-surface px-3 py-1 text-center font-mono text-[10px] font-bold uppercase text-gold">
          Only 1 slot left — tap it to lock in
        </div>
      )}

      <div className={`grid shrink-0 gap-1.5 ${gridCols}`}>
        {view.slots.map((slot) => (
          <button
            key={slot.id}
            type="button"
            disabled={slot.isFull}
            onClick={() => handlePlace(slot.id)}
            className={`font-tabular flex min-h-12 flex-col items-center justify-center rounded-xl border px-1 font-mono text-xs font-bold transition-colors ${
              slot.isFull
                ? "border-zinc-800 bg-canvas text-zinc-600"
                : slot.isOnlyRemainingSlot
                  ? "border-gold bg-gold text-canvas"
                  : "border-zinc-700 bg-surface text-card hover:border-accent"
            }`}
          >
            <span>{slot.label}</span>
            <span className="text-[10px]">
              {slot.isFull ? "FULL" : `${slot.items.length}${slot.capacity !== null ? `/${slot.capacity}` : ""}`}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
