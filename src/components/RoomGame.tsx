import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import type { TwoBucketId } from "../engine/types.ts";
import type {
  CollectingRoomView,
  CountdownRoomView,
  RevealRoomView,
} from "../room-core/types.ts";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface RoomGameProps {
  view: CountdownRoomView | CollectingRoomView | RevealRoomView;
  onChoice: (bucket: TwoBucketId) => void;
  onLeave: () => void;
}

// >>> COUNTDOWN HOOK
function useSecondsLeft(phaseEndsAt: number | null, paused: boolean): number | null {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (phaseEndsAt === null || paused) {
      return;
    }
    setNow(Date.now());
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 200);
    return () => window.clearInterval(id);
  }, [phaseEndsAt, paused]);

  if (phaseEndsAt === null) {
    return null;
  }
  return Math.max(0, Math.ceil((phaseEndsAt - now) / 1_000));
}

// >>> COMPONENT
export function RoomGame({ view, onChoice, onLeave }: RoomGameProps) {
  const secondsLeft = useSecondsLeft(view.phaseEndsAt, view.paused);

  // Keyboard shortcuts during collecting.
  useEffect(() => {
    if (view.phase !== "collecting" || view.viewerRole !== "player" || view.viewerLocked || view.paused) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "c" || event.key === "ArrowLeft") {
        event.preventDefault();
        onChoice("cut");
      } else if (key === "k" || event.key === "ArrowRight") {
        event.preventDefault();
        onChoice("keep");
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [view, onChoice]);

  // >>> COUNTDOWN VIEW
  if (view.phase === "countdown") {
    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col items-center justify-center gap-4 overflow-hidden px-4 text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-gold">
          {view.config.packTitle}
        </p>
        <div className="font-tabular font-display text-8xl font-extrabold text-accent">
          {secondsLeft !== null && secondsLeft > 0 ? secondsLeft : "GO"}
        </div>
        <p className="font-mono text-xs uppercase tracking-widest text-zinc-400">
          {view.totalItems} blind cards incoming
        </p>
      </div>
    );
  }

  // >>> REVEAL VIEW (3 S SYNCHRONIZED REVEAL)
  if (view.phase === "reveal") {
    const announcement = `Card ${view.turn + 1}: ${view.item.name}. ${view.entries
      .map((e) => `${e.name} chose ${e.choice}`)
      .join(". ")}.`;

    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
        <header className="flex shrink-0 items-center justify-between gap-2">
          <button
            type="button"
            onClick={onLeave}
            className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-card"
          >
            Leave
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-gold">
              Synchronized Reveal
            </div>
            <div className="font-tabular font-mono text-xs font-bold text-card">
              CARD {view.turn + 1} / {view.totalItems}
            </div>
          </div>
          <SoundToggle />
        </header>

        <div className="shrink-0 rounded-xl border border-zinc-800 bg-surface px-3 py-2.5">
          <p className="font-display text-lg font-extrabold leading-tight text-card">
            {view.item.name}
          </p>
          {view.viewerRoundMatchPercent !== null && (
            <p className="font-tabular mt-0.5 font-mono text-[11px] text-gold">
              Round match: {view.viewerRoundMatchPercent}%
              {view.viewerMatchPercent !== null
                ? `  |  Overall: ${view.viewerMatchPercent}%`
                : ""}
            </p>
          )}
        </div>

        {view.viewerForcedBanner !== null && (
          <div className="shrink-0 rounded-lg border border-gold bg-surface px-3 py-1 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-gold">
            {view.viewerForcedBanner}
          </div>
        )}

        <main className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden py-1">
          {view.entries.map((entry, idx) => (
            <motion.div
              key={entry.playerId}
              initial={{ opacity: 0, rotateX: -70 }}
              animate={{ opacity: 1, rotateX: 0 }}
              transition={{ delay: idx * 0.12, duration: 0.3 }}
              className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-surface px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate font-display text-sm font-bold text-card">
                  {entry.name}
                </span>
                {entry.forced && (
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-gold">
                    Forced
                  </span>
                )}
              </div>
              <span
                className={`rounded-lg px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider ${
                  entry.choice === "keep"
                    ? "bg-emerald text-canvas"
                    : "bg-crimson text-white"
                }`}
              >
                {entry.choice === "keep" ? "KEEP" : "CUT"}
              </span>
            </motion.div>
          ))}
        </main>

        <div className="shrink-0 text-center font-mono text-xs text-zinc-400">
          Next card in{" "}
          <span className="font-tabular font-bold text-gold">
            {secondsLeft ?? 0} s
          </span>
        </div>

        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </div>
      </div>
    );
  }

  // >>> COLLECTING VIEW (NO-SCROLL 360x640)
  const lockedCount = view.players.filter((p) => p.lockedIn).length;
  const isPlayer = view.viewerRole === "player";

  return (
    <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
      <header className="flex shrink-0 items-center justify-between gap-2">
        <button
          type="button"
          onClick={onLeave}
          className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-card"
        >
          Leave
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-xs font-bold text-zinc-300">
            {view.config.packTitle}
          </div>
          <div className="font-tabular font-mono text-xs font-bold text-gold">
            CARD {view.turn + 1} / {view.totalItems}
            {secondsLeft !== null && !view.paused ? `  |  ${secondsLeft}s` : ""}
          </div>
        </div>

        <SoundToggle />
      </header>

      {view.paused && (
        <div
          role="status"
          className="shrink-0 rounded-lg border border-gold bg-surface px-3 py-1 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-gold"
        >
          Paused: waiting for players to reconnect
        </div>
      )}

      {/* >>> LOCK-IN STATUS STRIP (NEVER SHOWS CHOICES) */}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800 bg-surface px-2.5 py-2">
        <span className="font-tabular mr-1 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-400">
          Locked {lockedCount}/{view.players.length}
        </span>
        {view.players.map((p) => (
          <span
            key={p.playerId}
            className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
              p.lockedIn
                ? "bg-gold text-canvas"
                : !p.connected
                  ? "border border-crimson text-crimson"
                  : "border border-zinc-700 text-zinc-400"
            }`}
          >
            {p.name.slice(0, 6)}
            {p.lockedIn ? " [OK]" : !p.connected ? " [OFF]" : ""}
          </span>
        ))}
      </div>

      {/* >>> VIEWER COUNTERS */}
      {isPlayer && (
        <div className="grid shrink-0 grid-cols-2 gap-2">
          <div className="flex min-h-10 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3">
            <span className="font-mono text-xs font-bold text-crimson">CUT</span>
            <span className="font-tabular font-mono text-xs font-bold text-card">
              {view.viewerCutCount} / 5
            </span>
          </div>
          <div className="flex min-h-10 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3">
            <span className="font-mono text-xs font-bold text-emerald">KEEP</span>
            <span className="font-tabular font-mono text-xs font-bold text-card">
              {view.viewerKeepCount} / 5
            </span>
          </div>
        </div>
      )}

      {/* >>> CARD STAGE */}
      <main
        className="relative flex min-h-0 flex-1 items-center justify-center py-0.5"
        style={{ perspective: "1000px" }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={`${view.turn}-${view.currentItem.id}`}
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
              id={view.currentItem.id}
              name={view.currentItem.name}
              subtitle={view.currentItem.subtitle}
              tags={view.currentItem.tags}
            />
          </motion.div>
        </AnimatePresence>
      </main>

      {/* >>> CONTROLS */}
      {!isPlayer ? (
        <div className="shrink-0 rounded-xl border border-zinc-800 bg-surface px-4 py-3 text-center font-mono text-xs font-bold uppercase tracking-wider text-zinc-400">
          Spectating — waiting for players to lock in
        </div>
      ) : view.viewerLocked ? (
        <div className="flex shrink-0 flex-col gap-1.5">
          {view.viewerForced !== null && (
            <div className="rounded-lg border border-gold bg-surface px-3 py-1 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-gold">
              {view.viewerForced.banner} (Auto-locked)
            </div>
          )}
          <div className="flex min-h-14 items-center justify-center rounded-xl border border-gold bg-surface px-4 font-display text-base font-extrabold uppercase tracking-wide text-gold">
            Locked In — Waiting for Room
          </div>
        </div>
      ) : (
        <div className="grid shrink-0 grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={view.paused}
            onClick={() => onChoice("cut")}
            className="min-h-14 rounded-xl bg-crimson px-4 font-display text-lg font-extrabold uppercase tracking-wide text-white active:scale-[0.98] disabled:opacity-40"
          >
            CUT
          </button>
          <button
            type="button"
            disabled={view.paused}
            onClick={() => onChoice("keep")}
            className="min-h-14 rounded-xl bg-emerald px-4 font-display text-lg font-extrabold uppercase tracking-wide text-canvas active:scale-[0.98] disabled:opacity-40"
          >
            KEEP
          </button>
        </div>
      )}

      <div aria-live="polite" aria-atomic="true" className="sr-only">
        Card {view.turn + 1}: {view.currentItem.name}. {lockedCount} of {view.players.length} locked in.
      </div>
    </div>
  );
}
