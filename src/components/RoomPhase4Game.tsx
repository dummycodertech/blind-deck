import { motion } from "motion/react";
import { useEffect, useState } from "react";
import type {
  CollectingRoomView,
  Phase4ClientAction,
  RevealRoomView,
} from "../room-core/types.ts";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface RoomPhase4GameProps {
  view: CollectingRoomView | RevealRoomView;
  onAction: (turn: number, action: Phase4ClientAction) => void;
  onLeave: () => void;
}

// >>> COUNTDOWN HOOK
function useSecondsLeft(phaseEndsAt: number | null, paused: boolean): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phaseEndsAt === null || paused) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [phaseEndsAt, paused]);
  if (phaseEndsAt === null) return null;
  return Math.max(0, Math.ceil((phaseEndsAt - now) / 1_000));
}

// >>> COMPONENT
export function RoomPhase4Game({
  view,
  onAction,
  onLeave,
}: RoomPhase4GameProps) {
  const secondsLeft = useSecondsLeft(view.phaseEndsAt, view.paused);

  // >>> REVEAL PHASE
  if (view.phase === "reveal") {
    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
        <header className="flex shrink-0 items-center justify-between gap-2">
          <button type="button" onClick={onLeave} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card">
            Leave
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
              Synchronized Reveal
            </div>
            <div className="font-tabular font-mono text-xs font-bold text-card">
              ROUND {view.turn + 1} / {view.totalItems}
            </div>
          </div>
          <SoundToggle />
        </header>

        <div className="shrink-0 rounded-xl border border-zinc-800 bg-surface px-3 py-2">
          <p className="font-display text-lg font-extrabold text-card">{view.item.name}</p>
        </div>

        <main className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto py-1">
          {view.placementReveals?.map((entry, idx) => (
            <motion.div
              key={entry.playerId}
              initial={{ opacity: 0, rotateX: -65 }}
              animate={{ opacity: 1, rotateX: 0 }}
              transition={{ delay: idx * 0.12, duration: 0.25 }}
              className="flex min-h-12 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3 py-2"
            >
              <span className="truncate font-display text-sm font-bold text-card">
                {entry.name}
                {entry.forced ? " [FORCED]" : ""}
              </span>
              <span className="rounded-lg bg-gold px-2.5 py-1 font-mono text-xs font-bold text-canvas">
                {entry.slotLabel}
              </span>
            </motion.div>
          ))}

          {view.briefcaseReveals?.map((entry, idx) => {
            const locked = entry.round.cases.find((c) => c.caseIndex === entry.round.lockedCaseIndex);
            return (
              <motion.div
                key={entry.playerId}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.12, duration: 0.25 }}
                className="rounded-xl border border-zinc-800 bg-surface px-3 py-2"
              >
                <div className="flex items-center justify-between font-mono text-[10px] font-bold text-gold">
                  <span>{entry.name}</span>
                  <span>
                    {entry.round.swappedCaseIndex !== null
                      ? `Swapped #${entry.round.originalCaseIndex + 1} -> #${entry.round.swappedCaseIndex + 1}`
                      : `Locked #${entry.round.originalCaseIndex + 1}`}
                  </span>
                </div>
                <p className="font-display text-sm font-extrabold text-card">
                  {locked?.option.name ?? "Case locked"}
                  {locked !== undefined ? ` ($${locked.option.cost})` : ""}
                </p>
              </motion.div>
            );
          })}

          {view.budgetReveals?.map((entry, idx) => (
            <motion.div
              key={entry.playerId}
              initial={{ opacity: 0, rotateX: -65 }}
              animate={{ opacity: 1, rotateX: 0 }}
              transition={{ delay: idx * 0.12, duration: 0.25 }}
              className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-surface px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] font-bold text-zinc-400">
                  {entry.name}{entry.autoBuy ? " [AUTO $1]" : ""}
                </div>
                <div className="truncate font-display text-sm font-extrabold text-card">
                  {entry.optionName}
                </div>
              </div>
              <span className="font-tabular shrink-0 rounded-lg bg-gold px-2.5 py-1 font-mono text-xs font-bold text-canvas">
                ${entry.cost}
              </span>
            </motion.div>
          ))}
        </main>

        <div className="shrink-0 text-center font-mono text-xs text-zinc-400">
          Next round in <span className="font-tabular font-bold text-gold">{secondsLeft ?? 0} s</span>
        </div>
      </div>
    );
  }

  // >>> COLLECTING PHASE (NO-SCROLL 360x640)
  const lockedCount = view.players.filter((p) => p.lockedIn).length;
  const isPlayer = view.viewerRole === "player";

  return (
    <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
      <header className="flex shrink-0 items-center justify-between gap-2">
        <button type="button" onClick={onLeave} className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card">
          Leave
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-xs font-bold text-zinc-300">{view.config.packTitle}</div>
          <div className="font-tabular font-mono text-xs font-bold text-gold">
            {view.turn + 1} / {view.totalItems}
            {secondsLeft !== null && !view.paused ? `  |  ${secondsLeft}s` : ""}
          </div>
        </div>
        <SoundToggle />
      </header>

      {view.paused && (
        <div role="status" className="shrink-0 rounded-lg border border-gold bg-surface px-3 py-1 text-center font-mono text-[10px] font-bold uppercase text-gold">
          Paused: waiting for players to reconnect
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800 bg-surface px-2.5 py-1.5">
        <span className="font-tabular mr-1 font-mono text-[10px] font-bold text-zinc-400">
          Locked {lockedCount}/{view.players.length}
        </span>
        {view.players.map((p) => (
          <span
            key={p.playerId}
            className={`max-w-28 truncate rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
              p.lockedIn
                ? "bg-gold text-canvas"
                : !p.connected
                  ? "border border-crimson text-crimson"
                  : "border border-zinc-700 text-zinc-400"
            }`}
          >
            {p.name}
          </span>
        ))}
      </div>

      {/* >>> PLACEMENT MODE */}
      {view.placement !== undefined && (
        <>
          <main className="relative flex min-h-0 flex-1 items-center justify-center py-0.5">
            {view.placement.currentItem !== null && (
              <MonogramCard
                id={view.placement.currentItem.id}
                name={view.placement.currentItem.name}
                subtitle={view.placement.currentItem.subtitle}
                tags={view.placement.currentItem.tags}
              />
            )}
          </main>
          {!isPlayer ? (
            <div className="shrink-0 rounded-xl border border-zinc-800 bg-surface px-4 py-3 text-center font-mono text-xs uppercase text-zinc-400">
              Spectating
            </div>
          ) : view.viewerLocked ? (
            <div className="flex min-h-14 shrink-0 items-center justify-center rounded-xl border border-gold bg-surface font-mono text-xs font-bold uppercase text-gold">
              Locked In — Waiting for Room
            </div>
          ) : (
            <div
              className={`grid shrink-0 gap-1.5 ${
                view.placement.config.isRankMode ? "grid-cols-5" : "grid-cols-3"
              }`}
            >
              {view.placement.slots.map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  disabled={view.paused || slot.isFull}
                  onClick={() => onAction(view.turn, { type: "placeSlot", slotId: slot.id })}
                  className={`font-tabular flex min-h-12 flex-col items-center justify-center rounded-xl border px-1 font-mono text-xs font-bold ${
                    slot.isFull
                      ? "border-zinc-800 bg-canvas text-zinc-600"
                      : slot.isOnlyRemainingSlot
                        ? "border-gold bg-gold text-canvas"
                        : "border-zinc-700 bg-surface text-card"
                  }`}
                >
                  <span>{slot.label}</span>
                  <span className="text-[10px]">
                    {slot.isFull ? "FULL" : `${slot.items.length}${slot.capacity !== null ? `/${slot.capacity}` : ""}`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* >>> BRIEFCASE MODE */}
      {view.briefcase !== undefined && (
        <>
          <div className="shrink-0 text-center font-mono text-xs text-zinc-300">
            {view.briefcase.currentLabel} —{" "}
            {view.viewerLocked
              ? "Case locked! Waiting for room..."
              : view.briefcase.openedCaseIndex === null
                ? "Open 1 closed case"
                : `Case ${view.briefcase.openedCaseIndex + 1} open — Lock or Swap`}
          </div>
          <main className="grid min-h-0 flex-1 grid-cols-2 gap-2 py-0.5">
            {view.briefcase.cases.map((c) => {
              const isOpen = c.status === "opened";
              return (
                <button
                  key={c.caseIndex}
                  type="button"
                  disabled={!isPlayer || view.paused || view.viewerLocked || isOpen}
                  onClick={() =>
                    onAction(
                      view.turn,
                      view.briefcase?.openedCaseIndex === null
                        ? { type: "openCase", caseIndex: c.caseIndex }
                        : { type: "swapCase", caseIndex: c.caseIndex },
                    )
                  }
                  className={`flex flex-col items-center justify-center rounded-2xl border p-2.5 text-center ${
                    isOpen ? "border-gold bg-card text-[#151515]" : "border-zinc-700 bg-surface text-card"
                  }`}
                >
                  <span className="font-tabular font-mono text-[10px] font-bold text-gold">
                    {isOpen ? `OPEN #${c.caseNumber}` : `CASE ${c.caseNumber}`}
                  </span>
                  <span className="mt-1 font-display text-sm font-extrabold leading-tight">
                    {isOpen && c.item !== null
                      ? c.item.name
                      : view.briefcase?.openedCaseIndex !== null
                        ? "Tap to Swap"
                        : "Tap to Open"}
                  </span>
                </button>
              );
            })}
          </main>
          {isPlayer && !view.viewerLocked && view.briefcase.openedCaseIndex !== null && (
            <button
              type="button"
              disabled={view.paused}
              onClick={() => onAction(view.turn, { type: "lockCase" })}
              className="min-h-14 shrink-0 w-full rounded-xl bg-emerald px-4 font-display text-base font-extrabold uppercase text-canvas"
            >
              Lock Case {view.briefcase.openedCaseIndex + 1}
            </button>
          )}
        </>
      )}

      {/* >>> BUDGET MODE */}
      {view.budget !== undefined && (
        <>
          <div className="grid shrink-0 grid-cols-2 gap-2">
            <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-1">
              <span className="font-mono text-[10px] uppercase text-zinc-400">Wallet</span>
              <div className="font-tabular font-mono text-lg font-bold text-emerald">
                ${view.budget.wallet}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-1">
              <span className="font-mono text-[10px] uppercase text-zinc-400">Max This Level</span>
              <div className="font-tabular font-mono text-lg font-bold text-gold">
                ${view.budget.maxAffordable}
              </div>
            </div>
          </div>

          {!isPlayer ? (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-zinc-800 bg-surface font-mono text-xs uppercase text-zinc-400">
              Spectating — {view.budget.currentLabel}
            </div>
          ) : view.viewerLocked ? (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-gold bg-surface font-mono text-xs font-bold uppercase text-gold">
              Choice Locked — Waiting for Room
            </div>
          ) : (
            <main className="flex min-h-0 flex-1 flex-col gap-1.5 py-0.5">
              {view.budget.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={view.paused || !opt.affordable}
                  onClick={() => onAction(view.turn, { type: "buyOption", optionId: opt.id })}
                  className={`flex min-h-12 flex-1 items-center justify-between gap-2 rounded-xl border px-3 text-left ${
                    opt.affordable
                      ? "border-zinc-700 bg-card text-[#151515]"
                      : "border-zinc-800 bg-surface text-zinc-500 opacity-60"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-sm font-extrabold">{opt.name}</div>
                    {!opt.affordable && opt.disabledLabel !== null && (
                      <div className="font-mono text-[9px] font-bold uppercase text-crimson">
                        {opt.disabledLabel}
                      </div>
                    )}
                  </div>
                  <span className="font-tabular shrink-0 rounded-lg bg-canvas px-2.5 py-1.5 font-mono text-xs font-bold text-gold">
                    ${opt.cost}
                  </span>
                </button>
              ))}
            </main>
          )}
        </>
      )}
    </div>
  );
}
