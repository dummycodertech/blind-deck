import { useState } from "react";
import { budgetEngine, validateBudgetConfig } from "../engine/budget.ts";
import { sampleBudgetDeck, sampleEntityDeck } from "../engine/sampler.ts";
import { twoBucketEngine } from "../engine/twoBucket.ts";
import {
  KEEP_CUT_CONFIG,
  type BudgetState,
  type TwoBucketState,
} from "../engine/types.ts";
import { generateSeed } from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import type { Pack } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface CustomPackSoloRunnerProps {
  pack: Pack;
  onBack: () => void;
}

// >>> COMPONENT
export function CustomPackSoloRunner({ pack, onBack }: CustomPackSoloRunnerProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const [seed] = useState(() => generateSeed());
  const [error, setError] = useState<string | null>(null);

  const [kcState, setKcState] = useState<TwoBucketState | null>(() => {
    if (pack.modeType !== "entity_pool") return null;
    const sampled = sampleEntityDeck(pack, 10, "keep_cut", seed);
    if (!sampled.ok) return null;
    return twoBucketEngine.init(sampled.deck, {
      ...KEEP_CUT_CONFIG,
      basis: pack.basis,
    });
  });

  const [budState, setBudState] = useState<BudgetState | null>(() => {
    if (pack.modeType !== "slot_blueprint") return null;
    const sampled = sampleBudgetDeck(pack, seed);
    if (!sampled.ok) return null;
    if (validateBudgetConfig(pack.defaultBudget, sampled.deck.length) !== null) return null;
    return budgetEngine.init(sampled.deck, {
      budget: pack.defaultBudget,
      basis: pack.basis,
    });
  });

  // >>> ENTITY POOL (KEEP 5 / CUT 5)
  if (pack.modeType === "entity_pool" && kcState !== null) {
    const view = twoBucketEngine.view(kcState, "solo");
    if (view.isOver && view.summary !== null) {
      return (
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
          <header className="flex items-center justify-between gap-2">
            <button type="button" onClick={onBack} className="min-h-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card">
              &lt; Create
            </button>
            <div className="text-center">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
                {pack.source === "ai_cached" ? "AI made" : "Private Custom Pack"}
              </div>
              <h1 className="font-display text-xl font-extrabold text-card">{pack.title}</h1>
            </div>
            <SoundToggle />
          </header>
          <p className="font-tabular text-center font-mono text-xs text-gold">
            {view.summary.sequence.join(" ")} | SEED {seed}
          </p>
          {[
            { label: "Kept (5)", items: view.summary.kept, tone: "emerald" as const },
            { label: "Missed (5)", items: view.summary.cut, tone: "crimson" as const },
          ].map((group) => (
            <section key={group.label} className="flex flex-col gap-1.5 rounded-2xl border border-zinc-800 bg-surface p-3.5">
              <h2 className={`font-mono text-xs font-bold uppercase ${group.tone === "emerald" ? "text-emerald" : "text-crimson"}`}>{group.label}</h2>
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
        </div>
      );
    }

    const place = (bucket: "keep" | "cut") => {
      const res = twoBucketEngine.reduce(kcState, { type: "place", bucket });
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setError(null);
      playCue(view.forced !== null ? "forced" : "lock", soundEnabled);
      vibrate(18, soundEnabled);
      setKcState(res.state);
    };

    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
        <header className="flex shrink-0 items-center justify-between gap-2">
          <button type="button" onClick={onBack} className="min-h-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card">
            Back
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="truncate font-display text-xs font-bold text-gold">
              {pack.title} ({pack.source === "ai_cached" ? "AI made" : "Custom"})
            </div>
            <div className="font-tabular font-mono text-xs text-zinc-300">CARD {view.currentIndex + 1} / {view.totalItems}</div>
          </div>
          <SoundToggle />
        </header>
        <div className="grid shrink-0 grid-cols-2 gap-2">
          <div className="flex min-h-10 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3 font-mono text-xs font-bold">
            <span className="text-crimson">CUT</span><span className="font-tabular text-card">{view.cutCount}/5</span>
          </div>
          <div className="flex min-h-10 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3 font-mono text-xs font-bold">
            <span className="text-emerald">KEEP</span><span className="font-tabular text-card">{view.keepCount}/5</span>
          </div>
        </div>
        <main className="min-h-0 flex-1 py-1">
          {view.currentItem !== null && (
            <MonogramCard id={view.currentItem.id} name={view.currentItem.name} subtitle={view.currentItem.subtitle} tags={view.currentItem.tags} />
          )}
        </main>
        {error !== null && <p role="alert" className="text-center font-mono text-xs text-crimson">{error}</p>}
        {view.forced !== null ? (
          <button
            type="button"
            onClick={() => {
              if (view.forced !== null) place(view.forced.bucket);
            }}
            className="min-h-14 shrink-0 w-full rounded-xl bg-gold px-4 font-display text-base font-extrabold uppercase text-canvas"
          >
            {view.forced.banner}
          </button>
        ) : (
          <div className="grid shrink-0 grid-cols-2 gap-2.5">
            <button type="button" onClick={() => place("cut")} className="min-h-14 rounded-xl bg-crimson font-display text-lg font-extrabold uppercase text-white">CUT</button>
            <button type="button" onClick={() => place("keep")} className="min-h-14 rounded-xl bg-emerald font-display text-lg font-extrabold uppercase text-canvas">KEEP</button>
          </div>
        )}
      </div>
    );
  }

  // >>> SLOT BLUEPRINT (BUDGET BUILDER)
  if (pack.modeType === "slot_blueprint" && budState !== null) {
    const view = budgetEngine.view(budState, "solo");
    if (view.isOver && view.summary !== null) {
      return (
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
          <header className="flex items-center justify-between gap-2">
            <button type="button" onClick={onBack} className="min-h-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card">
              &lt; Create
            </button>
            <div className="text-center">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
                {pack.source === "ai_cached" ? "AI made" : "Private Custom Pack"}
              </div>
              <h1 className="font-display text-xl font-extrabold text-card">{pack.title}</h1>
            </div>
            <SoundToggle />
          </header>
          <p className="font-tabular text-center font-mono text-xs text-gold">
            Spent ${view.summary.totalSpend}/${view.summary.startingBudget}
            {view.summary.totalPower !== null ? ` | Power ${view.summary.totalPower}` : ""}
          </p>
          {view.summary.picks.map((pick) => (
            <section key={pick.slotId} className="rounded-2xl border border-zinc-800 bg-surface p-3.5">
              <div className="font-mono text-[10px] font-bold uppercase text-gold">{pick.label}</div>
              <div className="font-display text-lg font-extrabold text-card">
                {pick.option.name} (${pick.option.cost}
                {view.summary?.totalPower !== null && pick.option.powerScore !== undefined ? ` | Pwr ${pick.option.powerScore}` : ""})
              </div>
            </section>
          ))}
        </div>
      );
    }

    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
        <header className="flex shrink-0 items-center justify-between gap-2">
          <button type="button" onClick={onBack} className="min-h-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card">
            Back
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="truncate font-display text-xs font-bold text-gold">
              {pack.title} ({pack.source === "ai_cached" ? "AI made" : "Custom"})
            </div>
            <div className="font-tabular font-mono text-xs text-zinc-300">LEVEL {view.currentIndex + 1} / {view.totalLevels}: {view.currentLabel}</div>
          </div>
          <SoundToggle />
        </header>
        <div className="grid shrink-0 grid-cols-2 gap-2">
          <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-1 font-mono text-sm font-bold text-emerald">Wallet ${view.wallet}</div>
          <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-1 font-mono text-sm font-bold text-gold">Max ${view.maxAffordable}</div>
        </div>
        <main className="flex min-h-0 flex-1 flex-col gap-2">
          {view.options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={!opt.affordable}
              onClick={() => {
                const res = budgetEngine.reduce(budState, { type: "buy", optionId: opt.id });
                if (res.ok) {
                  playCue("lock", soundEnabled);
                  setBudState(res.state);
                }
              }}
              className={`flex min-h-14 flex-1 items-center justify-between rounded-2xl border px-3.5 text-left ${
                opt.affordable ? "border-zinc-700 bg-card text-[#151515]" : "border-zinc-800 bg-surface text-zinc-500 opacity-60"
              }`}
            >
              <div>
                <div className="font-display text-base font-extrabold">{opt.name}</div>
                {opt.disabledLabel !== null && <div className="font-mono text-[10px] font-bold text-crimson">{opt.disabledLabel}</div>}
              </div>
              <span className="font-tabular rounded-xl bg-canvas px-3 py-2 font-mono text-sm font-bold text-gold">${opt.cost}</span>
            </button>
          ))}
        </main>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="font-mono text-xs text-crimson">Could not sample custom pack deck.</p>
      <button type="button" onClick={onBack} className="min-h-12 rounded-xl bg-accent px-6 font-display text-sm font-bold text-canvas">
        Back to Creator
      </button>
    </div>
  );
}
