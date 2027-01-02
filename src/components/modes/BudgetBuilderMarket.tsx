import { useState, type ReactNode } from "react";
import type { BudgetOptionView } from "../../engine/types.ts";
import { EntityBadge } from "../ui/EntityBadge.tsx";

// >>> TYPES
export interface BudgetCompletedLevel {
  slotId: string;
  label: string;
  name: string;
  cost: number;
  image?: string | undefined;
}

export interface BudgetBuilderMarketProps {
  packId: string;
  mission?: string | null | undefined;
  startingBudget: number;
  wallet: number;
  maxAffordable: number;
  currentLevelIndex: number; // 0-based
  totalLevels: number;
  currentLabel: string;
  currentPrompt?: string | null | undefined;
  options: readonly BudgetOptionView[];
  completedLevels?: readonly BudgetCompletedLevel[] | undefined;
  disabled?: boolean | undefined;
  lockedMessage?: string | null | undefined;
  errorMessage?: string | null | undefined;
  roomStrip?: ReactNode;
  onBuy: (optionId: string) => void;
}

// >>> PRICE-TIER COLOR MAP
export function getPriceTagStyle(cost: number): { bg: string; ink: string; label: string } {
  if (cost >= 5) return { bg: "#F5C438", ink: "#161412", label: `$${cost}` };
  if (cost === 4) return { bg: "#A855F7", ink: "#F5F0E6", label: `$${cost}` };
  if (cost === 3) return { bg: "#38BDF8", ink: "#161412", label: `$${cost}` };
  if (cost === 2) return { bg: "#22C55E", ink: "#161412", label: `$${cost}` };
  return { bg: "#A8A095", ink: "#161412", label: `$${cost}` };
}

// >>> COMPONENT
export function BudgetBuilderMarket({
  packId,
  mission = null,
  startingBudget,
  wallet,
  maxAffordable,
  currentLevelIndex,
  totalLevels,
  currentLabel,
  currentPrompt = null,
  options,
  completedLevels = [],
  disabled = false,
  lockedMessage = null,
  errorMessage = null,
  roomStrip,
  onBuy,
}: BudgetBuilderMarketProps) {
  const [hoveredCost, setHoveredCost] = useState<number | null>(null);
  const pipCount = Math.min(Math.max(startingBudget, wallet), 24);
  const remainingLevelsAfterThis = Math.max(0, totalLevels - currentLevelIndex - 1);
  const sortedOptions = [...options].sort((a, b) => a.cost - b.cost);

  return (
    <div
      className="mx-auto flex w-full max-w-4xl min-h-0 flex-1 flex-col gap-2.5 overflow-hidden px-3 pb-3 pt-2 sm:gap-3 sm:px-5 sm:pb-4"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(168, 85, 247, 0.1), transparent 70%)",
      }}
    >
      {roomStrip}

      {mission !== null && mission.length > 0 && (
        <div className="shrink-0 rounded-xl border border-[#A855F7]/30 bg-[#1B1917] px-3 py-2 text-center font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#D8B4FE]">
          MISSION: <span className="text-[#F5F0E6]">{mission}</span>
        </div>
      )}

      {/* >>> STICKY WALLET & 4-LEVEL STEPPER */}
      <section className="flex shrink-0 flex-col gap-2 rounded-2xl border border-[#A855F7]/30 bg-[#1B1917] p-3 shadow-[0_4px_0_#090807]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="font-tabular font-mono text-2xl font-bold leading-none text-[#F5C438] sm:text-3xl">
              ${wallet} LEFT
            </span>
            {hoveredCost !== null ? (
              <span className="font-tabular rounded-md bg-[#EF4444]/20 px-2 py-0.5 font-mono text-xs font-bold text-[#F87171]">
                - ${hoveredCost} =&gt; ${Math.max(0, wallet - hoveredCost)}
              </span>
            ) : (
              <span className="font-tabular font-mono text-[10px] font-bold uppercase text-[#A8A095]">
                MAX NOW: ${maxAffordable}
              </span>
            )}
          </div>

          {remainingLevelsAfterThis > 0 && (
            <span className="rounded-md border border-[#A855F7]/40 bg-[#A855F7]/12 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#D8B4FE]">
              Keep $1 per remaining level ({remainingLevelsAfterThis})
            </span>
          )}
        </div>

        {/* 15 physical mini coin/bar pips */}
        <div className="flex items-center gap-1" aria-label={`Wallet ${wallet} of ${startingBudget} dollars`}>
          {Array.from({ length: pipCount }).map((_, idx) => {
            const available = idx < wallet;
            const willSpend =
              hoveredCost !== null && idx >= Math.max(0, wallet - hoveredCost) && idx < wallet;
            const reserved =
              available && !willSpend && idx < remainingLevelsAfterThis;
            return (
              <span
                key={idx}
                className="h-2.5 flex-1 rounded-[3px] transition-colors"
                style={{
                  backgroundColor: willSpend
                    ? "#EF4444"
                    : reserved
                      ? "#A855F7"
                      : available
                        ? "#F5C438"
                        : "rgba(244,239,230,0.1)",
                }}
              />
            );
          })}
        </div>

        {/* 4-Level breadcrumb stepper */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pt-0.5">
          {Array.from({ length: totalLevels }).map((_, idx) => {
            const done = completedLevels[idx];
            const isCurrent = idx === currentLevelIndex;
            return (
              <div
                key={idx}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[10px] font-bold ${
                  isCurrent
                    ? "border-[#A855F7] bg-[#A855F7]/20 text-[#F5F0E6]"
                    : done !== undefined
                      ? "border-[#22C55E]/40 bg-[#24211E] text-[#A8A095]"
                      : "border-white/10 bg-[#141210] text-[#6E685F]"
                }`}
              >
                <span>LVL {idx + 1}</span>
                {done !== undefined && (
                  <>
                    <EntityBadge name={done.name} packId={packId} image={done.image} size="xs" />
                    <span className="font-tabular text-[#F5C438]">${done.cost}</span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Current shelf heading */}
      <div className="flex shrink-0 items-baseline justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <span className="font-display text-lg font-extrabold tracking-[-0.02em] text-[#F5F0E6]">
            {currentLabel}
          </span>
          {currentPrompt !== null && currentPrompt.length > 0 && (
            <span className="ml-2 hidden font-sans text-xs text-[#A8A095] sm:inline">
              {currentPrompt}
            </span>
          )}
        </div>
        <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-wider text-[#A8A095]">
          {lockedMessage ?? "Tap one pick to buy"}
        </span>
      </div>

      {errorMessage !== null && (
        <p role="alert" className="shrink-0 text-center font-mono text-[11px] text-[#EF4444]">
          {errorMessage}
        </p>
      )}

      {/* >>> MAIN STAGE: PRICE-TIERED DRAFT MARKET SHELF */}
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto py-0.5 sm:grid-cols-2 lg:gap-3">
        {sortedOptions.map((opt) => {
          const tag = getPriceTagStyle(opt.cost);
          const locked = disabled || !opt.affordable;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={locked}
              onMouseEnter={() => {
                if (!locked) setHoveredCost(opt.cost);
              }}
              onMouseLeave={() => setHoveredCost(null)}
              onFocus={() => {
                if (!locked) setHoveredCost(opt.cost);
              }}
              onBlur={() => setHoveredCost(null)}
              onClick={() => onBuy(opt.id)}
              className={`btn-tactile relative flex min-h-[76px] items-center gap-3 overflow-hidden rounded-2xl p-3.5 text-left transition-all ${
                opt.affordable
                  ? "bg-[#1F1C19] text-[#F5F0E6] hover:bg-[#27231F]"
                  : "cursor-not-allowed bg-[#161412] text-[#6E685F] opacity-40"
              }`}
              style={
                opt.affordable
                  ? { borderColor: `${tag.bg}55` }
                  : undefined
              }
            >
              {/* Tilted metal price sticker tag top-right */}
              <span
                className="font-tabular absolute right-2.5 top-2.5 rounded-md px-2.5 py-0.5 font-mono text-sm font-bold shadow-[0_2px_0_rgba(0,0,0,0.55)]"
                style={{
                  backgroundColor: opt.affordable ? tag.bg : "#2A2724",
                  color: opt.affordable ? tag.ink : "#6E685F",
                  transform: "rotate(-2.5deg)",
                }}
              >
                {tag.label}
              </span>

              <EntityBadge
                name={opt.name}
                packId={packId}
                image={opt.image}
                accentColor={opt.affordable ? tag.bg : undefined}
                size="md"
              />

              <div className="min-w-0 flex-1 pr-12">
                <div className="truncate font-display text-base font-extrabold leading-tight sm:text-lg">
                  {opt.name}
                </div>
                {opt.affordable && opt.subtitle !== undefined && opt.subtitle.length > 0 && (
                  <p className="mt-0.5 line-clamp-2 font-sans text-xs text-[#A8A095]">
                    {opt.subtitle}
                  </p>
                )}
                {!opt.affordable && (
                  <span
                    title="Need $1 per left level"
                    className="mt-1 inline-block rounded bg-[#EF4444]/20 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#F87171]"
                  >
                    NEED $1 PER LEFT LEVEL
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </main>
    </div>
  );
}
