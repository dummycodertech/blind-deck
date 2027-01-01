import { useEffect, useState } from "react";
import type {
  PlacementPublicSlotView,
  TwoBucketPublicItem,
} from "../../engine/types.ts";
import { ActiveDrawDock } from "../ui/ActiveDrawDock.tsx";
import { EntityBadge } from "../ui/EntityBadge.tsx";

// >>> TYPES
export interface BlindRankingBoardProps {
  packId: string;
  isTop10: boolean;
  currentItem: TwoBucketPublicItem | null;
  currentIndex: number; // 0-based
  totalItems: number;
  slots: readonly PlacementPublicSlotView[];
  onPlace: (slotId: string) => void;
  disabled?: boolean | undefined;
  lockedMessage?: string | null | undefined;
  errorMessage?: string | null | undefined;
  roomStrip?: React.ReactNode;
}

// >>> VIEWPORT HOOK (AUTO 2-COL NEWSPAPER LADDER ON SHORT SCREENS)
function useUseTwoColumnTop10(enabled: boolean): boolean {
  const [twoCol, setTwoCol] = useState(() => {
    if (!enabled || typeof window === "undefined") return false;
    return window.innerWidth >= 1024
      ? window.innerHeight < 780
      : window.innerHeight < 700;
  });

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      setTwoCol(false);
      return;
    }
    const update = () => {
      setTwoCol(
        window.innerWidth >= 1024
          ? window.innerHeight < 780
          : window.innerHeight < 700,
      );
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [enabled]);

  return twoCol;
}

function getRankNumber(slot: PlacementPublicSlotView, fallbackIdx: number): number {
  const parsed = Number.parseInt(slot.id, 10);
  if (Number.isInteger(parsed) && parsed >= 1) {
    return parsed;
  }
  return fallbackIdx + 1;
}

function getRankBadgeStyle(rank: number): {
  bg: string;
  ink: string;
  border: string;
  isTop3: boolean;
} {
  if (rank === 1) {
    return { bg: "#F5C438", ink: "#161412", border: "#F5C438", isTop3: true };
  }
  if (rank === 2) {
    return { bg: "#CBD5E1", ink: "#161412", border: "#CBD5E1", isTop3: true };
  }
  if (rank === 3) {
    return { bg: "#D97706", ink: "#161412", border: "#D97706", isTop3: true };
  }
  if (rank === 10) {
    return { bg: "#2A2724", ink: "#F87171", border: "rgba(239, 68, 68, 0.35)", isTop3: false };
  }
  return { bg: "#2A2724", ink: "#A8A095", border: "rgba(244, 239, 230, 0.14)", isTop3: false };
}

// >>> CROWN ICON (#1)
function CrownIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z" />
    </svg>
  );
}

// >>> DESKTOP ACTIVE TRADING CARD
function DesktopRankDrawStage({
  packId,
  isTop10,
  item,
  currentIndex,
  totalItems,
  disabled,
  lockedMessage,
}: {
  packId: string;
  isTop10: boolean;
  item: TwoBucketPublicItem | null;
  currentIndex: number;
  totalItems: number;
  disabled: boolean;
  lockedMessage: string | null;
}) {
  const remaining = Math.max(0, totalItems - currentIndex - 1);
  const stackLayers = Math.min(remaining, 3);
  const accent = isTop10 ? "#F5C438" : "#F7C948";

  return (
    <aside className="hidden lg:flex lg:w-[340px] lg:shrink-0 lg:flex-col lg:justify-between lg:gap-4">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          <span>{lockedMessage !== null ? "Locked In" : "Now Drawing"}</span>
          <span className="font-tabular text-[var(--ink-secondary)]">
            {remaining} {remaining === 1 ? "card" : "cards"} left
          </span>
        </div>

        <div className="relative pb-3 pr-2">
          {stackLayers >= 3 && (
            <div
              aria-hidden="true"
              className="absolute inset-x-3 bottom-0 top-4 rounded-2xl border border-white/10 bg-[#1B1917]"
              style={{ transform: "rotate(2.2deg)" }}
            />
          )}
          {stackLayers >= 2 && (
            <div
              aria-hidden="true"
              className="absolute inset-x-2 bottom-1 top-3 rounded-2xl border border-white/12 bg-[#211E1B]"
              style={{ transform: "rotate(-1.4deg)" }}
            />
          )}
          {stackLayers >= 1 && (
            <div
              aria-hidden="true"
              className="absolute inset-x-1 bottom-2 top-2 rounded-2xl border border-white/14 bg-[#2A2622]"
              style={{ transform: "rotate(0.8deg)" }}
            />
          )}

          {item !== null ? (
            <div
              key={`${currentIndex}-${item.id}`}
              className={`card-paper card-deal-in relative flex min-h-[296px] flex-col justify-between overflow-hidden rounded-2xl p-5 ${
                disabled ? "opacity-75" : ""
              }`}
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1.5"
                style={{ backgroundColor: accent }}
              />

              <div className="mt-1 flex items-start justify-between gap-3">
                <EntityBadge
                  name={item.name}
                  packId={packId}
                  tags={item.tags}
                  image={item.image}
                  accentColor={accent}
                  size="lg"
                />
                <span className="font-tabular rounded-lg bg-[#161412] px-2.5 py-1 font-mono text-xs font-bold text-[#F5F0E6]">
                  {String(currentIndex + 1).padStart(2, "0")} / {String(totalItems).padStart(2, "0")}
                </span>
              </div>

              <div className="my-auto py-4">
                <h2 className="font-display text-3xl font-extrabold leading-[1.05] tracking-[-0.03em] text-[#161412]">
                  {item.name}
                </h2>
                {item.subtitle !== undefined && item.subtitle.length > 0 && (
                  <p className="mt-2 font-sans text-sm font-medium leading-snug text-[#5A544C]">
                    {item.subtitle}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#161412]/12 pt-3">
                <div className="flex flex-wrap gap-1.5">
                  {item.tags.slice(0, 2).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-[#161412]/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#161412]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#6E685F]">
                  No Undo
                </span>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[296px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-xs uppercase text-[var(--ink-secondary)]">
              Waiting for reveal...
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          Keyboard Shortcuts
        </div>
        <p className="mt-1.5 font-sans text-xs text-[var(--ink-secondary)]">
          {isTop10 ? (
            <>
              Press{" "}
              <kbd className="mx-0.5 inline-flex h-5 items-center justify-center rounded border border-white/15 bg-[var(--bg-surface-2)] px-1.5 font-mono text-[10px] font-bold text-[var(--ink-primary)]">
                1-9
              </kbd>{" "}
              for ranks #1-#9, and{" "}
              <kbd className="mx-0.5 inline-flex h-5 items-center justify-center rounded border border-white/15 bg-[var(--bg-surface-2)] px-1.5 font-mono text-[10px] font-bold text-[var(--ink-primary)]">
                0
              </kbd>{" "}
              for #10.
            </>
          ) : (
            <>
              Press{" "}
              {(["1", "2", "3", "4", "5"] as const).map((k) => (
                <kbd
                  key={k}
                  className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded border border-white/15 bg-[var(--bg-surface-2)] px-1 font-mono text-[10px] font-bold text-[var(--ink-primary)]"
                >
                  {k}
                </kbd>
              ))}{" "}
              to lock a rank.
            </>
          )}
        </p>
      </div>
    </aside>
  );
}

// >>> RUNG COMPONENT
function RankingRung({
  slot,
  rank,
  packId,
  isTop10,
  compactTwoCol,
  activeItem,
  disabled,
  onPlace,
}: {
  slot: PlacementPublicSlotView;
  rank: number;
  packId: string;
  isTop10: boolean;
  compactTwoCol: boolean;
  activeItem: TwoBucketPublicItem | null;
  disabled: boolean;
  onPlace: (slotId: string) => void;
}) {
  const badge = getRankBadgeStyle(rank);
  const filledItem = slot.items[0] ?? null;
  const isFinalSpot = slot.isOnlyRemainingSlot && filledItem === null;

  const badgeSizeClass = isTop10
    ? compactTwoCol
      ? "h-8 w-8 text-sm"
      : "h-8 w-9 text-sm sm:h-9 sm:w-10 sm:text-base"
    : "h-11 w-12 text-lg sm:h-12 sm:w-14 sm:text-xl";

  // Filled (locked — no undo)
  if (filledItem !== null) {
    return (
      <div
        key={`${slot.id}-${filledItem.id}`}
        className={`rung-slam-in flex min-h-0 flex-1 items-center gap-2 rounded-xl border bg-[#24211E] px-2 shadow-[0_2px_0_#090807] ${
          isTop10 ? "py-1" : "gap-3 px-3 py-2"
        }`}
        style={{
          borderColor:
            rank === 1
              ? "rgba(245, 196, 56, 0.5)"
              : rank === 10
                ? "rgba(239, 68, 68, 0.35)"
                : "rgba(255, 255, 255, 0.12)",
        }}
      >
        <div
          className={`font-tabular flex shrink-0 flex-col items-center justify-center rounded-lg border font-display font-extrabold leading-none ${badgeSizeClass}`}
          style={{
            backgroundColor: badge.bg,
            color: badge.ink,
            borderColor: badge.border,
          }}
        >
          {rank === 1 && !compactTwoCol && <CrownIcon />}
          <span>{rank}</span>
        </div>

        <EntityBadge
          name={filledItem.name}
          packId={packId}
          tags={filledItem.tags}
          image={filledItem.image}
          accentColor={badge.isTop3 ? badge.bg : undefined}
          size={isTop10 ? "xs" : "sm"}
        />

        <div className="min-w-0 flex-1">
          <div
            className={`truncate font-display font-extrabold leading-tight tracking-[-0.02em] text-[#F5F0E6] ${
              isTop10 ? "text-xs sm:text-sm" : "text-base sm:text-lg"
            }`}
          >
            {filledItem.name}
          </div>
          {!isTop10 &&
            filledItem.subtitle !== undefined &&
            filledItem.subtitle.length > 0 && (
              <div className="truncate font-sans text-xs text-[#A8A095]">
                {filledItem.subtitle}
              </div>
            )}
        </div>

        <span
          className="flex shrink-0 items-center gap-1 rounded-md bg-black/30 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#22C55E]"
          aria-label="Locked"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
          {!compactTwoCol && !isTop10 && <span>Locked</span>}
        </span>
      </div>
    );
  }

  // Empty (available to lock)
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onPlace(slot.id)}
      aria-label={`Lock current card at rank #${rank}`}
      className={`group flex min-h-0 flex-1 w-full items-center gap-2 rounded-xl border border-dashed px-2 text-left transition-all ${
        isTop10 ? "py-1" : "gap-3 px-3 py-2"
      } ${
        isFinalSpot
          ? "final-slot-pulse bg-[#FF5A1F]/12"
          : rank === 10
            ? "border-[#EF4444]/35 bg-[#1B1917] hover:border-[#EF4444] hover:bg-[#EF4444]/10"
            : rank === 1
              ? "border-[#F5C438]/35 bg-[#1B1917] hover:border-[#F5C438] hover:bg-[#F5C438]/10"
              : "border-white/15 bg-[#1B1917] hover:border-[#FF5A1F] hover:bg-[#FF5A1F]/10"
      } ${disabled ? "cursor-default opacity-70" : "cursor-pointer active:scale-[0.99]"}`}
    >
      <div
        className={`font-tabular flex shrink-0 flex-col items-center justify-center rounded-lg border font-display font-extrabold leading-none ${badgeSizeClass}`}
        style={{
          backgroundColor: badge.bg,
          color: badge.ink,
          borderColor: badge.border,
          opacity: badge.isTop3 ? 0.92 : 0.85,
        }}
      >
        {rank === 1 && !compactTwoCol && <CrownIcon />}
        <span>{rank}</span>
      </div>

      <div className="min-w-0 flex-1">
        {isFinalSpot ? (
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#F5C438]">
            {compactTwoCol ? "FINAL SPOT" : "FINAL SPOT — LOCK IT IN"}
          </span>
        ) : (
          <>
            <span
              className={`font-mono font-bold uppercase tracking-wider text-[#6E685F] transition-opacity ${
                activeItem !== null && !disabled ? "lg:group-hover:hidden" : ""
              } ${compactTwoCol ? "text-[9px]" : "text-[10px] sm:text-[11px]"}`}
            >
              {compactTwoCol ? `LOCK #${rank}` : `TAP TO LOCK #${rank}`}
            </span>
            {/* Desktop hover ghost preview of the active card */}
            {activeItem !== null && !disabled && (
              <span className="hidden truncate font-display text-sm font-extrabold text-[#F5F0E6]/45 lg:group-hover:block">
                {activeItem.name}
              </span>
            )}
          </>
        )}
      </div>

      {!compactTwoCol && !isFinalSpot && !disabled && (
        <span className="hidden shrink-0 font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF5A1F] opacity-0 transition-opacity lg:group-hover:inline">
          + #{rank}
        </span>
      )}
    </button>
  );
}

// >>> MAIN COMPONENT
export function BlindRankingBoard({
  packId,
  isTop10,
  currentItem,
  currentIndex,
  totalItems,
  slots,
  onPlace,
  disabled = false,
  lockedMessage = null,
  errorMessage = null,
  roomStrip,
}: BlindRankingBoardProps) {
  const useTwoCol = useUseTwoColumnTop10(isTop10);

  // Desktop keyboard: Top 5 (1-5), Top 10 (1-9, 0 for #10).
  useEffect(() => {
    if (disabled || currentItem === null) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!/^[0-9]$/.test(event.key)) return;
      const desiredRank =
        event.key === "0" ? (isTop10 ? 10 : -1) : Number.parseInt(event.key, 10);
      if (desiredRank < 1 || desiredRank > slots.length) return;
      const targetSlot = slots.find((slot, idx) => getRankNumber(slot, idx) === desiredRank);
      if (targetSlot !== undefined && !targetSlot.isFull) {
        event.preventDefault();
        onPlace(targetSlot.id);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disabled, currentItem, isTop10, slots, onPlace]);

  const filledCount = slots.filter((s) => s.items.length > 0).length;
  const isFinalTurn = filledCount === slots.length - 1;

  return (
    <div className="mx-auto flex w-full max-w-6xl min-h-0 flex-1 flex-col gap-2 overflow-hidden px-2.5 pb-2.5 pt-2 sm:px-4 sm:pb-4 lg:flex-row lg:gap-5 lg:pt-4">
      {/* Desktop left trading card stage */}
      <DesktopRankDrawStage
        packId={packId}
        isTop10={isTop10}
        item={currentItem}
        currentIndex={currentIndex}
        totalItems={totalItems}
        disabled={disabled}
        lockedMessage={lockedMessage}
      />

      {/* Right / Mobile ladder column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        {roomStrip}

        {/* Mobile compact active draw dock */}
        <div className="shrink-0 lg:hidden">
          {currentItem !== null ? (
            <ActiveDrawDock
              cardKey={`${currentIndex}-${currentItem.id}`}
              name={currentItem.name}
              subtitle={isTop10 ? undefined : currentItem.subtitle}
              tags={isTop10 ? currentItem.tags.slice(0, 1) : currentItem.tags}
              packId={packId}
              image={currentItem.image}
              accentColor={isTop10 ? "#F5C438" : "#F7C948"}
              currentIndex={currentIndex + 1}
              totalCount={totalItems}
              statusLabel={
                lockedMessage !== null
                  ? "LOCKED"
                  : isFinalTurn
                    ? "FINAL SPOT — LOCK IT IN"
                    : "TAP A RANK TO LOCK"
              }
            />
          ) : (
            <div className="flex h-[88px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-xs uppercase text-[var(--ink-secondary)]">
              Waiting for reveal...
            </div>
          )}
        </div>

        {lockedMessage !== null && (
          <div className="shrink-0 rounded-xl border border-[var(--accent-gold)]/60 bg-[var(--bg-surface)] px-3 py-1.5 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--accent-gold)]">
            {lockedMessage}
          </div>
        )}

        {errorMessage !== null && (
          <p role="alert" className="shrink-0 text-center font-mono text-[11px] text-[var(--accent-cut)]">
            {errorMessage}
          </p>
        )}

        {/* Broadcast Ranking Ladder */}
        <div
          role="group"
          aria-label={isTop10 ? "Blind Top 10 ranking ladder" : "Blind Top 5 podium ladder"}
          className={
            useTwoCol
              ? "grid min-h-0 flex-1 grid-cols-2 grid-flow-col grid-rows-5 gap-1.5"
              : `flex min-h-0 flex-1 flex-col ${isTop10 ? "gap-1.5" : "gap-2.5"}`
          }
        >
          {slots.map((slot, idx) => (
            <RankingRung
              key={slot.id}
              slot={slot}
              rank={getRankNumber(slot, idx)}
              packId={packId}
              isTop10={isTop10}
              compactTwoCol={useTwoCol}
              activeItem={currentItem}
              disabled={disabled}
              onPlace={onPlace}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
