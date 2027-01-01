import { useEffect, type CSSProperties } from "react";
import type {
  PlacementPublicSlotView,
  TwoBucketPublicItem,
} from "../../engine/types.ts";
import { TIER_LIST_COLORS, type TierLetter } from "../../styles/palette.ts";
import { ActiveDrawDock } from "../ui/ActiveDrawDock.tsx";
import { EntityBadge } from "../ui/EntityBadge.tsx";

// >>> TYPES
export interface TierListBoardProps {
  packId: string;
  currentItem: TwoBucketPublicItem | null;
  currentIndex: number; // 0-based
  totalItems: number;
  slots: readonly PlacementPublicSlotView[];
  isCapped: boolean;
  onPlace: (slotId: string) => void;
  disabled?: boolean | undefined;
  lockedMessage?: string | null | undefined;
  errorMessage?: string | null | undefined;
  roomStrip?: React.ReactNode;
}

const TIER_KEYS = new Set<string>(["s", "a", "b", "c", "d", "f"]);

function getTierColor(labelOrId: string): string {
  const key = labelOrId.trim().toUpperCase();
  if (key in TIER_LIST_COLORS) {
    return TIER_LIST_COLORS[key as TierLetter];
  }
  return "#8B7BFF";
}

// >>> DESKTOP ACTIVE TRADING CARD
function DesktopDrawStage({
  packId,
  item,
  currentIndex,
  totalItems,
  isCapped,
  disabled,
  lockedMessage,
}: {
  packId: string;
  item: TwoBucketPublicItem | null;
  currentIndex: number;
  totalItems: number;
  isCapped: boolean;
  disabled: boolean;
  lockedMessage: string | null;
}) {
  const remaining = Math.max(0, totalItems - currentIndex - 1);
  const stackLayers = Math.min(remaining, 3);
  const accent = isCapped ? "#FF5D5D" : "#FF9A3D";

  return (
    <aside className="hidden lg:flex lg:w-[340px] lg:shrink-0 lg:flex-col lg:justify-between lg:gap-4">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          <span>{lockedMessage !== null ? "Locked In" : "Now Drawing"}</span>
          <span className="font-tabular text-[var(--ink-secondary)]">
            {remaining} left in deck
          </span>
        </div>

        {/* Visual stacked card-deck underneath active trading card */}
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

      {/* Keyboard shortcut legend */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          Keyboard Shortcuts
        </div>
        <p className="mt-1.5 font-sans text-xs text-[var(--ink-secondary)]">
          Press{" "}
          {(["S", "A", "B", "C", "D", "F"] as const).map((k) => (
            <kbd
              key={k}
              className="mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded border border-white/15 bg-[var(--bg-surface-2)] px-1 font-mono text-[10px] font-bold text-[var(--ink-primary)]"
            >
              {k}
            </kbd>
          ))}{" "}
          to lock straight into a row.
        </p>
      </div>
    </aside>
  );
}

// >>> MAIN COMPONENT
export function TierListBoard({
  packId,
  currentItem,
  currentIndex,
  totalItems,
  slots,
  isCapped,
  onPlace,
  disabled = false,
  lockedMessage = null,
  errorMessage = null,
  roomStrip,
}: TierListBoardProps) {
  // Desktop keyboard placement: S, A, B, C, D, F.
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
      const key = event.key.toLowerCase();
      if (!TIER_KEYS.has(key)) return;
      const targetSlot = slots.find(
        (slot) => slot.label.toLowerCase() === key || slot.id.toLowerCase() === key,
      );
      if (targetSlot !== undefined && !targetSlot.isFull) {
        event.preventDefault();
        onPlace(targetSlot.id);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disabled, currentItem, slots, onPlace]);

  const remainingTotalSlots = slots.reduce((sum, s) => {
    if (s.capacity === null) return sum;
    return sum + Math.max(0, s.capacity - s.items.length);
  }, 0);
  const hasOnlyOneSpotTotal = isCapped && remainingTotalSlots === 1;

  return (
    <div className="mx-auto flex w-full max-w-6xl min-h-0 flex-1 flex-col gap-2.5 overflow-hidden px-2.5 pb-2.5 pt-2 sm:px-4 sm:pb-4 lg:flex-row lg:gap-5 lg:pt-4">
      {/* Desktop left trading card stage */}
      <DesktopDrawStage
        packId={packId}
        item={currentItem}
        currentIndex={currentIndex}
        totalItems={totalItems}
        isCapped={isCapped}
        disabled={disabled}
        lockedMessage={lockedMessage}
      />

      {/* Right / Mobile full board column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
        {roomStrip}

        {/* Mobile compact active draw dock */}
        <div className="shrink-0 lg:hidden">
          {currentItem !== null ? (
            <ActiveDrawDock
              cardKey={`${currentIndex}-${currentItem.id}`}
              name={currentItem.name}
              subtitle={currentItem.subtitle}
              tags={currentItem.tags}
              packId={packId}
              image={currentItem.image}
              accentColor={isCapped ? "#FF5D5D" : "#FF9A3D"}
              currentIndex={currentIndex + 1}
              totalCount={totalItems}
              statusLabel={
                lockedMessage !== null
                  ? "LOCKED"
                  : hasOnlyOneSpotTotal
                    ? "ONLY SPOT LEFT"
                    : "TAP ANY TIER ROW TO PLACE"
              }
            />
          ) : (
            <div className="flex h-[88px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-xs uppercase text-[var(--ink-secondary)]">
              Waiting for reveal...
            </div>
          )}
        </div>

        {/* Status banners (compact, never push board off-screen) */}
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

        {/* Authentic Horizontal S-F Tier Board Chassis */}
        <div
          role="group"
          aria-label={isCapped ? "Capped tier list board" : "Tier list board"}
          className="flex min-h-0 flex-1 flex-col divide-y divide-black/70 overflow-hidden rounded-2xl border border-white/10 bg-[#161412] shadow-[0_6px_0_#090807]"
        >
          {slots.map((slot) => {
            const color = getTierColor(slot.label);
            const rowDisabled = disabled || slot.isFull;
            const emptyFramesCount =
              isCapped && slot.capacity !== null
                ? Math.max(0, slot.capacity - slot.items.length)
                : 0;
            const rowStyle = {
              "--tier-color": color,
            } as CSSProperties;

            return (
              <button
                key={slot.id}
                type="button"
                disabled={rowDisabled}
                onClick={() => onPlace(slot.id)}
                style={rowStyle}
                aria-label={`Place in ${slot.label} tier${
                  isCapped && slot.capacity !== null
                    ? ` (${slot.items.length} of ${slot.capacity} filled)`
                    : ""
                }`}
                className={`tier-row-btn group flex min-h-0 flex-1 w-full items-stretch text-left transition-opacity ${
                  slot.isFull
                    ? "cursor-not-allowed"
                    : disabled
                      ? "cursor-default"
                      : "cursor-pointer active:brightness-110"
                }`}
              >
                {/* Left high-contrast tier color block */}
                <div
                  className={`flex w-[56px] shrink-0 flex-col items-center justify-center gap-0.5 px-1 text-[#161412] transition-all lg:w-[76px] ${
                    slot.isFull ? "opacity-45 grayscale-[35%]" : ""
                  }`}
                  style={{
                    backgroundColor: color,
                    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.35)",
                  }}
                >
                  <span className="font-display text-[24px] font-extrabold leading-none tracking-[-0.03em] lg:text-[30px]">
                    {slot.label}
                  </span>

                  {isCapped && slot.capacity !== null ? (
                    slot.isFull ? (
                      <span className="rounded bg-black/35 px-1.5 py-[1px] font-mono text-[8px] font-bold uppercase tracking-wider text-white lg:text-[9px]">
                        FULL
                      </span>
                    ) : (
                      <span className="font-tabular rounded bg-black/25 px-1.5 py-[1px] font-mono text-[9px] font-bold text-white lg:text-[10px]">
                        {slot.items.length}/{slot.capacity}
                      </span>
                    )
                  ) : slot.items.length > 0 ? (
                    <span className="font-tabular rounded bg-black/20 px-1.5 py-[1px] font-mono text-[9px] font-bold text-[#161412]">
                      {slot.items.length}
                    </span>
                  ) : null}
                </div>

                {/* Right placement lane */}
                <div className="tier-row-lane relative flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto bg-[#1E1C1A] px-2 py-1.5 transition-colors no-scrollbar lg:flex-wrap lg:content-center lg:gap-2 lg:overflow-y-auto lg:px-3 lg:py-2">
                  {/* Filled item mini-tiles */}
                  {slot.items.map((item) => (
                    <div
                      key={item.id}
                      className="tile-pop-in flex shrink-0 items-center gap-1.5 rounded-lg border border-white/14 bg-[#2A2622] py-1 pl-1 pr-2 shadow-[0_2px_0_#090807] max-w-[140px] lg:max-w-[180px]"
                    >
                      <EntityBadge
                        name={item.name}
                        packId={packId}
                        tags={item.tags}
                        image={item.image}
                        accentColor={color}
                        size="xs"
                      />
                      <span className="truncate font-sans text-[11px] font-bold leading-tight text-[#F5F0E6] lg:text-[13px]">
                        {item.name}
                      </span>
                    </div>
                  ))}

                  {/* Capped Tier List physical empty slot frames */}
                  {emptyFramesCount > 0 &&
                    Array.from({ length: emptyFramesCount }).map((_, idx) => {
                      const isOnlySpot = slot.isOnlyRemainingSlot && idx === 0;
                      return (
                        <div
                          key={`empty-${idx}`}
                          aria-hidden="true"
                          className={`flex h-[34px] shrink-0 items-center justify-center rounded-lg border border-dashed px-2.5 lg:h-[38px] ${
                            isOnlySpot
                              ? "final-slot-pulse min-w-[116px] bg-[#FF5A1F]/12 text-[#F5C438]"
                              : "min-w-[54px] border-white/18 bg-[#141210]/70 text-[#6E685F] lg:min-w-[78px]"
                          }`}
                        >
                          <span className="whitespace-nowrap font-mono text-[9px] font-bold uppercase tracking-wider">
                            {isOnlySpot ? "ONLY SPOT LEFT" : "+"}
                          </span>
                        </div>
                      );
                    })}

                  {/* Faint right-edge placement hint for desktop hover */}
                  {!rowDisabled && !slot.isOnlyRemainingSlot && (
                    <span
                      aria-hidden="true"
                      className="tier-place-hint pointer-events-none ml-auto hidden shrink-0 items-center gap-1 rounded-md border border-white/10 bg-[#141210]/85 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider opacity-0 transition-opacity lg:inline-flex"
                      style={{ color }}
                    >
                      + PLACE IN {slot.label}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
