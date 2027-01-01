import { useEffect, useRef, useState, type ReactNode } from "react";
import type { TwoBucketId, TwoBucketPublicItem } from "../../engine/types.ts";
import { ActiveDrawDock } from "../ui/ActiveDrawDock.tsx";
import { EntityBadge } from "../ui/EntityBadge.tsx";

// >>> TYPES
export interface AttackDefendArenaProps {
  packId: string;
  currentItem: TwoBucketPublicItem | null;
  currentIndex: number; // 0-based
  totalItems: number;
  defendItems: readonly TwoBucketPublicItem[];
  attackItems: readonly TwoBucketPublicItem[];
  defendCount: number;
  attackCount: number;
  capacity?: number | undefined;
  onAssign: (bucket: TwoBucketId) => void;
  disabled?: boolean | undefined;
  lockedMessage?: string | null | undefined;
  errorMessage?: string | null | undefined;
  roomStrip?: ReactNode;
}

// >>> ICONS
function ShieldIcon({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function SwordsIcon({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5" />
      <line x1="13" y1="19" x2="19" y2="13" />
      <line x1="16" y1="16" x2="20" y2="20" />
      <polyline points="9.5 17.5 21 6 21 3 18 3 6.5 14.5" />
      <line x1="11" y1="19" x2="5" y2="13" />
      <line x1="8" y1="16" x2="4" y2="20" />
    </svg>
  );
}

function SquadPips({
  filled,
  capacity,
  color,
}: {
  filled: number;
  capacity: number;
  color: string;
}) {
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {Array.from({ length: capacity }).map((_, i) => (
        <span
          key={i}
          className="h-2 w-2 rounded-full border"
          style={
            i < filled
              ? { backgroundColor: color, borderColor: color }
              : { backgroundColor: "transparent", borderColor: "currentColor", opacity: 0.45 }
          }
        />
      ))}
    </span>
  );
}

// >>> SQUAD SLOT (MOBILE + DESKTOP)
function SquadSlot({
  side,
  slotIdx,
  item,
  isFilledPlaceholder,
  packId,
  desktop,
  ghostItem,
}: {
  side: "defend" | "attack";
  slotIdx: number;
  item: TwoBucketPublicItem | null;
  isFilledPlaceholder: boolean;
  packId: string;
  desktop: boolean;
  ghostItem: TwoBucketPublicItem | null;
}) {
  const isDefend = side === "defend";
  const accent = isDefend ? "#22C55E" : "#EF4444";
  const numLabel = String(slotIdx + 1).padStart(2, "0");

  if (item !== null || isFilledPlaceholder) {
    return (
      <div
        key={item !== null ? item.id : `${side}-ph-${slotIdx}`}
        className={`flex min-w-0 items-center gap-2 rounded-xl border border-white/12 bg-[#24211E] shadow-[0_2px_0_#090807] ${
          isDefend ? "squad-slide-left" : "squad-slide-right flex-row-reverse text-right"
        } ${desktop ? "h-[64px] px-3" : "h-[40px] flex-1 px-2"}`}
        style={
          isDefend
            ? { borderLeftWidth: 3, borderLeftColor: accent }
            : { borderRightWidth: 3, borderRightColor: accent }
        }
      >
        {item !== null ? (
          <>
            <EntityBadge
              name={item.name}
              packId={packId}
              tags={item.tags}
              image={item.image}
              accentColor={accent}
              size={desktop ? "sm" : "xs"}
            />
            <div className="min-w-0 flex-1">
              <div
                className={`truncate font-display font-extrabold leading-tight text-[#F5F0E6] ${
                  desktop ? "text-base" : "text-[11px]"
                }`}
              >
                {item.name}
              </div>
              {desktop && item.subtitle !== undefined && item.subtitle.length > 0 && (
                <div className="truncate font-sans text-xs text-[#A8A095]">
                  {item.subtitle}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex w-full items-center justify-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#A8A095]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
            <span>{isDefend ? "Defended" : "Attacking"}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex min-w-0 items-center rounded-xl border border-dashed transition-all ${
        isDefend ? "justify-start" : "justify-end text-right"
      } ${desktop ? "h-[64px] gap-3 px-3.5" : "h-[40px] flex-1 gap-1.5 px-2.5"} ${
        ghostItem !== null
          ? isDefend
            ? "border-[#22C55E] bg-[#22C55E]/14"
            : "border-[#EF4444] bg-[#EF4444]/14"
          : isDefend
            ? "border-[#22C55E]/22 bg-[#161412]/80"
            : "border-[#EF4444]/22 bg-[#161412]/80"
      }`}
    >
      <span
        className={`font-tabular shrink-0 font-mono font-bold ${
          desktop ? "text-xs" : "text-[10px]"
        }`}
        style={{ color: ghostItem !== null ? accent : "#6E685F" }}
      >
        {numLabel}
      </span>
      {ghostItem !== null && (
        <span
          className={`truncate font-display font-extrabold opacity-60 ${
            desktop ? "text-sm text-[#F5F0E6]" : "text-[10px] text-[#F5F0E6]"
          }`}
        >
          {ghostItem.name}
        </span>
      )}
    </div>
  );
}

// >>> COMPONENT
export function AttackDefendArena({
  packId,
  currentItem,
  currentIndex,
  totalItems,
  defendItems,
  attackItems,
  defendCount,
  attackCount,
  capacity = 5,
  onAssign,
  disabled = false,
  lockedMessage = null,
  errorMessage = null,
  roomStrip,
}: AttackDefendArenaProps) {
  const [hoveredSide, setHoveredSide] = useState<"defend" | "attack" | null>(null);
  const [dragX, setDragX] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  const defendFull = defendCount >= capacity;
  const attackFull = attackCount >= capacity;
  const canDefend = !disabled && !defendFull && currentItem !== null;
  const canAttack = !disabled && !attackFull && currentItem !== null;

  // Desktop keyboard: Left / A = Defend, Right / D = Attack.
  useEffect(() => {
    if (disabled || currentItem === null) return;
    function onKeyDown(event: KeyboardEvent) {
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
      if ((key === "a" || event.key === "ArrowLeft") && canDefend) {
        event.preventDefault();
        onAssign("keep");
      } else if ((key === "d" || event.key === "ArrowRight") && canAttack) {
        event.preventDefault();
        onAssign("cut");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [disabled, currentItem, canDefend, canAttack, onAssign]);

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    if (disabled || currentItem === null) return;
    touchStartXRef.current = event.touches[0]?.clientX ?? null;
  }

  function handleTouchMove(event: React.TouchEvent<HTMLDivElement>) {
    if (touchStartXRef.current === null) return;
    const x = event.touches[0]?.clientX;
    if (x === undefined) return;
    const delta = Math.max(-110, Math.min(110, x - touchStartXRef.current));
    setDragX(delta);
  }

  function handleTouchEnd() {
    if (touchStartXRef.current === null) return;
    if (dragX <= -64 && canDefend) {
      onAssign("keep");
    } else if (dragX >= 64 && canAttack) {
      onAssign("cut");
    }
    touchStartXRef.current = null;
    setDragX(0);
  }

  const swipeTint =
    dragX <= -20
      ? "rgba(34, 197, 94, 0.25)"
      : dragX >= 20
        ? "rgba(239, 68, 68, 0.25)"
        : "transparent";

  const remaining = Math.max(0, totalItems - currentIndex - 1);
  const stackLayers = Math.min(remaining, 3);

  function renderSlots(side: "defend" | "attack", desktop: boolean) {
    const items = side === "defend" ? defendItems : attackItems;
    const count = side === "defend" ? defendCount : attackCount;
    const nextEmptyIdx = count;
    const showGhost =
      hoveredSide === side &&
      currentItem !== null &&
      ((side === "defend" && canDefend) || (side === "attack" && canAttack));

    return Array.from({ length: capacity }).map((_, idx) => {
      const item = items[idx] ?? null;
      const isFilledPlaceholder = item === null && idx < count;
      const ghostItem = showGhost && idx === nextEmptyIdx ? currentItem : null;
      return (
        <SquadSlot
          key={idx}
          side={side}
          slotIdx={idx}
          item={item}
          isFilledPlaceholder={isFilledPlaceholder}
          packId={packId}
          desktop={desktop}
          ghostItem={ghostItem}
        />
      );
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl min-h-0 flex-1 flex-col gap-2 overflow-hidden px-2.5 pb-2.5 pt-2 sm:px-4 sm:pb-4 lg:pt-4">
      {roomStrip}

      {/* >>> MOBILE ARENA (< 1024px) */}
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 lg:hidden">
        {/* 1. Upper Live 5v5 Face-Off Board (~44% viewport height) */}
        <div className="grid min-h-0 flex-[1.15] grid-cols-[1fr_auto_1fr] gap-2 rounded-2xl border border-white/10 bg-[#161412] p-2 shadow-[0_5px_0_#090807]">
          {/* Left: Defending You */}
          <div className="flex min-h-0 min-w-0 flex-col gap-1.5">
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[#22C55E]/12 px-2 py-1 text-[#22C55E]">
              <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider">
                <ShieldIcon size={12} />
                <span>Defend</span>
              </span>
              <span className="font-tabular font-mono text-[10px] font-bold">
                {defendFull ? "LOCK" : `${defendCount}/${capacity}`}
              </span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-1">
              {renderSlots("defend", false)}
            </div>
          </div>

          {/* Center VS divider */}
          <div className="relative flex flex-col items-center justify-center px-0.5">
            <span className="w-[1px] flex-1 bg-white/12" aria-hidden="true" />
            <span className="my-1.5 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#161412] font-display text-[11px] font-extrabold tracking-widest text-[#F5F0E6] shadow-md">
              VS
            </span>
            <span className="w-[1px] flex-1 bg-white/12" aria-hidden="true" />
          </div>

          {/* Right: Coming For You */}
          <div className="flex min-h-0 min-w-0 flex-col gap-1.5">
            <div className="flex items-center justify-between gap-1 rounded-lg bg-[#EF4444]/12 px-2 py-1 text-[#EF4444]">
              <span className="font-tabular font-mono text-[10px] font-bold">
                {attackFull ? "LOCK" : `${attackCount}/${capacity}`}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider">
                <span>Attack</span>
                <SwordsIcon size={12} />
              </span>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-1">
              {renderSlots("attack", false)}
            </div>
          </div>
        </div>

        {/* 2. Center Stage — Active Blind Draw with directional cues & swipe */}
        <div
          className="flex shrink-0 flex-col gap-1 rounded-2xl transition-colors"
          style={{
            backgroundColor: swipeTint,
            transform: dragX !== 0 ? `translateX(${dragX * 0.4}px) rotate(${dragX * 0.04}deg)` : undefined,
          }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div className="flex items-center justify-between px-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em]">
            <span className={defendFull ? "text-[#6E685F]" : "text-[#22C55E]"}>
              {defendFull ? "SQUAD LOCKED (5/5)" : attackFull ? "MUST DRAFT HERE" : "<- DEFEND"}
            </span>
            <span className={attackFull ? "text-[#6E685F]" : "text-[#EF4444]"}>
              {attackFull ? "SQUAD LOCKED (5/5)" : defendFull ? "MUST DRAFT HERE" : "ATTACK ->"}
            </span>
          </div>

          {currentItem !== null ? (
            <ActiveDrawDock
              cardKey={`${currentIndex}-${currentItem.id}`}
              name={currentItem.name}
              subtitle={currentItem.subtitle}
              tags={currentItem.tags}
              packId={packId}
              image={currentItem.image}
              accentColor={attackFull ? "#22C55E" : defendFull ? "#EF4444" : "#F5C438"}
              currentIndex={currentIndex + 1}
              totalCount={totalItems}
              statusLabel={lockedMessage !== null ? "LOCKED" : "ASSIGN TO SQUAD"}
            />
          ) : (
            <div className="flex h-[96px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-xs uppercase text-[var(--ink-secondary)]">
              Waiting for reveal...
            </div>
          )}
        </div>

        {lockedMessage !== null && (
          <div className="shrink-0 rounded-xl border border-[var(--accent-gold)]/60 bg-[var(--bg-surface)] px-3 py-1 text-center font-mono text-[10px] font-bold uppercase text-[var(--accent-gold)]">
            {lockedMessage}
          </div>
        )}
        {errorMessage !== null && (
          <p role="alert" className="shrink-0 text-center font-mono text-[11px] text-[var(--accent-cut)]">
            {errorMessage}
          </p>
        )}

        {/* 3. Bottom Sticky Action Deck (58px chunky tactile arcade triggers) */}
        <div className="grid shrink-0 grid-cols-2 gap-2.5 pt-0.5">
          <button
            type="button"
            disabled={!canDefend}
            onClick={() => onAssign("keep")}
            className={`btn-tactile flex h-[58px] flex-col items-center justify-center gap-1 rounded-2xl px-2 ${
              defendFull
                ? "bg-[#1B1917] text-[#6E685F] opacity-35"
                : attackFull
                  ? "must-pick-green bg-[#22C55E] text-[#161412]"
                  : "bg-[#22C55E] text-[#161412]"
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold uppercase tracking-wide">
              <ShieldIcon size={15} />
              <span>{defendFull ? "Full (5/5)" : "Defend Me"}</span>
            </span>
            <SquadPips filled={capacity - defendCount} capacity={capacity} color="#161412" />
          </button>

          <button
            type="button"
            disabled={!canAttack}
            onClick={() => onAssign("cut")}
            className={`btn-tactile flex h-[58px] flex-col items-center justify-center gap-1 rounded-2xl px-2 ${
              attackFull
                ? "bg-[#1B1917] text-[#6E685F] opacity-35"
                : defendFull
                  ? "must-pick-red bg-[#EF4444] text-white"
                  : "bg-[#EF4444] text-white"
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold uppercase tracking-wide">
              <SwordsIcon size={15} />
              <span>{attackFull ? "Full (5/5)" : "Attack Me"}</span>
            </span>
            <SquadPips filled={capacity - attackCount} capacity={capacity} color="#FFFFFF" />
          </button>
        </div>
      </div>

      {/* >>> DESKTOP SYMMETRICAL 3-COLUMN BROADCAST STAGE (>= 1024px) */}
      <div className="hidden lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[1fr_330px_1fr] lg:items-stretch lg:gap-5">
        {/* Left Wing: Defending You */}
        <div
          role="button"
          tabIndex={canDefend ? 0 : -1}
          aria-disabled={!canDefend}
          onClick={() => {
            if (canDefend) onAssign("keep");
          }}
          onKeyDown={(e) => {
            if (canDefend && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              onAssign("keep");
            }
          }}
          onMouseEnter={() => setHoveredSide("defend")}
          onMouseLeave={() => setHoveredSide(null)}
          className={`relative flex min-h-0 flex-col gap-3 overflow-hidden rounded-3xl border p-4 shadow-[0_6px_0_#090807] transition-all ${
            attackFull && !defendFull
              ? "border-[#22C55E] must-pick-green cursor-pointer"
              : canDefend
                ? "cursor-pointer border-[#22C55E]/35 hover:border-[#22C55E]"
                : "border-white/10 opacity-85"
          }`}
          style={{
            backgroundColor: "#161412",
            backgroundImage:
              "radial-gradient(ellipse 85% 65% at 0% 0%, rgba(34, 197, 94, 0.14), transparent 70%)",
          }}
        >
          {/* 4% opacity watermark shield */}
          <div className="pointer-events-none absolute -bottom-10 -left-10 text-[#22C55E] opacity-[0.045]" aria-hidden="true">
            <ShieldIcon size={240} />
          </div>

          <header className="relative flex items-center justify-between gap-2 border-b border-[#22C55E]/20 pb-3">
            <div className="flex items-center gap-2 text-[#22C55E]">
              <ShieldIcon size={20} />
              <div>
                <h2 className="font-display text-xl font-extrabold leading-none tracking-[-0.02em]">
                  Defending You
                </h2>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-80">
                  {defendFull
                    ? "SQUAD LOCKED (5/5)"
                    : attackFull
                      ? "MUST DRAFT HERE"
                      : "Click wing to assign"}
                </span>
              </div>
            </div>
            <span className="font-tabular rounded-lg bg-[#22C55E]/15 px-2.5 py-1 font-mono text-xs font-bold text-[#22C55E]">
              {defendCount} / {capacity}
            </span>
          </header>

          <div className="relative flex flex-1 flex-col justify-center gap-2.5">
            {renderSlots("defend", true)}
          </div>
        </div>

        {/* Center Duel Pedestal */}
        <div className="flex min-h-0 flex-col justify-center gap-4">
          {/* Metallic 5v5 Clash / VS Crest */}
          <div className="flex items-center justify-center gap-2.5">
            <span className="h-[1px] flex-1 bg-white/15" />
            <span className="inline-flex items-center gap-2 rounded-full border border-white/18 bg-[#1B1917] px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#F5F0E6] shadow-[0_3px_0_#090807]">
              <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
              <span>5v5 Clash</span>
              <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
            </span>
            <span className="h-[1px] flex-1 bg-white/15" />
          </div>

          {/* Stacked Trading Card Pedestal */}
          <div className="relative pb-3">
            {stackLayers >= 3 && (
              <div
                aria-hidden="true"
                className="absolute inset-x-4 bottom-0 top-4 rounded-2xl border border-white/10 bg-[#1B1917]"
                style={{ transform: "rotate(2deg)" }}
              />
            )}
            {stackLayers >= 2 && (
              <div
                aria-hidden="true"
                className="absolute inset-x-2.5 bottom-1 top-3 rounded-2xl border border-white/12 bg-[#211E1B]"
                style={{ transform: "rotate(-1.5deg)" }}
              />
            )}
            {stackLayers >= 1 && (
              <div
                aria-hidden="true"
                className="absolute inset-x-1.5 bottom-2 top-2 rounded-2xl border border-white/14 bg-[#2A2622]"
                style={{ transform: "rotate(0.7deg)" }}
              />
            )}

            {currentItem !== null ? (
              <div
                key={`${currentIndex}-${currentItem.id}`}
                className={`card-paper card-deal-in relative flex min-h-[250px] flex-col justify-between overflow-hidden rounded-2xl p-4 ${
                  disabled ? "opacity-75" : ""
                }`}
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-1.5"
                  style={{
                    background: "linear-gradient(90deg, #22C55E 0%, #F5C438 50%, #EF4444 100%)",
                  }}
                />
                <div className="mt-1 flex items-start justify-between gap-2">
                  <EntityBadge
                    name={currentItem.name}
                    packId={packId}
                    tags={currentItem.tags}
                    image={currentItem.image}
                    size="lg"
                  />
                  <span className="font-tabular rounded-md bg-[#161412] px-2 py-0.5 font-mono text-[11px] font-bold text-[#F5F0E6]">
                    {String(currentIndex + 1).padStart(2, "0")} / {String(totalItems).padStart(2, "0")}
                  </span>
                </div>
                <div className="my-auto py-3">
                  <h2 className="font-display text-2xl font-extrabold leading-[1.08] tracking-[-0.03em] text-[#161412]">
                    {currentItem.name}
                  </h2>
                  {currentItem.subtitle !== undefined && currentItem.subtitle.length > 0 && (
                    <p className="mt-1.5 font-sans text-sm font-medium leading-snug text-[#5A544C]">
                      {currentItem.subtitle}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#161412]/12 pt-2.5">
                  <div className="flex flex-wrap gap-1">
                    {currentItem.tags.slice(0, 2).map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-[#161412]/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#161412]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-[#6E685F]">
                    {remaining} left
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex min-h-[250px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-xs uppercase text-[var(--ink-secondary)]">
                Waiting for reveal...
              </div>
            )}
          </div>

          {lockedMessage !== null && (
            <div className="rounded-xl border border-[var(--accent-gold)]/60 bg-[var(--bg-surface)] px-3 py-1.5 text-center font-mono text-[11px] font-bold uppercase text-[var(--accent-gold)]">
              {lockedMessage}
            </div>
          )}

          {errorMessage !== null && (
            <p role="alert" className="text-center font-mono text-[11px] text-[var(--accent-cut)]">
              {errorMessage}
            </p>
          )}

          {/* Side-by-side tactile triggers */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!canDefend}
              onMouseEnter={() => setHoveredSide("defend")}
              onMouseLeave={() => setHoveredSide(null)}
              onClick={() => onAssign("keep")}
              className={`btn-tactile flex h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 ${
                defendFull
                  ? "bg-[#1B1917] text-[#6E685F] opacity-35"
                  : attackFull
                    ? "must-pick-green bg-[#22C55E] text-[#161412]"
                    : "bg-[#22C55E] text-[#161412]"
              }`}
            >
              <span className="font-display text-sm font-extrabold uppercase">
                {defendFull ? "Full (5/5)" : "Defend (A)"}
              </span>
              <SquadPips filled={capacity - defendCount} capacity={capacity} color="#161412" />
            </button>

            <button
              type="button"
              disabled={!canAttack}
              onMouseEnter={() => setHoveredSide("attack")}
              onMouseLeave={() => setHoveredSide(null)}
              onClick={() => onAssign("cut")}
              className={`btn-tactile flex h-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 ${
                attackFull
                  ? "bg-[#1B1917] text-[#6E685F] opacity-35"
                  : defendFull
                    ? "must-pick-red bg-[#EF4444] text-white"
                    : "bg-[#EF4444] text-white"
              }`}
            >
              <span className="font-display text-sm font-extrabold uppercase">
                {attackFull ? "Full (5/5)" : "Attack (D)"}
              </span>
              <SquadPips filled={capacity - attackCount} capacity={capacity} color="#FFFFFF" />
            </button>
          </div>

          <p className="text-center font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
            Keys: ArrowLeft / A = Defend  |  ArrowRight / D = Attack
          </p>
        </div>

        {/* Right Wing: Coming For You */}
        <div
          role="button"
          tabIndex={canAttack ? 0 : -1}
          aria-disabled={!canAttack}
          onClick={() => {
            if (canAttack) onAssign("cut");
          }}
          onKeyDown={(e) => {
            if (canAttack && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              onAssign("cut");
            }
          }}
          onMouseEnter={() => setHoveredSide("attack")}
          onMouseLeave={() => setHoveredSide(null)}
          className={`relative flex min-h-0 flex-col gap-3 overflow-hidden rounded-3xl border p-4 shadow-[0_6px_0_#090807] transition-all ${
            defendFull && !attackFull
              ? "border-[#EF4444] must-pick-red cursor-pointer"
              : canAttack
                ? "cursor-pointer border-[#EF4444]/35 hover:border-[#EF4444]"
                : "border-white/10 opacity-85"
          }`}
          style={{
            backgroundColor: "#161412",
            backgroundImage:
              "radial-gradient(ellipse 85% 65% at 100% 0%, rgba(239, 68, 68, 0.14), transparent 70%)",
          }}
        >
          {/* 4% opacity watermark crossed blades */}
          <div className="pointer-events-none absolute -bottom-10 -right-10 text-[#EF4444] opacity-[0.045]" aria-hidden="true">
            <SwordsIcon size={240} />
          </div>

          <header className="relative flex items-center justify-between gap-2 border-b border-[#EF4444]/20 pb-3">
            <span className="font-tabular rounded-lg bg-[#EF4444]/15 px-2.5 py-1 font-mono text-xs font-bold text-[#EF4444]">
              {attackCount} / {capacity}
            </span>
            <div className="flex items-center gap-2 text-right text-[#EF4444]">
              <div>
                <h2 className="font-display text-xl font-extrabold leading-none tracking-[-0.02em]">
                  Coming For You
                </h2>
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-80">
                  {attackFull
                    ? "SQUAD LOCKED (5/5)"
                    : defendFull
                      ? "MUST DRAFT HERE"
                      : "Click wing to assign"}
                </span>
              </div>
              <SwordsIcon size={20} />
            </div>
          </header>

          <div className="relative flex flex-1 flex-col justify-center gap-2.5">
            {renderSlots("attack", true)}
          </div>
        </div>
      </div>
    </div>
  );
}
