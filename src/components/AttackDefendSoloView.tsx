import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { sampleEntityDeck } from "../engine/sampler.ts";
import { twoBucketEngine } from "../engine/twoBucket.ts";
import { ATTACK_DEFEND_CONFIG, type TwoBucketState } from "../engine/types.ts";
import { isPackCompatibleWithMode } from "../lib/modes.ts";
import { loadEntityPack } from "../lib/packs.ts";
import {
  buildModeUrl,
  generateSeed,
  hasPackVersionMismatch,
  type ModeUrlParams,
} from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import { computeSurvivalPercent } from "../room-core/rating.ts";
import type { EntityPoolPack, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { ModeShareCardModal } from "./ModeShareCardModal.tsx";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface AttackDefendSoloViewProps {
  packs: readonly PackIndexEntry[];
  urlParams: ModeUrlParams;
  onNavigateUrl: (url: string, replace?: boolean) => void;
  onHome: () => void;
}

// >>> COMPONENT
export function AttackDefendSoloView({
  packs,
  urlParams,
  onNavigateUrl,
  onHome,
}: AttackDefendSoloViewProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const compatPacks = packs.filter((p) => isPackCompatibleWithMode(p, "attack_defend"));

  const [selectedSlug, setSelectedSlug] = useState(
    urlParams.pack ?? compatPacks[0]?.slug ?? "superheroes",
  );
  const [activePack, setActivePack] = useState<EntityPoolPack | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [state, setState] = useState<TwoBucketState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const startedKeyRef = useRef<string | null>(null);

  async function startRound(
    slug: string,
    seed: string,
    requestedVersion: number | null,
    syncUrl: boolean,
  ) {
    setLoading(true);
    setError(null);
    setShareOpen(false);
    try {
      const pack = await loadEntityPack(slug);
      const sampled = sampleEntityDeck(pack, 10, "attack_defend", seed);
      if (!sampled.ok) {
        setError(sampled.error.message);
        setLoading(false);
        return;
      }
      setActivePack(pack);
      setActiveSeed(seed);
      setVersionMismatch(hasPackVersionMismatch(requestedVersion, pack.version));
      setState(
        twoBucketEngine.init(sampled.deck, {
          ...ATTACK_DEFEND_CONFIG,
          basis: pack.basis,
        }),
      );
      setLoading(false);
      playCue("flip", soundEnabled);

      if (syncUrl) {
        startedKeyRef.current = `${pack.slug}|${seed}`;
        onNavigateUrl(buildModeUrl("attack-defend", pack.slug, pack.version, seed), true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load pack.");
      setLoading(false);
    }
  }

  useEffect(() => {
    if (urlParams.pack === null || urlParams.seed === null) return;
    const key = `${urlParams.pack}|${urlParams.seed}`;
    if (startedKeyRef.current === key) return;
    startedKeyRef.current = key;
    void startRound(urlParams.pack, urlParams.seed, urlParams.version, false);
  }, [urlParams]);

  function place(bucket: "keep" | "cut") {
    if (state === null) return;
    const res = twoBucketEngine.reduce(state, { type: "place", bucket });
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setError(null);
    const forcedNow = twoBucketEngine.view(state, "solo").forced !== null;
    playCue(forcedNow ? "forced" : "lock", soundEnabled);
    vibrate(18, soundEnabled);
    setState(res.state);
  }

  useEffect(() => {
    if (state === null || twoBucketEngine.isOver(state)) return;
    const forced = twoBucketEngine.view(state, "solo").forced;
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const k = event.key.toLowerCase();
      if (forced !== null && (k === "enter" || k === " ")) {
        event.preventDefault();
        place(forced.bucket);
      } else if (k === "a" || event.key === "ArrowLeft") {
        event.preventDefault();
        place("cut");
      } else if (k === "d" || event.key === "ArrowRight") {
        event.preventDefault();
        place("keep");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state, soundEnabled]);

  // >>> SETUP
  if (state === null || activePack === null || activeSeed === null) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button type="button" onClick={onHome} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card">
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">Solo Blind Deck</div>
            <h1 className="font-display text-xl font-extrabold text-card">Attack vs. Defend</h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4 text-sm text-zinc-400">
          Ten blind cards. Put five on your shield (<strong className="text-emerald">Defend</strong>) and send five at your door (<strong className="text-crimson">Attack</strong>). No undo.
        </section>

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
          onClick={() => void startRound(selectedSlug, generateSeed(), null, true)}
          className="mt-auto min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase text-canvas disabled:opacity-40"
        >
          {loading ? "Shuffling..." : "Start Round"}
        </button>
      </div>
    );
  }

  const view = twoBucketEngine.view(state, "solo");

  // >>> RESULTS
  if (view.isOver && view.summary !== null) {
    const survival =
      view.summary.basis === "objective"
        ? computeSurvivalPercent(view.summary.kept, view.summary.cut)
        : null;
    const shareUrl = buildModeUrl("attack-defend", activePack.slug, activePack.version, activeSeed, {
      ...(typeof window !== "undefined" ? { origin: window.location.origin } : {}),
    });

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button type="button" onClick={onHome} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card">
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">Showdown</div>
            <h1 className="font-display text-xl font-extrabold text-card">{activePack.title}</h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-gold bg-surface p-4 text-center">
          <p className="font-tabular font-mono text-xs text-gold">
            {view.summary.sequence.join(" ")}  |  SEED {activeSeed}
          </p>
          {survival !== null ? (
            <p className="font-tabular mt-2 font-display text-3xl font-extrabold text-emerald">
              {survival}% Survival Estimate
            </p>
          ) : (
            <p className="mt-2 text-xs text-zinc-400">
              Taste pack: decide with friends who survives.
            </p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setShareOpen(true)} className="min-h-12 rounded-xl bg-accent px-3 font-display text-sm font-extrabold uppercase text-canvas">
              Share Card
            </button>
            <button type="button" onClick={() => void startRound(activePack.slug, generateSeed(), null, true)} className="min-h-12 rounded-xl bg-gold px-3 font-display text-sm font-bold text-canvas">
              New Seed
            </button>
          </div>
        </section>

        {[
          { heading: "Defending you", items: view.summary.kept, tone: "emerald" as const },
          { heading: "Coming for you", items: view.summary.cut, tone: "crimson" as const },
        ].map((group) => (
          <section key={group.heading} className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-surface p-3.5">
            <h2 className={`font-mono text-xs font-bold uppercase tracking-[0.16em] ${group.tone === "emerald" ? "text-emerald" : "text-crimson"}`}>
              {group.heading} (5)
            </h2>
            {group.items.map((item) => (
              <MonogramCard
                key={item.id}
                id={item.id}
                name={item.name}
                subtitle={item.subtitle}
                tags={item.tags}
                compact
                highlight={item.sabotage === true ? "trap" : group.tone === "emerald" ? "keep" : "cut"}
              />
            ))}
          </section>
        ))}

        {shareOpen && (
          <ModeShareCardModal
            data={{
              modeLabel: "Attack vs. Defend",
              packTitle: activePack.title,
              basis: view.summary.basis,
              seed: activeSeed,
              shareUrl,
              headline:
                survival !== null
                  ? `Survival estimate: ${survival}%`
                  : `Sequence: ${view.summary.sequence.join(" ")}`,
              sections: [
                { heading: "Defending you", accent: "emerald", lines: view.summary.kept.map((i) => i.name) },
                { heading: "Coming for you", accent: "crimson", lines: view.summary.cut.map((i) => i.name) },
              ],
            }}
            onClose={() => setShareOpen(false)}
          />
        )}
      </div>
    );
  }

  // >>> ACTIVE DECISION (NO-SCROLL 360x640)
  return (
    <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
      <header className="flex shrink-0 items-center justify-between gap-2">
        <button type="button" onClick={() => setState(null)} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card">
          Quit
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-xs font-bold text-zinc-300">{activePack.title}</div>
          <div className="font-tabular font-mono text-xs font-bold text-gold">
            CARD {view.currentIndex + 1} / {view.totalItems}
          </div>
        </div>
        <SoundToggle />
      </header>

      {versionMismatch && (
        <div className="shrink-0 rounded-lg border border-gold/60 bg-surface px-3 py-1 text-center font-mono text-[10px] font-bold text-gold">
          Pack version differs from link; deck may differ.
        </div>
      )}

      <div className="grid shrink-0 grid-cols-2 gap-2">
        <div className="flex min-h-10 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3">
          <span className="font-mono text-xs font-bold text-crimson">ATTACK</span>
          <span className="font-tabular font-mono text-xs font-bold text-card">{view.cutCount} / 5</span>
        </div>
        <div className="flex min-h-10 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3">
          <span className="font-mono text-xs font-bold text-emerald">DEFEND</span>
          <span className="font-tabular font-mono text-xs font-bold text-card">{view.keepCount} / 5</span>
        </div>
      </div>

      <main className="relative flex min-h-0 flex-1 items-center justify-center py-0.5" style={{ perspective: "1000px" }}>
        <AnimatePresence mode="wait">
          {view.currentItem !== null && (
            <motion.div
              key={`${view.currentIndex}-${view.currentItem.id}`}
              initial={{ rotateY: -86, opacity: 0 }}
              animate={{ rotateY: 0, opacity: 1 }}
              exit={{ rotateY: 75, opacity: 0 }}
              transition={{ duration: 0.3 }}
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
        </AnimatePresence>
      </main>

      {error !== null && <p role="alert" className="shrink-0 text-center font-mono text-xs text-crimson">{error}</p>}

      {view.forced !== null ? (
        <div className="flex shrink-0 flex-col gap-1.5">
          <div className="rounded-lg border border-gold bg-surface px-3 py-1 text-center font-mono text-[11px] font-bold uppercase text-gold">
            {view.forced.banner}
          </div>
          <button
            type="button"
            onClick={() => {
              if (view.forced !== null) place(view.forced.bucket);
            }}
            className={`min-h-14 w-full rounded-xl px-4 font-display text-lg font-extrabold uppercase ${
              view.forced.bucket === "keep" ? "bg-emerald text-canvas" : "bg-crimson text-white"
            }`}
          >
            {view.forced.bucket === "keep" ? "Confirm Defend" : "Confirm Attack"}
          </button>
        </div>
      ) : (
        <div className="grid shrink-0 grid-cols-2 gap-2.5">
          <button type="button" onClick={() => place("cut")} className="min-h-14 rounded-xl bg-crimson px-4 font-display text-lg font-extrabold uppercase text-white">
            ATTACK
          </button>
          <button type="button" onClick={() => place("keep")} className="min-h-14 rounded-xl bg-emerald px-4 font-display text-lg font-extrabold uppercase text-canvas">
            DEFEND
          </button>
        </div>
      )}
    </div>
  );
}
