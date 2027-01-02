import type { ReactNode } from "react";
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

// >>> PRICE-TIER COLOR MAP (KEPT EXPORTED FOR RESULT VIEWS)
export function getPriceTagStyle(cost: number): { bg: string; ink: string; label: string } {
  if (cost >= 5) return { bg: "#F5C438", ink: "#161412", label: `$${cost}` };
  if (cost === 4) return { bg: "#A855F7", ink: "#F5F0E6", label: `$${cost}` };
  if (cost === 3) return { bg: "#38BDF8", ink: "#161412", label: `$${cost}` };
  if (cost === 2) return { bg: "#22C55E", ink: "#161412", label: `$${cost}` };
  return { bg: "#A8A095", ink: "#161412", label: `$${cost}` };
}

function getPriceTextColor(cost: number): string {
  if (cost >= 5) return "#F5C438";
  if (cost === 4) return "#C084FC";
  if (cost === 3) return "#38BDF8";
  if (cost === 2) return "#4ADE80";
  return "#A8A095";
}

// >>> COMPONENT
export function BudgetBuilderMarket({
  packId,
  mission = null,
  wallet,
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
  const remainingLevelsAfterThis = Math.max(0, totalLevels - currentLevelIndex - 1);
  // Single-column ranked list sorted $5 down to $1.
  const sortedOptions = [...options].sort((a, b) => b.cost - a.cost);

  return (
    <div className="mx-auto flex w-full max-w-3xl min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pb-4 pt-2 sm:px-5 sm:pt-3">
      {roomStrip}

      {/* >>> SIMPLIFIED HEADER: MISSION + 4-STEP CATEGORY INDICATOR + $X LEFT */}
      <section className="flex shrink-0 flex-col gap-2.5 rounded-2xl border border-white/10 bg-[#1B1917] px-4 py-3">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            {mission !== null && mission.length > 0 ? (
              <h1 className="font-display text-lg font-extrabold leading-snug tracking-[-0.02em] text-[#F5F0E6] sm:text-xl">
                {mission}
              </h1>
            ) : (
              <h1 className="font-display text-lg font-extrabold leading-snug tracking-[-0.02em] text-[#F5F0E6] sm:text-xl">
                {currentLabel}
              </h1>
            )}
            {currentPrompt !== null && currentPrompt.length > 0 && (
              <p className="mt-0.5 font-sans text-xs text-[#A8A095] sm:text-sm">
                {currentPrompt}
              </p>
            )}
          </div>

          <div className="shrink-0 text-right">
            <div className="font-tabular font-mono text-2xl font-bold leading-none text-[#F5C438] sm:text-3xl">
              ${wallet}
            </div>
            <div className="mt-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[#A8A095]">
              left
            </div>
          </div>
        </div>

        {/* Clean 4-step level indicator with category names */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-white/[0.07] pt-2 font-mono text-[11px]">
          {Array.from({ length: totalLevels }).map((_, idx) => {
            const done = completedLevels[idx];
            const isCurrent = idx === currentLevelIndex;
            const label = isCurrent ? currentLabel : done?.label ?? `Round ${idx + 1}`;
            return (
              <span
                key={idx}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap ${
                  isCurrent
                    ? "font-bold text-[#F5F0E6]"
                    : done !== undefined
                      ? "text-[#A8A095]"
                      : "text-[#6E685F]"
                }`}
              >
                {idx > 0 && (
                  <span aria-hidden="true" className="text-white/20">
                    ·
                  </span>
                )}
                <span>
                  {idx + 1}. {label}
                </span>
                {done !== undefined && (
                  <span className="font-tabular text-[10px] text-[#F5C438]">
                    (${done.cost})
                  </span>
                )}
              </span>
            );
          })}
          {lockedMessage !== null && (
            <span className="ml-auto shrink-0 font-mono text-[10px] text-[#A8A095]">
              {lockedMessage}
            </span>
          )}
        </div>
      </section>

      {errorMessage !== null && (
        <p role="alert" className="shrink-0 text-center font-mono text-[11px] text-[#EF4444]">
          {errorMessage}
        </p>
      )}

      {/* >>> SINGLE-COLUMN $5 -> $1 RANKED LIST */}
      <main className="flex flex-col gap-2">
        {sortedOptions.map((opt) => {
          const locked = disabled || !opt.affordable;
          const priceColor = getPriceTextColor(opt.cost);
          return (
            <button
              key={opt.id}
              type="button"
              disabled={locked}
              onClick={() => onBuy(opt.id)}
              className={`group flex w-full items-center gap-3.5 rounded-2xl border px-3.5 py-2.5 text-left transition-all sm:gap-4 sm:px-4 sm:py-2.5 ${
                opt.affordable
                  ? "border-white/10 bg-[#1B1917] text-[#F5F0E6] hover:border-white/25 hover:bg-[#23201D] active:translate-y-[1px]"
                  : "cursor-not-allowed border-white/[0.06] bg-[#161412] text-[#6E685F] opacity-40"
              }`}
            >
              {/* Price column — bold clear price, no bulky pill box */}
              <span
                className="font-tabular w-9 shrink-0 text-center font-mono text-2xl font-extrabold leading-none sm:w-11 sm:text-[26px]"
                style={{ color: opt.affordable ? priceColor : "#6E685F" }}
              >
                ${opt.cost}
              </span>

              {/* Crisp 56x56 rounded thumbnail */}
              <EntityBadge
                name={opt.name}
                packId={packId}
                image={opt.image}
                size="md"
              />

              {/* Full unwrapped item name + 1 detail line */}
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 font-display text-base font-extrabold leading-tight sm:text-lg">
                  {opt.name}
                </div>
                {opt.subtitle !== undefined && opt.subtitle.length > 0 && (
                  <p className="mt-0.5 line-clamp-1 font-sans text-xs text-[#A8A095] sm:text-sm">
                    {opt.subtitle}
                  </p>
                )}
              </div>

              {/* Quiet right-aligned reserve note on unaffordable rows */}
              {!opt.affordable && remainingLevelsAfterThis > 0 && (
                <span className="hidden shrink-0 font-mono text-[11px] text-[#A8A095] sm:inline">
                  Keep $1 per remaining round
                </span>
              )}
            </button>
          );
        })}
      </main>
    </div>
  );
}
