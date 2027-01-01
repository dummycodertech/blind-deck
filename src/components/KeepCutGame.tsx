import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import type { TwoBucketId, TwoBucketView } from "../engine/types.ts";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface KeepCutGameProps {
  packTitle: string;
  view: TwoBucketView;
  versionMismatch: boolean;
  requestedVersion: number | null;
  loadedVersion: number;
  lastActionError: string | null;
  onPlace: (bucket: TwoBucketId) => void;
  onHome: () => void;
}

// >>> COMPONENT
export function KeepCutGame({
  packTitle,
  view,
  versionMismatch,
  requestedVersion,
  loadedVersion,
  lastActionError,
  onPlace,
  onHome,
}: KeepCutGameProps) {
  const lastActedIndexRef = useRef<number>(-1);
  const currentItem = view.currentItem;
  const forced = view.forced;

  function triggerPlace(bucket: TwoBucketId) {
    if (view.isOver || currentItem === null) {
      return;
    }
    if (forced !== null && forced.bucket !== bucket) {
      return;
    }
    if (lastActedIndexRef.current === view.currentIndex) {
      return;
    }
    lastActedIndexRef.current = view.currentIndex;
    onPlace(bucket);
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      const key = event.key.toLowerCase();
      if (forced !== null) {
        if (
          event.key === "Enter" ||
          event.key === " " ||
          (forced.bucket === "keep" && (key === "k" || event.key === "ArrowRight")) ||
          (forced.bucket === "cut" && (key === "c" || event.key === "ArrowLeft"))
        ) {
          // Do not double-fire if a button already has focus on Enter/Space.
          if (
            (event.key === "Enter" || event.key === " ") &&
            target?.tagName === "BUTTON"
          ) {
            return;
          }
          event.preventDefault();
          triggerPlace(forced.bucket);
        }
        return;
      }

      if (key === "c" || event.key === "ArrowLeft") {
        event.preventDefault();
        triggerPlace("cut");
      } else if (key === "k" || event.key === "ArrowRight") {
        event.preventDefault();
        triggerPlace("keep");
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  const liveMessage =
    currentItem === null
      ? "Round complete."
      : forced !== null
        ? `Card ${view.currentIndex + 1} of ${view.totalItems}: ${currentItem.name}. ${forced.banner}.`
        : `Card ${view.currentIndex + 1} of ${view.totalItems}: ${currentItem.name}.`;

  const displayIndex = Math.min(view.currentIndex + 1, view.totalItems);

  return (
    <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
      {/* >>> TOP BAR */}
      <header className="flex shrink-0 items-center justify-between gap-2">
        <button
          type="button"
          onClick={onHome}
          aria-label="Back to home"
          className="flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase tracking-wider text-card hover:border-gold"
        >
          &lt; Hub
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-sm font-bold leading-tight text-card">
            {packTitle}
          </div>
          <div className="font-tabular font-mono text-xs font-bold tracking-wider text-gold">
            CARD {displayIndex} / {view.totalItems}
          </div>
        </div>

        <SoundToggle />
      </header>

      {/* >>> VERSION WARNING */}
      {versionMismatch && requestedVersion !== null && (
        <div
          role="status"
          className="shrink-0 rounded-lg border border-gold/60 bg-surface px-3 py-1.5 text-center font-mono text-[10px] font-bold text-gold"
        >
          Pack v{loadedVersion} loaded (link asked for v{requestedVersion}); deck may differ.
        </div>
      )}

      {/* >>> BUCKET COUNTERS */}
      <div className="grid shrink-0 grid-cols-2 gap-2">
        <div className="flex min-h-11 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-crimson">
            CUT
          </span>
          <span className="font-tabular font-mono text-sm font-bold text-card">
            {view.cutCount} / {view.cutCapacity}
          </span>
        </div>
        <div className="flex min-h-11 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3">
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-emerald">
            KEEP
          </span>
          <span className="font-tabular font-mono text-sm font-bold text-card">
            {view.keepCount} / {view.keepCapacity}
          </span>
        </div>
      </div>

      {/* >>> ACTIVE CARD STAGE */}
      <main
        className="relative flex min-h-0 flex-1 items-center justify-center py-1"
        style={{ perspective: "1000px" }}
      >
        <AnimatePresence mode="wait">
          {currentItem !== null && (
            <motion.div
              key={`${view.currentIndex}-${currentItem.id}`}
              initial={{ rotateY: -86, opacity: 0, scale: 0.96 }}
              animate={{
                rotateY: 0,
                opacity: 1,
                scale: 1,
                transition: { duration: 0.34, ease: [0.22, 1, 0.36, 1] },
              }}
              exit={{
                rotateY: 75,
                opacity: 0,
                scale: 0.94,
                transition: { duration: 0.16, ease: "easeIn" },
              }}
              className="backface-hidden h-full w-full"
            >
              <MonogramCard
                id={currentItem.id}
                name={currentItem.name}
                subtitle={currentItem.subtitle}
                tags={currentItem.tags}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* >>> SEQUENCE PROGRESS STRIP */}
      <div
        aria-label="Choice progress"
        className="grid shrink-0 grid-cols-10 gap-1"
      >
        {Array.from({ length: view.totalItems }, (_, idx) => {
          const code = view.sequence[idx];
          const isCurrent = idx === view.currentIndex;
          const slotClass =
            code === view.config.keepCode
              ? "bg-emerald text-canvas"
              : code === view.config.cutCode
                ? "bg-crimson text-card"
                : isCurrent
                  ? "border border-gold bg-surface text-gold"
                  : "bg-surface text-zinc-600";
          return (
            <div
              key={idx}
              className={`font-tabular flex h-6 items-center justify-center rounded-md font-mono text-[11px] font-bold ${slotClass}`}
            >
              {code ?? (isCurrent ? "*" : "-")}
            </div>
          );
        })}
      </div>

      {/* >>> ACTION OR FORCED CONFIRM */}
      {lastActionError !== null && (
        <p role="alert" className="shrink-0 text-center font-mono text-xs text-crimson">
          {lastActionError}
        </p>
      )}

      {forced !== null ? (
        <div className="flex shrink-0 flex-col gap-2">
          <div
            className={`rounded-xl border px-3 py-1.5 text-center font-mono text-xs font-bold uppercase tracking-[0.16em] ${
              forced.bucket === "keep"
                ? "border-emerald bg-surface text-emerald"
                : "border-crimson bg-surface text-crimson"
            }`}
          >
            {forced.banner}
          </div>
          <button
            type="button"
            onClick={() => triggerPlace(forced.bucket)}
            className={`min-h-14 w-full rounded-xl px-4 font-display text-lg font-extrabold uppercase tracking-wide transition-transform active:scale-[0.98] ${
              forced.bucket === "keep"
                ? "bg-emerald text-canvas"
                : "bg-crimson text-white"
            }`}
          >
            {forced.bucket === "keep"
              ? "Lock Forced Keep"
              : "Confirm Auto-Cut"}
          </button>
        </div>
      ) : (
        <div className="grid shrink-0 grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => triggerPlace("cut")}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-crimson px-4 font-display text-lg font-extrabold uppercase tracking-wide text-white transition-transform active:scale-[0.98]"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
            <span>{view.config.cutLabel}</span>
          </button>
          <button
            type="button"
            onClick={() => triggerPlace("keep")}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-emerald px-4 font-display text-lg font-extrabold uppercase tracking-wide text-canvas transition-transform active:scale-[0.98]"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>{view.config.keepLabel}</span>
          </button>
        </div>
      )}

      {/* >>> SCREEN READER ANNOUNCER */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveMessage}
      </div>
    </div>
  );
}
