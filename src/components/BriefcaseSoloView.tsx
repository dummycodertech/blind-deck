import { useEffect, useRef, useState } from "react";
import {
  CASES_SCENARIO_MANIFESTS,
  getCaseScenarioManifest,
} from "../data/packs/casesRegistry.ts";
import {
  adaptClassicPackToCaseDeck,
  caseScenarioRoundsToDeck,
} from "../data/packs/classicScenarioAdapter.ts";
import { loadPackWithCards } from "../data/packs/loader.ts";
import { briefcaseEngine, buildBriefcaseRoundReveal } from "../engine/briefcase.ts";
import { sampleBriefcaseDeck } from "../engine/sampler.ts";
import type {
  BriefcaseRoundReveal,
  BriefcaseRoundSample,
  BriefcaseState,
} from "../engine/types.ts";
import { isPackCompatibleWithMode } from "../lib/modes.ts";
import { loadBlueprintPack } from "../lib/packs.ts";
import {
  buildModeUrl,
  generateSeed,
  hasPackVersionMismatch,
  type ModeUrlParams,
} from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import type { PackBasis, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { GameTopBar } from "./game/GameTopBar.tsx";
import {
  PickACaseVault,
  type KeptVaultLockerEntry,
} from "./modes/PickACaseVault.tsx";
import { ResultSharePoster } from "./share/ResultSharePoster.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES
interface BriefcaseSoloViewProps {
  packs: readonly PackIndexEntry[];
  urlParams: ModeUrlParams;
  onNavigateUrl: (url: string, replace?: boolean) => void;
  onHome: () => void;
}

interface ActiveCaseMeta {
  slug: string;
  title: string;
  version: number;
  basis: PackBasis;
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
    urlParams.pack ?? CASES_SCENARIO_MANIFESTS[0]?.id ?? compatPacks[0]?.slug ?? "chaotic-family",
  );
  const [activePack, setActivePack] = useState<ActiveCaseMeta | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [state, setState] = useState<BriefcaseState | null>(null);
  const [pendingReveal, setPendingReveal] = useState<BriefcaseRoundReveal | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startedKeyRef = useRef<string | null>(null);

  async function startRound(
    slug: string,
    seed: string,
    requestedVersion: number | null,
    syncUrl: boolean,
  ) {
    setLoading(true);
    setError(null);
    setPendingReveal(null);
    try {
      let deck: BriefcaseRoundSample[];
      let meta: ActiveCaseMeta;

      const scenario = getCaseScenarioManifest(slug);
      if (scenario !== null) {
        const rounds = await scenario.loadRounds();
        deck = caseScenarioRoundsToDeck(rounds, seed, scenario.id);
        meta = {
          slug: scenario.id,
          title: scenario.name,
          version: 1,
          basis: "taste",
        };
      } else {
        const indexEntry = packs.find((p) => p.slug === slug);
        if (indexEntry?.modeType === "entity_pool") {
          const loaded = await loadPackWithCards(slug);
          if (loaded === null) {
            setError(`Could not load pack "${slug}".`);
            setLoading(false);
            return;
          }
          deck = adaptClassicPackToCaseDeck(loaded, seed);
          meta = {
            slug: loaded.manifest.id,
            title: loaded.manifest.name,
            version: loaded.manifest.version ?? 1,
            basis: "taste",
          };
        } else {
          const pack = await loadBlueprintPack(slug);
          const sampled = sampleBriefcaseDeck(pack, seed);
          if (!sampled.ok) {
            setError(sampled.error.message);
            setLoading(false);
            return;
          }
          deck = sampled.deck;
          meta = {
            slug: pack.slug,
            title: pack.title,
            version: pack.version,
            basis: pack.basis,
          };
        }
      }

      setActivePack(meta);
      setActiveSeed(seed);
      setVersionMismatch(hasPackVersionMismatch(requestedVersion, meta.version));
      setState(briefcaseEngine.init(deck, { basis: meta.basis }));
      setLoading(false);
      playCue("flip", soundEnabled);

      if (syncUrl) {
        startedKeyRef.current = `${meta.slug}|${seed}`;
        onNavigateUrl(buildModeUrl("briefcase", meta.slug, meta.version, seed), true);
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

  function handleOpenCase(caseIndex: number) {
    if (state === null || pendingReveal !== null || state.openedCaseIndex !== null) return;
    const res = briefcaseEngine.reduce(state, { type: "open", caseIndex });
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setError(null);
    playCue("flip", soundEnabled);
    setState(res.state);
  }

  function handleSwapCase(caseIndex: number) {
    if (state === null || pendingReveal !== null || state.openedCaseIndex === null) return;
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
      <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="btn-tactile-sm flex h-10 items-center rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--ink-secondary)]"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#38BDF8]">
              Steel Studio Vault
            </div>
            <h1 className="font-display text-2xl font-extrabold text-[var(--ink-primary)]">
              Pick A Case
            </h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--ink-secondary)]">
          Six closed metallic briefcases each round. Open one, then{" "}
          <strong className="text-[#22C55E]">KEEP IT</strong> or risk one blind{" "}
          <strong className="text-[#F5C438]">SWAP</strong>.
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Pick a Pack
          </h2>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {CASES_SCENARIO_MANIFESTS.map((scenario) => {
              const active = selectedSlug === scenario.id;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  onClick={() => setSelectedSlug(scenario.id)}
                  className={`btn-tactile-sm flex flex-col gap-2 rounded-2xl p-3 text-left ${
                    active
                      ? "border-[var(--ink-primary)] bg-[var(--bg-surface-2)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                  }`}
                >
                  <EntityBadge name={scenario.name} packId={scenario.id} accentColor={active ? "#38BDF8" : undefined} size="sm" />
                  <span className="line-clamp-2 font-display text-sm font-extrabold text-[var(--ink-primary)]">
                    {scenario.name}
                  </span>
                </button>
              );
            })}
            {compatPacks.map((pack) => {
              const active = selectedSlug === pack.slug;
              return (
                <button
                  key={pack.slug}
                  type="button"
                  onClick={() => setSelectedSlug(pack.slug)}
                  className={`btn-tactile-sm flex flex-col gap-2 rounded-2xl p-3 text-left ${
                    active
                      ? "border-[var(--ink-primary)] bg-[var(--bg-surface-2)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                  }`}
                >
                  <EntityBadge name={pack.title} packId={pack.slug} accentColor={active ? "#38BDF8" : undefined} size="sm" />
                  <span className="line-clamp-2 font-display text-sm font-extrabold text-[var(--ink-primary)]">
                    {pack.title}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {error !== null && (
          <p role="alert" className="text-center font-mono text-xs text-[#EF4444]">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={() => void startRound(selectedSlug, generateSeed(), null, true)}
          className="btn-tactile mt-auto min-h-14 w-full rounded-2xl bg-[#38BDF8] px-4 font-display text-base font-extrabold uppercase text-[#121110] disabled:opacity-40"
        >
          {loading ? "Loading Vault..." : "Enter Vault"}
        </button>
      </div>
    );
  }

  const keptLocker: KeptVaultLockerEntry[] = state.rounds.map((r) => ({
    slotId: r.slotId,
    label: r.label,
    name: r.pickedOption.name,
    cost: r.pickedOption.cost,
    image: r.pickedOption.image,
  }));
  const roundLabels = state.deck.map((r) => r.label);

  // >>> STAGGERED ROUND REVEAL
  if (pendingReveal !== null) {
    const isLast = briefcaseEngine.isOver(state);
    const nextRoundLabel = isLast ? null : (state.deck[state.currentIndex]?.label ?? null);
    return (
      <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
        <GameTopBar
          modeLabel="Pick A Case"
          modeColor="#38BDF8"
          packTitle={activePack.title}
          currentIndex={Math.max(1, state.rounds.length)}
          totalCount={state.deck.length}
          progressLabel="ROUND"
          exitLabel="EXIT"
          confirmExit
          onExit={() => setState(null)}
        />
        <PickACaseVault
          packId={activePack.slug}
          roundIndex={Math.max(0, state.rounds.length - 1)}
          totalRounds={state.deck.length}
          currentLabel={pendingReveal.label}
          roundLabels={roundLabels}
          nextRoundLabel={nextRoundLabel}
          cases={[]}
          openedCaseIndex={null}
          keptLocker={keptLocker}
          revealData={pendingReveal}
          showPower={activePack.basis === "objective"}
          onOpenCase={() => {}}
          onSwapCase={() => {}}
          onLockCase={() => {}}
          onNextAfterReveal={() => setPendingReveal(null)}
          isLastReveal={isLast}
        />
      </div>
    );
  }

  const view = briefcaseEngine.view(state, "solo");

  // >>> END SCREEN WITH RESULT SHARE POSTER
  if (view.isOver && view.summary !== null) {
    const shareUrl = buildModeUrl("briefcase", activePack.slug, activePack.version, activeSeed, {
      ...(typeof window !== "undefined" ? { origin: window.location.origin } : {}),
    });

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-5 px-4 pb-10 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="btn-tactile-sm flex h-10 items-center rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--ink-secondary)]"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#38BDF8]">
              Vault Haul
            </div>
            <h1 className="font-display text-xl font-extrabold text-[var(--ink-primary)]">
              {activePack.title}
            </h1>
          </div>
          <SoundToggle />
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[auto_1fr] lg:items-start">
          <ResultSharePoster
            packTitle={activePack.title}
            packId={activePack.slug}
            seed={activeSeed}
            shareUrl={shareUrl}
            subtitle={
              view.summary.totalPower !== null
                ? `COST $${view.summary.totalCost} | POWER ${view.summary.totalPower}`
                : `TOTAL COST $${view.summary.totalCost}`
            }
            model={{ kind: "briefcase", summary: view.summary }}
            onPlayAgain={() => void startRound(activePack.slug, generateSeed(), null, true)}
            playAgainLabel="New Seed"
            onSwitchMode={onHome}
          />

          <div className="flex flex-col gap-2.5">
            {view.summary.rounds.map((round) => {
              const locked = round.cases.find((c) => c.caseIndex === round.lockedCaseIndex);
              return (
                <section
                  key={round.slotId}
                  className="flex items-center gap-3 rounded-2xl border border-[#38BDF8]/30 bg-[#1A1D21] p-3.5 shadow-[0_4px_0_#0A0B0D]"
                >
                  <EntityBadge
                    name={locked?.option.name ?? "?"}
                    packId={activePack.slug}
                    image={locked?.option.image}
                    accentColor="#38BDF8"
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#38BDF8]">
                      <span className="uppercase">{round.label}</span>
                      <span className={round.swappedCaseIndex !== null ? "text-[#F5C438]" : "text-[#22C55E]"}>
                        {round.swappedCaseIndex !== null
                          ? `Swapped #${round.originalCaseIndex + 1} -> #${round.swappedCaseIndex + 1}`
                          : `Kept #${round.originalCaseIndex + 1}`}
                      </span>
                    </div>
                    {locked !== undefined && (
                      <p className="mt-0.5 truncate font-display text-base font-extrabold text-[#F5F0E6]">
                        {locked.option.name}{" "}
                        <span className="font-tabular font-mono text-xs text-[#F5C438]">
                          ${locked.option.cost}
                          {view.summary?.totalPower !== null && locked.option.powerScore !== undefined
                            ? ` | Pwr ${locked.option.powerScore}`
                            : ""}
                        </span>
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // >>> ACTIVE VAULT
  return (
    <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
      <GameTopBar
        modeLabel="Pick A Case"
        modeColor="#38BDF8"
        packTitle={activePack.title}
        currentIndex={view.currentIndex + 1}
        totalCount={view.totalRounds}
        progressLabel="ROUND"
        exitLabel="EXIT"
        confirmExit
        onExit={() => setState(null)}
      />

      {versionMismatch && (
        <div className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold text-[var(--accent-gold)]">
          Pack version differs from link; cases may differ.
        </div>
      )}

      <PickACaseVault
        packId={activePack.slug}
        roundIndex={view.currentIndex}
        totalRounds={view.totalRounds}
        currentLabel={view.currentLabel ?? ""}
        roundLabels={roundLabels}
        cases={view.cases}
        openedCaseIndex={view.openedCaseIndex}
        keptLocker={keptLocker}
        errorMessage={error}
        onOpenCase={handleOpenCase}
        onSwapCase={handleSwapCase}
        onLockCase={handleLock}
      />
    </div>
  );
}
