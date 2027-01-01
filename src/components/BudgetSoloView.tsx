import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { budgetEngine, validateBudgetConfig } from "../engine/budget.ts";
import { sampleBudgetDeck } from "../engine/sampler.ts";
import type { BudgetState } from "../engine/types.ts";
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
interface BudgetSoloViewProps {
  packs: readonly PackIndexEntry[];
  urlParams: ModeUrlParams;
  onNavigateUrl: (url: string, replace?: boolean) => void;
  onHome: () => void;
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
    urlParams.pack ?? compatPacks[0]?.slug ?? "defeat-the-avengers",
  );
  const [activePack, setActivePack] = useState<SlotBlueprintPack | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [state, setState] = useState<BudgetState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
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
    setShareOpen(false);
    try {
      const pack = await loadBlueprintPack(slug);
      const sampled = sampleBudgetDeck(pack, seed);
      if (!sampled.ok) {
        setError(sampled.error.message);
        setLoading(false);
        return;
      }
      const wallet = requestedBudget ?? pack.defaultBudget;
      const err = validateBudgetConfig(wallet, sampled.deck.length);
      if (err !== null) {
        setError(err.message);
        setLoading(false);
        return;
      }
      setActivePack(pack);
      setActiveSeed(seed);
      setVersionMismatch(hasPackVersionMismatch(requestedVersion, pack.version));
      setState(budgetEngine.init(sampled.deck, { budget: wallet, basis: pack.basis }));
      setLoading(false);
      playCue("flip", soundEnabled);

      if (syncUrl) {
        startedKeyRef.current = `${pack.slug}|${seed}|${wallet}`;
        onNavigateUrl(
          buildModeUrl("budget", pack.slug, pack.version, seed, { budget: wallet }),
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
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button type="button" onClick={onHome} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card">
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">Solo Blueprint</div>
            <h1 className="font-display text-xl font-extrabold text-card">Budget Builder</h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4 text-sm text-zinc-400">
          Four blind levels. Five options priced <strong className="text-gold">$1-$5</strong>. Always keep <strong className="text-emerald">$1 per remaining level</strong>.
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
          onClick={() => void startRound(selectedSlug, generateSeed(), urlParams.budget, null, true)}
          className="mt-auto min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase text-canvas disabled:opacity-40"
        >
          {loading ? "Loading Levels..." : "Start Game"}
        </button>
      </div>
    );
  }

  const view = budgetEngine.view(state, "solo");

  // >>> RESULTS
  if (view.isOver && view.summary !== null) {
    const shareUrl = buildModeUrl("budget", activePack.slug, activePack.version, activeSeed, {
      budget: view.summary.startingBudget,
      ...(typeof window !== "undefined" ? { origin: window.location.origin } : {}),
    });

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button type="button" onClick={onHome} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card">
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">Budget Builder</div>
            <h1 className="font-display text-xl font-extrabold text-card">{activePack.title}</h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-gold bg-surface p-4 text-center">
          <p className="font-tabular font-mono text-xs text-gold">
            SPENT ${view.summary.totalSpend} / ${view.summary.startingBudget}
            {view.summary.totalPower !== null ? `  |  POWER ${view.summary.totalPower}` : ""}
          </p>
          {view.summary.basis === "taste" && (
            <p className="mt-1.5 text-[11px] text-zinc-400">
              Taste pack: prices are the deck&apos;s opinion, not fact.
            </p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setShareOpen(true)} className="min-h-12 rounded-xl bg-accent px-3 font-display text-sm font-extrabold uppercase text-canvas">
              Share Card
            </button>
            <button type="button" onClick={() => void startRound(activePack.slug, generateSeed(), view.summary?.startingBudget ?? null, null, true)} className="min-h-12 rounded-xl bg-gold px-3 font-display text-sm font-bold text-canvas">
              New Seed
            </button>
          </div>
        </section>

        <main className="flex flex-col gap-2">
          {view.summary.picks.map((pick) => {
            const isCheapest = view.summary?.cheapestPickIds.includes(pick.option.id) ?? false;
            const isSteal = view.summary?.valueStealIds.includes(pick.option.id) ?? false;
            return (
              <section key={pick.slotId} className="rounded-2xl border border-zinc-800 bg-surface p-3.5">
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold">
                  <span className="uppercase text-gold">{pick.label}</span>
                  <div className="flex gap-1.5">
                    {isCheapest && <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">Cheapest picks</span>}
                    {isSteal && <span className="rounded bg-emerald px-1.5 py-0.5 text-canvas">Value steal</span>}
                  </div>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="font-display text-lg font-extrabold text-card">{pick.option.name}</span>
                  <span className="font-tabular font-mono text-sm font-bold text-gold">
                    ${pick.option.cost}
                    {view.summary?.totalPower !== null && pick.option.powerScore !== undefined
                      ? ` | Pwr ${pick.option.powerScore}`
                      : ""}
                  </span>
                </div>
                {pick.option.subtitle !== undefined && (
                  <p className="text-xs text-zinc-400">{pick.option.subtitle}</p>
                )}
              </section>
            );
          })}
        </main>

        {shareOpen && (
          <ModeShareCardModal
            data={{
              modeLabel: "Budget Builder",
              packTitle: activePack.title,
              basis: view.summary.basis,
              seed: activeSeed,
              shareUrl,
              headline:
                view.summary.totalPower !== null
                  ? `Spent $${view.summary.totalSpend}/${view.summary.startingBudget} | Power ${view.summary.totalPower}`
                  : `Spent $${view.summary.totalSpend}/${view.summary.startingBudget}`,
              sections: view.summary.picks.map((p) => ({
                heading: p.label,
                accent: view.summary?.valueStealIds.includes(p.option.id) ? "emerald" : "gold",
                lines: [`${p.option.name} ($${p.option.cost})`],
              })),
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
            LEVEL {view.currentIndex + 1} / {view.totalLevels}: {view.currentLabel}
          </div>
        </div>
        <SoundToggle />
      </header>

      {versionMismatch && (
        <div className="shrink-0 rounded-lg border border-gold/60 bg-surface px-3 py-1 text-center font-mono text-[10px] font-bold text-gold">
          Pack version differs from link; slots may differ.
        </div>
      )}

      <div className="grid shrink-0 grid-cols-2 gap-2">
        <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-1.5">
          <span className="font-mono text-[10px] uppercase text-zinc-400">Wallet</span>
          <div className="font-tabular font-mono text-xl font-bold text-emerald">${view.wallet}</div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-1.5">
          <span className="font-mono text-[10px] uppercase text-zinc-400">Max This Level</span>
          <div className="font-tabular font-mono text-xl font-bold text-gold">${view.maxAffordable}</div>
        </div>
      </div>

      {error !== null && <p role="alert" className="shrink-0 text-center font-mono text-xs text-crimson">{error}</p>}

      <main className="flex min-h-0 flex-1 flex-col gap-2 py-0.5">
        {view.options.map((opt, idx) => (
          <motion.button
            key={opt.id}
            type="button"
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: idx * 0.05, duration: 0.2 }}
            disabled={!opt.affordable}
            onClick={() => handleBuy(opt.id)}
            className={`flex min-h-14 flex-1 items-center justify-between gap-2 rounded-2xl border px-3.5 text-left ${
              opt.affordable
                ? "border-zinc-700 bg-card text-[#151515] hover:border-accent"
                : "border-zinc-800 bg-surface text-zinc-500 opacity-60"
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-base font-extrabold leading-tight">
                {opt.name}
              </div>
              {opt.affordable && opt.subtitle !== undefined ? (
                <div className="truncate text-[11px] text-zinc-600">{opt.subtitle}</div>
              ) : opt.disabledLabel !== null ? (
                <div className="font-mono text-[10px] font-bold uppercase text-crimson">
                  {opt.disabledLabel}
                </div>
              ) : null}
            </div>
            <span
              className={`font-tabular shrink-0 rounded-xl px-3 py-2 font-mono text-sm font-bold ${
                opt.affordable ? "bg-canvas text-gold" : "bg-zinc-900 text-zinc-500"
              }`}
            >
              ${opt.cost}
            </span>
          </motion.button>
        ))}
      </main>
    </div>
  );
}
