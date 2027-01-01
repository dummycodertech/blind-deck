import { useEffect, useRef, useState, type ReactNode } from "react";
import type { TwoBucketId, TwoBucketPublicItem } from "../../engine/types.ts";
import { EntityBadge } from "../ui/EntityBadge.tsx";

// >>> TYPES
export interface KeepCutDeskProps {
  packId: string;
  currentItem: TwoBucketPublicItem | null;
  currentIndex: number; // 0-based
  totalItems: number;
  keptItems: readonly TwoBucketPublicItem[];
  cutItems: readonly TwoBucketPublicItem[];
  keepCount: number;
  cutCount: number;
  keepCapacity?: number | undefined;
  cutCapacity?: number | undefined;
  forcedBucket?: TwoBucketId | null | undefined;
  forcedBanner?: string | null | undefined;
  onPlace: (bucket: TwoBucketId) => void;
  disabled?: boolean | undefined;
  lockedMessage?: string | null | undefined;
  errorMessage?: string | null | undefined;
  roomStrip?: ReactNode;
  instantCommit?: boolean | undefined;
}

const CUT_SKEWS = [
  "-1.8deg",
  "1.3deg",
  "-1.0deg",
  "1.6deg",
  "-1.3deg",
] as const;

// >>> COMPONENT
export function KeepCutDesk({
  packId,
  currentItem,
  currentIndex,
  totalItems,
  keptItems,
  cutItems,
  keepCount,
  cutCount,
  keepCapacity = 5,
  cutCapacity = 5,
  forcedBucket = null,
  forcedBanner = null,
  onPlace,
  disabled = false,
  lockedMessage = null,
  errorMessage = null,
  roomStrip,
  instantCommit = false,
}: KeepCutDeskProps) {
  const [stampFlash, setStampFlash] = useState<TwoBucketId | null>(null);
  const committingRef = useRef<number | null>(null);
  const stampTimerRef = useRef<number | null>(null);

  useEffect(() => {
    committingRef.current = null;
    setStampFlash(null);
  }, [currentIndex]);

  useEffect(() => {
    return () => {
      if (stampTimerRef.current !== null) {
        window.clearTimeout(stampTimerRef.current);
      }
    };
  }, []);

  const keepFull = keepCount >= keepCapacity || forcedBucket === "cut";
  const cutFull = cutCount >= cutCapacity || forcedBucket === "keep";
  const canKeep = !disabled && !keepFull && currentItem !== null;
  const canCut = !disabled && !cutFull && currentItem !== null;
  const keepLeft = Math.max(0, keepCapacity - keepCount);
  const cutLeft = Math.max(0, cutCapacity - cutCount);
  const remaining = Math.max(0, totalItems - currentIndex - 1);
  const stackLayers = Math.min(remaining, 3);

  function commitChoice(bucket: TwoBucketId) {
    if (disabled || currentItem === null) return;
    if (bucket === "keep" && !canKeep) return;
    if (bucket === "cut" && !canCut) return;
    if (committingRef.current === currentIndex) return;
    committingRef.current = currentIndex;

    if (instantCommit) {
      onPlace(bucket);
      return;
    }

    setStampFlash(bucket);
    stampTimerRef.current = window.setTimeout(() => {
      stampTimerRef.current = null;
      setStampFlash(null);
      onPlace(bucket);
    }, 150);
  }

  // Desktop keyboard: ArrowLeft / X / C = Cut, ArrowRight / K = Keep.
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
      if ((event.key === "ArrowLeft" || key === "x" || key === "c") && canCut) {
        event.preventDefault();
        commitChoice("cut");
      } else if ((event.key === "ArrowRight" || key === "k") && canKeep) {
        event.preventDefault();
        commitChoice("keep");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const liveMessage =
    currentItem === null
      ? "Waiting."
      : forcedBanner !== null
        ? `Card ${currentIndex + 1} of ${totalItems}: ${currentItem.name}. ${forcedBanner}.`
        : `Card ${currentIndex + 1} of ${totalItems}: ${currentItem.name}.`;

  return (
    <div className="mx-auto flex w-full max-w-4xl min-h-0 flex-1 flex-col justify-between gap-2 overflow-hidden px-2.5 pb-2.5 pt-2 sm:gap-3 sm:px-5 sm:pb-4 sm:pt-3">
      {roomStrip}

      {/* >>> UPPER ZONE: KEEP 5 TROPHY BENCH */}
      <section aria-label="Your starting 5 keep bench" className="shrink-0">
        <div className="mb-1.5 flex items-center justify-between px-0.5">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#22C55E]">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="#F5C438" aria-hidden="true">
              <path d="M5 18h14l1-11-5 4-3-6-3 6-5-4 1 11z" />
            </svg>
            <span>Your Starting 5</span>
          </span>
          <span className="font-tabular rounded-md border border-[#22C55E]/35 bg-[#22C55E]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#22C55E]">
            {keepCount} / {keepCapacity} KEPT
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5 sm:gap-3">
          {Array.from({ length: keepCapacity }).map((_, idx) => {
            const item = keptItems[idx] ?? null;
            const isPlaceholder = item === null && idx < keepCount;
            if (item !== null || isPlaceholder) {
              return (
                <div
                  key={item !== null ? item.id : `keep-ph-${idx}`}
                  className="keep-pop-flash relative flex h-[78px] flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-[#22C55E]/45 bg-[#24211E] px-1 pt-1.5 text-center shadow-[0_3px_0_#090807] sm:h-[94px] sm:gap-1.5 sm:px-2"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[3px]"
                    style={{ background: "linear-gradient(90deg, #22C55E 0%, #F5C438 100%)" }}
                  />
                  {item !== null ? (
                    <>
                      <span className="sm:hidden">
                        <EntityBadge name={item.name} packId={packId} tags={item.tags} image={item.image} accentColor="#22C55E" size="xs" />
                      </span>
                      <span className="hidden sm:inline-flex">
                        <EntityBadge name={item.name} packId={packId} tags={item.tags} image={item.image} accentColor="#22C55E" size="sm" />
                      </span>
                      <span className="line-clamp-2 w-full font-display text-[10px] font-extrabold leading-[1.1] text-[#F5F0E6] sm:text-xs">
                        {item.name}
                      </span>
                    </>
                  ) : (
                    <span className="font-mono text-[9px] font-bold uppercase text-[#22C55E]">
                      KEPT
                    </span>
                  )}
                </div>
              );
            }
            return (
              <div
                key={`keep-empty-${idx}`}
                className="flex h-[78px] flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#161412] sm:h-[94px]"
              >
                <span className="font-tabular font-mono text-[11px] font-bold text-[#6E685F]">
                  {String(idx + 1).padStart(2, "0")}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* >>> CENTER ZONE: COLLECTIBLE TRADING CARD + DECISION BAR */}
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3">
        <div className="relative w-full max-w-[360px] pb-3">
          {/* Layered offset deck backs matching remaining cards */}
          {stackLayers >= 3 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 top-0 rounded-2xl border border-white/10 bg-[#181614]"
              style={{ transform: "translateY(12px) scale(0.94)" }}
            />
          )}
          {stackLayers >= 2 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 top-0 rounded-2xl border border-white/12 bg-[#201D1A]"
              style={{ transform: "translateY(6px) scale(0.97)" }}
            />
          )}
          {stackLayers >= 1 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 top-0 rounded-2xl border border-white/14 bg-[#27231F]"
              style={{ transform: "translateY(3px) scale(0.985)" }}
            />
          )}

          {currentItem !== null ? (
            <div
              key={`${currentIndex}-${currentItem.id}`}
              className="card-deal-in relative flex h-[218px] w-full flex-col overflow-hidden rounded-2xl border border-white/18 bg-[#F4EFE6] text-[#161412] shadow-[0_7px_0_#090807] sm:h-[268px]"
            >
              {/* Top 4px pack accent ribbon */}
              <div
                aria-hidden="true"
                className="h-1 w-full shrink-0"
                style={{ background: "linear-gradient(90deg, #FF5A1F 0%, #F5C438 100%)" }}
              />

              {/* Upper crest window (~46% of card height) */}
              <div
                className="relative flex flex-[0.95] flex-col justify-between overflow-hidden px-3.5 py-2.5 text-[#F5F0E6]"
                style={{
                  backgroundColor: "#1B1917",
                  backgroundImage:
                    "radial-gradient(circle at 50% 55%, rgba(245, 196, 56, 0.14), transparent 65%), repeating-linear-gradient(-45deg, rgba(244,239,230,0.03) 0px, rgba(244,239,230,0.03) 6px, transparent 6px, transparent 14px)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-tabular rounded bg-black/40 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#F5C438]">
                    CARD {String(currentIndex + 1).padStart(2, "0")} / {String(totalItems).padStart(2, "0")}
                  </span>
                  <div className="flex items-center gap-1">
                    {currentItem.tags.slice(0, 2).map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#F5F0E6]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Centered crest flanked by subtle geometric lines */}
                <div className="my-auto flex items-center justify-center gap-3">
                  <span aria-hidden="true" className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#F5C438]/45" />
                  <span className="sm:hidden">
                    <EntityBadge name={currentItem.name} packId={packId} tags={currentItem.tags} image={currentItem.image} size="md" />
                  </span>
                  <span className="hidden sm:inline-flex">
                    <EntityBadge name={currentItem.name} packId={packId} tags={currentItem.tags} image={currentItem.image} size="lg" />
                  </span>
                  <span aria-hidden="true" className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#F5C438]/45" />
                </div>
              </div>

              {/* Lower archival paper body */}
              <div className="flex flex-[1.05] flex-col justify-between bg-[#F4EFE6] px-4 py-2.5 sm:py-3">
                <div className="my-auto">
                  <h2 className="line-clamp-2 font-display text-[22px] font-extrabold leading-[1.06] tracking-[-0.03em] text-[#161412] sm:text-[26px]">
                    {currentItem.name}
                  </h2>
                  {currentItem.subtitle !== undefined && currentItem.subtitle.length > 0 && (
                    <p className="mt-1 line-clamp-2 font-sans text-xs font-medium leading-snug text-[#5A544C] sm:text-sm">
                      {currentItem.subtitle}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-[#161412]/12 pt-1.5">
                  <span className="font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-[#6E685F]">
                    No Undo
                  </span>
                  <span className="h-2 w-2 rounded-full bg-[#FF5A1F]" aria-hidden="true" />
                </div>
              </div>

              {/* Angled ink rubber-stamp flash on lock */}
              {stampFlash !== null && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/20"
                >
                  <span
                    className={`stamp-slap rounded-lg border-4 px-5 py-1.5 font-display text-4xl font-extrabold uppercase tracking-widest ${
                      stampFlash === "keep"
                        ? "border-[#22C55E] bg-[#161412]/80 text-[#22C55E]"
                        : "border-[#EF4444] bg-[#161412]/80 text-[#EF4444]"
                    }`}
                  >
                    {stampFlash === "keep" ? "KEPT" : "CUT"}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-[218px] w-full items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-xs uppercase text-[var(--ink-secondary)] sm:h-[268px]">
              Waiting for reveal...
            </div>
          )}
        </div>

        {lockedMessage !== null && (
          <div className="w-full max-w-[360px] rounded-xl border border-[var(--accent-gold)]/60 bg-[var(--bg-surface)] px-3 py-1.5 text-center font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--accent-gold)]">
            {lockedMessage}
          </div>
        )}

        {errorMessage !== null && (
          <p role="alert" className="text-center font-mono text-[11px] text-[var(--accent-cut)]">
            {errorMessage}
          </p>
        )}

        {/* Forced banner hint */}
        {forcedBanner !== null && lockedMessage === null && (
          <div
            className={`w-full max-w-[360px] rounded-lg border px-3 py-1 text-center font-mono text-[10px] font-bold uppercase tracking-[0.14em] ${
              forcedBucket === "keep"
                ? "border-[#22C55E]/60 bg-[#22C55E]/12 text-[#22C55E]"
                : "border-[#EF4444]/60 bg-[#EF4444]/12 text-[#F87171]"
            }`}
          >
            {forcedBucket === "keep" ? "CUT PILE FULL — MUST KEEP" : "BENCH FULL — MUST CUT"}
          </div>
        )}

        {/* Physical Decision Bar directly beneath card */}
        <div className="grid w-full max-w-[360px] grid-cols-2 gap-3">
          <button
            type="button"
            disabled={!canCut}
            onClick={() => commitChoice("cut")}
            className={`btn-tactile flex h-[56px] flex-col items-center justify-center rounded-xl px-3 ${
              cutFull
                ? "border-white/10 bg-[#1B1917] text-[#6E685F] opacity-40"
                : forcedBucket === "cut"
                  ? "must-pick-red bg-[#EF4444] text-white"
                  : "border-[#EF4444]/40 bg-[#2A1717] text-[#F87171] hover:bg-[#DC2626] hover:text-white"
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-display text-base font-extrabold uppercase tracking-wide">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="18" y1="6" x2="6" y2="18" />
              </svg>
              <span>{cutCount >= cutCapacity ? "Pile Full" : "Cut"}</span>
            </span>
            <span className="font-tabular font-mono text-[9px] font-bold uppercase tracking-wider opacity-80">
              {cutCount >= cutCapacity ? "0 left" : `${cutLeft} left`}
            </span>
          </button>

          <button
            type="button"
            disabled={!canKeep}
            onClick={() => commitChoice("keep")}
            className={`btn-tactile flex h-[56px] flex-col items-center justify-center rounded-xl px-3 ${
              keepFull
                ? "border-white/10 bg-[#1B1917] text-[#6E685F] opacity-40"
                : forcedBucket === "keep"
                  ? "must-pick-green bg-[#22C55E] text-[#121110]"
                  : "bg-[#22C55E] text-[#121110] hover:brightness-105"
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-display text-base font-extrabold uppercase tracking-wide">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>{keepCount >= keepCapacity ? "Bench Full" : "Keep"}</span>
            </span>
            <span className="font-tabular font-mono text-[9px] font-bold uppercase tracking-wider opacity-80">
              {keepCount >= keepCapacity ? "0 left" : `${keepLeft} left`}
            </span>
          </button>
        </div>

        <p className="hidden text-center font-mono text-[9px] uppercase tracking-wider text-[var(--ink-muted)] lg:block">
          Keys: ArrowLeft / X = Cut  |  ArrowRight / K = Keep
        </p>
      </main>

      {/* >>> BOTTOM ZONE: THE CUT GRAVEYARD (REGRET TRAY) */}
      <section
        aria-label="Cut pile graveyard"
        className="shrink-0 rounded-2xl border border-white/8 bg-[#141211] px-2.5 py-2 sm:px-3.5 sm:py-2.5"
      >
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#EF4444]/85">
            Cut Pile
          </span>
          <span className="font-tabular font-mono text-[10px] font-bold text-[#6E685F]">
            {cutCount} / {cutCapacity} CUT
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
          {Array.from({ length: cutCapacity }).map((_, idx) => {
            const item = cutItems[idx] ?? null;
            const isPlaceholder = item === null && idx < cutCount;
            const skew = CUT_SKEWS[idx % CUT_SKEWS.length] ?? "0deg";

            if (item !== null || isPlaceholder) {
              return (
                <div
                  key={item !== null ? item.id : `cut-ph-${idx}`}
                  className="relative flex h-[54px] flex-col items-center justify-center gap-0.5 rounded-lg border border-[#EF4444]/25 bg-[#1B1817] px-1 text-center opacity-70 grayscale-[45%] sm:h-[62px] sm:flex-row sm:justify-start sm:gap-1.5 sm:px-2 sm:text-left"
                  style={{ transform: `rotate(${skew})` }}
                >
                  <span className="absolute -right-1 -top-1 rounded bg-[#DC2626] px-1 py-[1px] font-mono text-[7px] font-bold uppercase text-white">
                    CUT
                  </span>
                  {item !== null ? (
                    <>
                      <EntityBadge name={item.name} packId={packId} tags={item.tags} image={item.image} accentColor="#EF4444" size="xs" />
                      <span className="line-clamp-1 w-full font-sans text-[9px] font-semibold text-[#A8A095] line-through sm:text-[11px]">
                        {item.name}
                      </span>
                    </>
                  ) : (
                    <span className="font-mono text-[9px] font-bold text-[#6E685F] line-through">
                      CUT
                    </span>
                  )}
                </div>
              );
            }
            return (
              <div
                key={`cut-empty-${idx}`}
                className="flex h-[54px] items-center justify-center rounded-lg border border-dashed border-white/8 bg-[#12100F] sm:h-[62px]"
              >
                <span className="font-mono text-[9px] text-[#4D4740]">-</span>
              </div>
            );
          })}
        </div>
      </section>

      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveMessage}
      </div>
    </div>
  );
}
