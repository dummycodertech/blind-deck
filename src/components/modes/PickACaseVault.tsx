import type { BriefcaseCaseView, BriefcaseRoundReveal } from "../../engine/types.ts";
import { EntityBadge } from "../ui/EntityBadge.tsx";

// >>> TYPES
export interface KeptVaultLockerEntry {
  slotId: string;
  label: string;
  name: string;
  cost: number;
  image?: string | undefined;
}

export interface PickACaseVaultProps {
  packId: string;
  roundIndex: number; // 0-based
  totalRounds: number;
  currentLabel: string;
  cases: readonly BriefcaseCaseView[];
  openedCaseIndex: number | null;
  keptLocker?: readonly KeptVaultLockerEntry[] | undefined;
  revealData?: BriefcaseRoundReveal | null | undefined;
  showPower?: boolean | undefined;
  disabled?: boolean | undefined;
  lockedMessage?: string | null | undefined;
  errorMessage?: string | null | undefined;
  roomStrip?: React.ReactNode;
  onOpenCase: (caseIndex: number) => void;
  onSwapCase: (caseIndex: number) => void;
  onLockCase: () => void;
  onNextAfterReveal?: (() => void) | undefined;
  isLastReveal?: boolean | undefined;
}

// >>> COMPONENT
export function PickACaseVault({
  packId,
  roundIndex,
  totalRounds,
  currentLabel,
  cases,
  openedCaseIndex,
  keptLocker = [],
  revealData = null,
  showPower = false,
  disabled = false,
  lockedMessage = null,
  errorMessage = null,
  roomStrip,
  onOpenCase,
  onSwapCase,
  onLockCase,
  onNextAfterReveal,
  isLastReveal = false,
}: PickACaseVaultProps) {
  const openedCase =
    openedCaseIndex !== null
      ? (cases.find((c) => c.caseIndex === openedCaseIndex) ?? null)
      : null;

  const swapAvailable = revealData === null && openedCase === null
    ? true
    : revealData === null && openedCase !== null;
  const swapUsed = revealData !== null && revealData.swappedCaseIndex !== null;

  return (
    <div
      className="mx-auto flex w-full max-w-4xl min-h-0 flex-1 flex-col justify-between gap-2.5 overflow-hidden px-3 pb-3 pt-2 sm:gap-3 sm:px-5 sm:pb-4"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 80% 50% at 50% 10%, rgba(56, 189, 248, 0.08), transparent 70%)",
      }}
    >
      {roomStrip}

      {/* >>> TOP STATUS STRIP: ROUND + KEPT LOCKER + SWAP TOKEN */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#1A1D21] px-3 py-2 shadow-[0_4px_0_#0A0B0D]">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="shrink-0">
            <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#38BDF8]">
              Round {Math.min(roundIndex + 1, totalRounds)} / {totalRounds}
            </div>
            <div className="truncate font-display text-sm font-extrabold text-[#F5F0E6]">
              {revealData !== null ? revealData.label : currentLabel}
            </div>
          </div>

          {/* Kept Cases Locker (5 slots) */}
          <div className="hidden items-center gap-1 sm:flex" aria-label="Kept cases locker">
            {Array.from({ length: totalRounds }).map((_, idx) => {
              const entry = keptLocker[idx];
              if (entry !== undefined) {
                return (
                  <div
                    key={entry.slotId}
                    title={`${entry.label}: ${entry.name} ($${entry.cost})`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#38BDF8]/40 bg-[#23272E]"
                  >
                    <EntityBadge name={entry.name} packId={packId} image={entry.image} accentColor="#38BDF8" size="xs" />
                  </div>
                );
              }
              return (
                <div
                  key={`empty-locker-${idx}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-dashed border-white/14 bg-[#121519] font-mono text-[9px] text-[#6E685F]"
                >
                  {idx + 1}
                </div>
              );
            })}
          </div>
        </div>

        {/* Golden Swap Token Pill */}
        <span
          className={`shrink-0 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider ${
            swapUsed
              ? "border-white/12 bg-[#14161A] text-[#6E685F]"
              : "border-[#F5C438]/70 bg-[#F5C438]/18 text-[#F5C438]"
          }`}
        >
          {swapUsed
            ? "Swap Used"
            : swapAvailable
              ? "1 Swap Available"
              : "Round Complete"}
        </span>
      </div>

      {/* Instruction line */}
      <div className="shrink-0 text-center font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#A8A095]">
        {revealData !== null
          ? "Vault opened — see what was hiding in every case"
          : lockedMessage !== null
            ? lockedMessage
            : openedCase === null
              ? "Tap one metallic briefcase to open"
              : `Case ${String(openedCase.caseNumber).padStart(2, "0")} open — Keep it, or swap for a gold-rimmed case`}
      </div>

      {/* >>> MAIN STAGE: 6-BRIEFCASE VAULT GRID */}
      <main className="mx-auto grid min-h-0 w-full max-w-3xl flex-1 grid-cols-2 items-stretch gap-2.5 py-0.5 sm:grid-cols-3 sm:gap-4">
        {revealData !== null
          ? revealData.cases.map((c) => {
              const isLocked = c.caseIndex === revealData.lockedCaseIndex;
              const isOriginal = c.relation === "original";
              const isSwapped = c.relation === "swapped";
              return (
                <div key={c.caseIndex} className="flex flex-col">
                  {/* Handle arch */}
                  <div
                    aria-hidden="true"
                    className={`mx-auto h-2.5 w-14 rounded-t-md border-2 border-b-0 ${
                      isLocked
                        ? "border-[#22C55E]"
                        : isOriginal
                          ? "border-[#F5C438]/60"
                          : "border-white/15 opacity-45"
                    }`}
                  />
                  <div
                    className={`flex flex-1 flex-col justify-between overflow-hidden rounded-xl border p-2.5 shadow-[0_5px_0_#0A0B0D] transition-all ${
                      isLocked
                        ? "border-[#22C55E] bg-[#F4EFE6] text-[#161412]"
                        : isOriginal
                          ? "border-[#F5C438]/70 bg-[#23272E] text-[#F5F0E6] opacity-80"
                          : "border-white/10 bg-[#1B1F24] text-[#A8A095] opacity-45"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 font-mono text-[9px] font-bold uppercase">
                      <span className="font-tabular">
                        CASE {String(c.caseNumber).padStart(2, "0")}
                      </span>
                      <span
                        className={`rounded px-1.5 py-[1px] ${
                          isSwapped
                            ? "bg-[#22C55E] text-[#161412]"
                            : isLocked
                              ? "bg-[#22C55E] text-[#161412]"
                              : isOriginal
                                ? "bg-[#F5C438]/25 text-[#F5C438]"
                                : "bg-black/30 text-[#A8A095]"
                        }`}
                      >
                        {isSwapped ? "SWAPPED" : isLocked ? "KEPT" : isOriginal ? "DROPPED" : "MISSED"}
                      </span>
                    </div>

                    <div className="my-auto flex items-center gap-2 py-2">
                      <EntityBadge
                        name={c.option.name}
                        packId={packId}
                        image={c.option.image}
                        accentColor={isLocked ? "#22C55E" : "#38BDF8"}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="line-clamp-2 font-display text-sm font-extrabold leading-tight">
                          {c.option.name}
                        </div>
                        <div className="font-tabular mt-0.5 font-mono text-[10px] font-bold opacity-80">
                          ${c.option.cost}
                          {showPower && c.option.powerScore !== undefined
                            ? ` | Pwr ${c.option.powerScore}`
                            : ""}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          : cases.map((c) => {
              const isOpen = c.status === "opened";
              const isSwapTarget = openedCase !== null && !isOpen && !disabled;
              const numLabel = String(c.caseNumber).padStart(2, "0");

              return (
                <button
                  key={c.caseIndex}
                  type="button"
                  disabled={disabled || isOpen}
                  onClick={() => {
                    if (openedCase === null) {
                      onOpenCase(c.caseIndex);
                    } else {
                      onSwapCase(c.caseIndex);
                    }
                  }}
                  className={`group flex flex-col text-left transition-transform ${
                    !disabled && !isOpen ? "hover:-translate-y-1 active:translate-y-0.5" : ""
                  }`}
                >
                  {/* Top metallic handle arch */}
                  <div
                    aria-hidden="true"
                    className={`mx-auto h-2.5 w-14 rounded-t-md border-2 border-b-0 transition-colors ${
                      isOpen
                        ? "border-[#38BDF8]"
                        : isSwapTarget
                          ? "border-[#F5C438]"
                          : "border-white/22 group-hover:border-[#38BDF8]/70"
                    }`}
                  />

                  {isOpen && c.item !== null ? (
                    /* Opened interior — warm archival stock framed in metallic cyan/gold rim */
                    <div className="card-deal-in flex flex-1 flex-col justify-between overflow-hidden rounded-xl border-2 border-[#38BDF8] bg-[#242930] p-1.5 shadow-[0_6px_0_#0A0B0D,0_0_0_2px_rgba(245,196,56,0.3)]">
                      <div className="flex flex-1 flex-col justify-between rounded-lg bg-[#F4EFE6] p-2.5 text-[#161412]">
                        <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase">
                          <span className="font-tabular text-[#0284C7]">
                            CASE {numLabel}
                          </span>
                          <span className="rounded bg-[#161412] px-1.5 py-[1px] text-[#F5C438]">
                            YOUR PICK
                          </span>
                        </div>

                        <div className="my-auto flex items-center gap-2 py-2">
                          <EntityBadge
                            name={c.item.name}
                            packId={packId}
                            image={c.item.image}
                            accentColor="#38BDF8"
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-2 font-display text-base font-extrabold leading-tight">
                              {c.item.name}
                            </div>
                            {c.item.subtitle !== undefined && c.item.subtitle.length > 0 && (
                              <div className="mt-0.5 line-clamp-1 font-sans text-[11px] text-[#5A544C]">
                                {c.item.subtitle}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Closed brushed gunmetal briefcase */
                    <div
                      className={`relative flex flex-1 flex-col items-center justify-center overflow-hidden rounded-xl border bg-gradient-to-b from-[#2B3038] to-[#1D2026] p-3 shadow-[0_6px_0_#0A0B0D] transition-all ${
                        isSwapTarget
                          ? "border-[#F5C438] shadow-[0_6px_0_#0A0B0D,0_0_0_1px_rgba(245,196,56,0.45)]"
                          : "border-white/15 group-hover:border-[#38BDF8]/70"
                      }`}
                    >
                      {/* Corner brass latch dots */}
                      <span aria-hidden="true" className="absolute left-3 top-2.5 h-2 w-2 rounded-full bg-[#F5C438]/75 shadow-inner" />
                      <span aria-hidden="true" className="absolute right-3 top-2.5 h-2 w-2 rounded-full bg-[#F5C438]/75 shadow-inner" />

                      {/* Horizontal structural ribs */}
                      <span aria-hidden="true" className="pointer-events-none absolute inset-x-3 top-[38%] h-[1px] bg-white/8" />
                      <span aria-hidden="true" className="pointer-events-none absolute inset-x-3 bottom-[34%] h-[1px] bg-white/8" />

                      <span className="font-tabular relative font-display text-[38px] font-extrabold leading-none tracking-[-0.04em] text-[#BAE6FD] sm:text-[44px]">
                        {numLabel}
                      </span>
                      <span
                        className={`relative mt-2 rounded px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider ${
                          isSwapTarget
                            ? "bg-[#F5C438]/20 text-[#F5C438]"
                            : "bg-black/30 text-[#A8A095] group-hover:text-[#38BDF8]"
                        }`}
                      >
                        {isSwapTarget ? "Swap Here" : "Open Case"}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
      </main>

      {errorMessage !== null && (
        <p role="alert" className="shrink-0 text-center font-mono text-[11px] text-[#EF4444]">
          {errorMessage}
        </p>
      )}

      {/* >>> BOTTOM ACTION BAR */}
      {revealData !== null && onNextAfterReveal !== undefined ? (
        <button
          type="button"
          onClick={onNextAfterReveal}
          className="btn-tactile h-14 w-full shrink-0 rounded-2xl bg-[#38BDF8] font-display text-base font-extrabold uppercase tracking-wide text-[#121110]"
        >
          {isLastReveal ? "Show Results" : "Next Round ->"}
        </button>
      ) : openedCase !== null && openedCase.item !== null && !disabled ? (
        <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-[1.4fr_1fr]">
          <button
            type="button"
            onClick={onLockCase}
            className="btn-tactile flex h-14 items-center justify-center rounded-2xl bg-[#22C55E] px-4 font-display text-base font-extrabold uppercase tracking-wide text-[#121110]"
          >
            Keep {openedCase.item.name}
          </button>
          <div className="flex h-14 items-center justify-center rounded-2xl border border-dashed border-[#F5C438]/55 bg-[#F5C438]/12 px-3 text-center font-mono text-[10px] font-bold uppercase tracking-wider text-[#F5C438]">
            Use My 1 Swap: Tap Any Closed Case
          </div>
        </div>
      ) : null}
    </div>
  );
}
