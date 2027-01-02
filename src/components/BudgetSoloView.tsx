import { useEffect, useRef, useState } from "react";
import {
  BUDGET_SCENARIO_MANIFESTS,
  getBudgetScenarioManifest,
} from "../data/packs/budgetRegistry.ts";
import {
  adaptClassicPackToBudgetDeck,
  budgetScenarioLevelsToDeck,
  getBudgetMissionVerdict,
} from "../data/packs/classicScenarioAdapter.ts";
import { loadPackWithCards } from "../data/packs/loader.ts";
import { budgetEngine, validateBudgetConfig } from "../engine/budget.ts";
import { sampleBudgetDeck } from "../engine/sampler.ts";
import type { BudgetSlotSample, BudgetState } from "../engine/types.ts";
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
  BudgetBuilderMarket,
  getPriceTagStyle,
  type BudgetCompletedLevel,
} from "./modes/BudgetBuilderMarket.tsx";
import { ResultSharePoster } from "./share/ResultSharePoster.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES
interface BudgetSoloViewProps {
  packs: readonly PackIndexEntry[];
  urlParams: ModeUrlParams;
  onNavigateUrl: (url: string, replace?: boolean) => void;
  onHome: () => void;
}

interface ActiveBudgetMeta {
  slug: string;
  title: string;
  mission: string | null;
  version: number;
  basis: PackBasis;
  defaultBudget: number;
  prompts: readonly string[];
}

// >>> COMPONENT
export function BudgetSoloView({
  packs,
  urlParams,
  onNavigateUrl,
  onHome,
}: BudgetSoloViewProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const compatPacks = packs.filter((p) => isPackCompatibleWithMode(p, "budget"));

  const [selectedSlug, setSelectedSlug] = useState(
    urlParams.pack ?? BUDGET_SCENARIO_MANIFESTS[0]?.id ?? compatPacks[0]?.slug ?? "defeat-voldemort",
  );
  const [activePack, setActivePack] = useState<ActiveBudgetMeta | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [state, setState] = useState<BudgetState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startedKeyRef = useRef<string | null>(null);

  async function startRound(
    slug: string,
    seed: string,
    requestedBudget: number | null,
    requestedVersion: number | null,
    syncUrl: boolean,
  ) {
    setLoading(true);
    setError(null);
    try {
      let deck: BudgetSlotSample[];
      let meta: ActiveBudgetMeta;

      const scenario = getBudgetScenarioManifest(slug);
      if (scenario !== null) {
        const levels = await scenario.loadLevels();
        deck = budgetScenarioLevelsToDeck(levels);
        meta = {
          slug: scenario.id,
          title: scenario.name,
          mission: scenario.mission,
          version: 1,
          basis: "objective",
          defaultBudget: scenario.defaultWallet,
          prompts: levels.map((lvl) => lvl.prompt),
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
          deck = adaptClassicPackToBudgetDeck(loaded, seed);
          meta = {
            slug: loaded.manifest.id,
            title: loaded.manifest.name,
            mission: loaded.manifest.shortHook,
            version: loaded.manifest.version ?? 1,
            basis: "objective",
            defaultBudget: 15,
            prompts: [
              "Build around your main anchor.",
              "Lock in a reliable co-star.",
              "Add upside or a value steal.",
              "Close the roster with what is left.",
            ],
          };
        } else {
          const pack = await loadBlueprintPack(slug);
          const sampled = sampleBudgetDeck(pack, seed);
          if (!sampled.ok) {
            setError(sampled.error.message);
            setLoading(false);
            return;
          }
          deck = sampled.deck;
          meta = {
            slug: pack.slug,
            title: pack.title,
            mission: null,
            version: pack.version,
            basis: pack.basis,
            defaultBudget: pack.defaultBudget,
            prompts: [],
          };
        }
      }

      const wallet = requestedBudget ?? meta.defaultBudget;
      const err = validateBudgetConfig(wallet, deck.length);
      if (err !== null) {
        setError(err.message);
        setLoading(false);
        return;
      }
      setActivePack(meta);
      setActiveSeed(seed);
      setVersionMismatch(hasPackVersionMismatch(requestedVersion, meta.version));
      setState(budgetEngine.init(deck, { budget: wallet, basis: meta.basis }));
      setLoading(false);
      playCue("flip", soundEnabled);

      if (syncUrl) {
        startedKeyRef.current = `${meta.slug}|${seed}|${wallet}`;
        onNavigateUrl(
          buildModeUrl("budget", meta.slug, meta.version, seed, { budget: wallet }),
          true,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load pack.");
      setLoading(false);
    }
  }

  useEffect(() => {
    if (urlParams.pack === null || urlParams.seed === null) return;
    const key = `${urlParams.pack}|${urlParams.seed}|${urlParams.budget ?? ""}`;
    if (startedKeyRef.current === key) return;
    startedKeyRef.current = key;
    void startRound(
      urlParams.pack,
      urlParams.seed,
      urlParams.budget,
      urlParams.version,
      false,
    );
  }, [urlParams]);

  function handleBuy(optionId: string) {
    if (state === null) return;
    const res = budgetEngine.reduce(state, { type: "buy", optionId });
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setError(null);
    playCue("lock", soundEnabled);
    vibrate(18, soundEnabled);
    setState(res.state);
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
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#A855F7]">
              Draft Market Shelf
            </div>
            <h1 className="font-display text-2xl font-extrabold text-[var(--ink-primary)]">
              Budget Builder
            </h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--ink-secondary)]">
          Four blind levels. Options priced <strong className="text-[#F5C438]">$1-$5</strong>. Always keep <strong className="text-[#A855F7]">$1 per remaining level</strong>.
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Pick a Pack
          </h2>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {BUDGET_SCENARIO_MANIFESTS.map((scenario) => {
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
                  <EntityBadge name={scenario.name} packId={scenario.id} accentColor={active ? "#A855F7" : undefined} size="sm" />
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
                  <EntityBadge name={pack.title} packId={pack.slug} accentColor={active ? "#A855F7" : undefined} size="sm" />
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
          onClick={() => void startRound(selectedSlug, generateSeed(), urlParams.budget, null, true)}
          className="btn-tactile mt-auto min-h-14 w-full rounded-2xl bg-[#A855F7] px-4 font-display text-base font-extrabold uppercase text-[#F5F0E6] disabled:opacity-40"
        >
          {loading ? "Loading Market..." : "Open Market"}
        </button>
      </div>
    );
  }

  const view = budgetEngine.view(state, "solo");

  // >>> RESULTS WITH RESULT SHARE POSTER
  if (view.isOver && view.summary !== null) {
    const shareUrl = buildModeUrl("budget", activePack.slug, activePack.version, activeSeed, {
      budget: view.summary.startingBudget,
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
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#A855F7]">
              Final Build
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
                ? `SPENT $${view.summary.totalSpend}/$${view.summary.startingBudget} | POWER ${view.summary.totalPower}`
                : `SPENT $${view.summary.totalSpend}/$${view.summary.startingBudget}`
            }
            model={{ kind: "budget", summary: view.summary }}
            onPlayAgain={() =>
              void startRound(
                activePack.slug,
                generateSeed(),
                view.summary?.startingBudget ?? null,
                null,
                true,
              )
            }
            playAgainLabel="New Seed"
            onSwitchMode={onHome}
          />

          <div className="flex flex-col gap-2.5">
            {view.summary.totalPower !== null && (() => {
              const verdict = getBudgetMissionVerdict(view.summary.totalPower);
              return (
                <div
                  className="flex items-center justify-between rounded-2xl border bg-[#1B1917] px-4 py-3 font-mono text-xs font-bold uppercase"
                  style={{ borderColor: `${verdict.accent}55` }}
                >
                  <span style={{ color: verdict.accent }}>{verdict.label}</span>
                  <span className="text-[#F5F0E6]">Power {view.summary.totalPower}</span>
                </div>
              );
            })()}
            {view.summary.picks.map((pick) => {
              const isCheapest = view.summary?.cheapestPickIds.includes(pick.option.id) ?? false;
              const isSteal = view.summary?.valueStealIds.includes(pick.option.id) ?? false;
              const tag = getPriceTagStyle(pick.option.cost);
              return (
                <section
                  key={pick.slotId}
                  className="card-deal-in flex items-center gap-3 rounded-2xl border border-white/12 bg-[#1F1C19] p-3.5 shadow-[0_4px_0_#090807]"
                >
                  <EntityBadge
                    name={pick.option.name}
                    packId={activePack.slug}
                    image={pick.option.image}
                    accentColor={tag.bg}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-bold">
                      <span className="uppercase text-[#C084FC]">{pick.label}</span>
                      {isCheapest && (
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[#D4CFC7]">
                          Cheapest
                        </span>
                      )}
                      {isSteal && (
                        <span className="rounded bg-[#22C55E] px-1.5 py-0.5 text-[#161412]">
                          Value Steal
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate font-display text-base font-extrabold text-[#F5F0E6]">
                      {pick.option.name}
                    </div>
                    {pick.option.subtitle !== undefined && (
                      <p className="truncate font-sans text-xs text-[#A8A095]">
                        {pick.option.subtitle}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className="font-tabular rounded-md px-2 py-0.5 font-mono text-xs font-bold"
                      style={{ backgroundColor: tag.bg, color: tag.ink }}
                    >
                      ${pick.option.cost}
                    </span>
                    {view.summary?.totalPower !== null && pick.option.powerScore !== undefined && (
                      <span className="font-tabular font-mono text-[10px] font-bold text-[#22C55E]">
                        Pwr {pick.option.powerScore}
                      </span>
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

  const completedLevels: BudgetCompletedLevel[] = state.picks.map((pick) => ({
    slotId: pick.slotId,
    label: pick.label,
    name: pick.option.name,
    cost: pick.option.cost,
  }));

  // >>> ACTIVE MARKET SHELF
  return (
    <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
      <GameTopBar
        modeLabel="Budget Builder"
        modeColor="#A855F7"
        packTitle={activePack.title}
        currentIndex={view.currentIndex + 1}
        totalCount={view.totalLevels}
        progressLabel="LEVEL"
        exitLabel="EXIT"
        confirmExit
        onExit={() => setState(null)}
      />

      {versionMismatch && (
        <div className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold text-[var(--accent-gold)]">
          Pack version differs from link; slots may differ.
        </div>
      )}

      <BudgetBuilderMarket
        packId={activePack.slug}
        mission={activePack.mission}
        startingBudget={state.config.budget}
        wallet={view.wallet}
        maxAffordable={view.maxAffordable}
        currentLevelIndex={view.currentIndex}
        totalLevels={view.totalLevels}
        currentLabel={view.currentLabel ?? ""}
        currentPrompt={activePack.prompts[view.currentIndex] ?? null}
        options={view.options}
        completedLevels={completedLevels}
        errorMessage={error}
        onBuy={handleBuy}
      />
    </div>
  );
}
