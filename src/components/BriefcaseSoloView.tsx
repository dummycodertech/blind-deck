import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { briefcaseEngine, buildBriefcaseRoundReveal } from "../engine/briefcase.ts";
import { sampleBriefcaseDeck } from "../engine/sampler.ts";
import type { BriefcaseRoundReveal, BriefcaseState } from "../engine/types.ts";
import { isPackCompatibleWithMode } from "../lib/modes.ts";
import { loadBlueprintPack } from "../lib/packs.ts";
import {
  buildModeUrl,
  generateSeed,
  hasPackVersionMismatch,
  type ModeUrlParams,
} from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import type { PackIndexEntry, SlotBlueprintPack } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { ModeShareCardModal } from "./ModeShareCardModal.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface BriefcaseSoloViewProps {
  packs: readonly PackIndexEntry[];
  urlParams: ModeUrlParams;
  onNavigateUrl: (url: string, replace?: boolean) => void;
  onHome: () => void;
}

// >>> COMPONENT
export function BriefcaseSoloView({
  packs,
  urlParams,
  onNavigateUrl,
  onHome,
}: BriefcaseSoloViewProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const compatPacks = packs.filter((p) => isPackCompatibleWithMode(p, "briefcase"));

  const [selectedSlug, setSelectedSlug] = useState(
    urlParams.pack ?? compatPacks[0]?.slug ?? "build-gta-vii",
  );
  const [activePack, setActivePack] = useState<SlotBlueprintPack | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [state, setState] = useState<BriefcaseState | null>(null);
  const [pendingReveal, setPendingReveal] = useState<BriefcaseRoundReveal | null>(null);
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
    setPendingReveal(null);
    try {
      const pack = await loadBlueprintPack(slug);
      const sampled = sampleBriefcaseDeck(pack, seed);
      if (!sampled.ok) {
        setError(sampled.error.message);
        setLoading(false);
        return;
      }
      setActivePack(pack);
      setActiveSeed(seed);
      setVersionMismatch(hasPackVersionMismatch(requestedVersion, pack.version));
      setState(briefcaseEngine.init(sampled.deck, { basis: pack.basis }));
      setLoading(false);
      playCue("flip", soundEnabled);

      if (syncUrl) {
        startedKeyRef.current = `${pack.slug}|${seed}`;
        onNavigateUrl(buildModeUrl("briefcase", pack.slug, pack.version, seed), true);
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

  function handleCaseTap(caseIndex: number) {
    if (state === null || pendingReveal !== null) return;
    if (state.openedCaseIndex === null) {
      const res = briefcaseEngine.reduce(state, { type: "open", caseIndex });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setError(null);
      playCue("flip", soundEnabled);
      setState(res.state);
      return;
    }

    if (caseIndex === state.openedCaseIndex) return;
    const roundIdx = state.currentIndex;
    const res = briefcaseEngine.reduce(state, { type: "swap", caseIndex });
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setError(null);
    playCue("lock", soundEnabled);
    vibrate(20, soundEnabled);
    setState(res.state);
    setPendingReveal(buildBriefcaseRoundReveal(res.state, roundIdx));
  }

  function handleLock() {
    if (state === null || pendingReveal !== null) return;
    const roundIdx = state.currentIndex;
    const res = briefcaseEngine.reduce(state, { type: "lock" });
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setError(null);
    playCue("lock", soundEnabled);
    vibrate(18, soundEnabled);
    setState(res.state);
    setPendingReveal(buildBriefcaseRoundReveal(res.state, roundIdx));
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
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">Solo Blueprint</div>
            <h1 className="font-display text-xl font-extrabold text-card">Pick A Case</h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4 text-sm text-zinc-400">
          Six closed cases each round. Open one, then <strong className="text-emerald">LOCK IT</strong> or risk one blind <strong className="text-accent">SWAP</strong>.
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
                <span className="font-mono text-[10px] uppercase">{selectedSlug === pack.slug ? "Selected" : pack.basis}</span>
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
          {loading ? "Loading Cases..." : "Start Game"}
        </button>
      </div>
    );
  }

  // >>> STAGGERED ROUND REVEAL
  if (pendingReveal !== null) {
    const isLast = briefcaseEngine.isOver(state);
    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
        <header className="flex shrink-0 items-center justify-between gap-2">
          <button type="button" onClick={() => setState(null)} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card">
            Quit
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">All 6 Revealed</div>
            <div className="font-display text-sm font-extrabold text-card">{pendingReveal.label}</div>
          </div>
          <SoundToggle />
        </header>

        <main className="grid min-h-0 flex-1 grid-cols-2 gap-2 py-1">
          {pendingReveal.cases.map((c, idx) => {
            const isLocked = c.caseIndex === pendingReveal.lockedCaseIndex;
            const isOriginal = c.relation === "original";
            const isSwapped = c.relation === "swapped";
            return (
              <motion.div
                key={c.caseIndex}
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: idx * 0.12, duration: 0.25 }}
                className={`flex flex-col justify-between rounded-xl border p-2.5 ${
                  isLocked
                    ? "border-emerald bg-card text-[#151515]"
                    : isOriginal
                      ? "border-gold bg-surface text-card"
                      : "border-zinc-800 bg-surface text-zinc-400"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[10px] font-bold">
                  <span>CASE {c.caseNumber}</span>
                  <span>
                    {isSwapped ? "SWAPPED IN" : isOriginal ? (pendingReveal.swappedCaseIndex !== null ? "ORIGINAL" : "LOCKED") : "MISSED"}
                  </span>
                </div>
                <div className="font-display text-sm font-extrabold leading-tight">
                  {c.option.name}
                </div>
                <div className="font-tabular font-mono text-[10px]">
                  Cost ${c.option.cost}
                  {activePack.basis === "objective" && c.option.powerScore !== undefined
                    ? ` | Pwr ${c.option.powerScore}`
                    : ""}
                </div>
              </motion.div>
            );
          })}
        </main>

        <button
          type="button"
          onClick={() => setPendingReveal(null)}
          className="min-h-14 shrink-0 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase text-canvas"
        >
          {isLast ? "Show Results" : "Next Round"}
        </button>
      </div>
    );
  }

  const view = briefcaseEngine.view(state, "solo");

  // >>> END SCREEN
  if (view.isOver && view.summary !== null) {
    const shareUrl = buildModeUrl("briefcase", activePack.slug, activePack.version, activeSeed, {
      ...(typeof window !== "undefined" ? { origin: window.location.origin } : {}),
    });

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button type="button" onClick={onHome} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card">
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">Pick A Case</div>
            <h1 className="font-display text-xl font-extrabold text-card">{activePack.title}</h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-gold bg-surface p-4 text-center">
          <p className="font-tabular font-mono text-xs text-gold">
            SEED {activeSeed}  |  COST ${view.summary.totalCost}
            {view.summary.totalPower !== null ? `  |  POWER ${view.summary.totalPower}` : ""}
          </p>
          {view.summary.basis === "taste" && (
            <p className="mt-1.5 text-[11px] text-zinc-400">
              Taste pack: case costs are the deck&apos;s opinion, not fact.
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

        <main className="flex flex-col gap-2">
          {view.summary.rounds.map((round) => {
            const locked = round.cases.find((c) => c.caseIndex === round.lockedCaseIndex);
            return (
              <section key={round.slotId} className="rounded-2xl border border-zinc-800 bg-surface p-3.5">
                <div className="flex items-center justify-between font-mono text-xs font-bold text-gold">
                  <span>{round.label}</span>
                  <span>
                    {round.swappedCaseIndex !== null
                      ? `Swapped #${round.originalCaseIndex + 1} -> #${round.swappedCaseIndex + 1}`
                      : `Kept #${round.originalCaseIndex + 1}`}
                  </span>
                </div>
                {locked !== undefined && (
                  <p className="mt-1 font-display text-lg font-extrabold text-card">
                    {locked.option.name}
                    <span className="font-tabular ml-2 font-mono text-xs text-emerald">
                      ${locked.option.cost}
                      {view.summary?.totalPower !== null && locked.option.powerScore !== undefined
                        ? ` | Pwr ${locked.option.powerScore}`
                        : ""}
                    </span>
                  </p>
                )}
              </section>
            );
          })}
        </main>

        {shareOpen && (
          <ModeShareCardModal
            data={{
              modeLabel: "Pick A Case",
              packTitle: activePack.title,
              basis: view.summary.basis,
              seed: activeSeed,
              shareUrl,
              headline:
                view.summary.totalPower !== null
                  ? `Cost $${view.summary.totalCost} | Power ${view.summary.totalPower}`
                  : `Total cost: $${view.summary.totalCost}`,
              sections: view.summary.rounds.map((r) => {
                const picked = r.cases.find((c) => c.caseIndex === r.lockedCaseIndex);
                return {
                  heading: r.label,
                  accent: picked?.option.sabotage === true ? "crimson" : "gold",
                  lines: picked !== undefined ? [`${picked.option.name} ($${picked.option.cost})`] : [],
                };
              }),
            }}
            onClose={() => setShareOpen(false)}
          />
        )}
      </div>
    );
  }

  // >>> ACTIVE DECISION (NO-SCROLL 360x640)
  const openedCase =
    view.openedCaseIndex !== null
      ? view.cases.find((c) => c.caseIndex === view.openedCaseIndex) ?? null
      : null;

  return (
    <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
      <header className="flex shrink-0 items-center justify-between gap-2">
        <button type="button" onClick={() => setState(null)} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card">
          Quit
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-xs font-bold text-zinc-300">{activePack.title}</div>
          <div className="font-tabular font-mono text-xs font-bold text-gold">
            ROUND {view.currentIndex + 1} / {view.totalRounds}: {view.currentLabel}
          </div>
        </div>
        <SoundToggle />
      </header>

      {versionMismatch && (
        <div className="shrink-0 rounded-lg border border-gold/60 bg-surface px-3 py-1 text-center font-mono text-[10px] font-bold text-gold">
          Pack version differs from link; cases may differ.
        </div>
      )}

      <div className="shrink-0 rounded-xl border border-zinc-800 bg-surface px-3 py-2 text-center font-mono text-xs text-zinc-300">
        {openedCase === null
          ? "Tap one closed case to open it"
          : `Case ${openedCase.caseNumber} open — LOCK IT, or tap another case to SWAP`}
      </div>

      <main className="grid min-h-0 flex-1 grid-cols-2 gap-2 py-1">
        {view.cases.map((c) => {
          const isOpen = c.status === "opened";
          return (
            <button
              key={c.caseIndex}
              type="button"
              disabled={isOpen}
              onClick={() => handleCaseTap(c.caseIndex)}
              className={`flex flex-col items-center justify-center rounded-2xl border p-3 text-center transition-colors ${
                isOpen
                  ? "border-gold bg-card text-[#151515]"
                  : "border-zinc-700 bg-surface text-card hover:border-accent"
              }`}
            >
              <span className="font-tabular font-mono text-[11px] font-bold uppercase text-gold">
                {isOpen ? `OPEN #${c.caseNumber}` : `CASE ${c.caseNumber}`}
              </span>
              {isOpen && c.item !== null ? (
                <>
                  <span className="mt-1 font-display text-base font-extrabold leading-tight">
                    {c.item.name}
                  </span>
                  {c.item.subtitle !== undefined && (
                    <span className="mt-0.5 text-[11px] text-zinc-600">{c.item.subtitle}</span>
                  )}
                </>
              ) : (
                <span className="mt-1 font-mono text-[10px] uppercase text-zinc-500">
                  {openedCase !== null ? "Tap to Swap" : "Tap to Open"}
                </span>
              )}
            </button>
          );
        })}
      </main>

      {error !== null && <p role="alert" className="shrink-0 text-center font-mono text-xs text-crimson">{error}</p>}

      {openedCase !== null && (
        <button
          type="button"
          onClick={handleLock}
          className="min-h-14 shrink-0 w-full rounded-xl bg-emerald px-4 font-display text-lg font-extrabold uppercase text-canvas"
        >
          Lock Case {openedCase.caseNumber}
        </button>
      )}
    </div>
  );
}
