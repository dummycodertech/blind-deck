import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { TwoBucketId, TwoBucketPublicItem } from "../engine/types.ts";
import type {
  CollectingRoomView,
  CountdownRoomView,
  RevealRoomView,
} from "../room-core/types.ts";
import { GameTopBar } from "./game/GameTopBar.tsx";
import { AttackDefendArena } from "./modes/AttackDefendArena.tsx";
import { KeepCutDesk } from "./modes/KeepCutDesk.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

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
  const isAttackDefend = view.config.mode === "attack_defend";
  const modeLabel = isAttackDefend ? "Attack vs. Defend" : "Keep 5 / Cut 5";
  const modeColor = isAttackDefend ? "#EF4444" : "#22C55E";

  // Local client-only history of viewer's own committed cards (never leaks others).
  const ownHistoryRef = useRef<{
    kept: TwoBucketPublicItem[];
    cut: TwoBucketPublicItem[];
    recordedTurns: Set<number>;
  }>({ kept: [], cut: [], recordedTurns: new Set<number>() });

  // Reset history on new countdown.
  useEffect(() => {
    if (view.phase === "countdown") {
      ownHistoryRef.current = {
        kept: [],
        cut: [],
        recordedTurns: new Set<number>(),
      };
    }
  }, [view.phase]);

  // Capture viewer's own choice when synchronized reveal arrives (handles auto-locks too).
  useEffect(() => {
    if (view.phase !== "reveal") return;
    if (ownHistoryRef.current.recordedTurns.has(view.turn)) return;
    const ownEntry = view.entries.find((e) => e.playerId === view.viewerId);
    if (ownEntry === undefined) return;
    ownHistoryRef.current.recordedTurns.add(view.turn);
    if (ownEntry.choice === "keep") {
      ownHistoryRef.current.kept = [...ownHistoryRef.current.kept, view.item];
    } else {
      ownHistoryRef.current.cut = [...ownHistoryRef.current.cut, view.item];
    }
  }, [view]);

  function handleLocalChoice(bucket: TwoBucketId) {
    if (view.phase === "collecting" && !ownHistoryRef.current.recordedTurns.has(view.turn)) {
      ownHistoryRef.current.recordedTurns.add(view.turn);
      if (bucket === "keep") {
        ownHistoryRef.current.kept = [...ownHistoryRef.current.kept, view.currentItem];
      } else {
        ownHistoryRef.current.cut = [...ownHistoryRef.current.cut, view.currentItem];
      }
    }
    onChoice(bucket);
  }

  // >>> COUNTDOWN VIEW
  if (view.phase === "countdown") {
    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col items-center justify-center gap-4 overflow-hidden px-4 text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-[var(--accent-gold)]">
          {view.config.packTitle}
        </p>
        <div className="font-tabular font-display text-8xl font-extrabold text-[var(--accent-brand)]">
          {secondsLeft !== null && secondsLeft > 0 ? secondsLeft : "GO"}
        </div>
        <p className="font-mono text-xs uppercase tracking-widest text-[var(--ink-secondary)]">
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
      <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
        <GameTopBar
          modeLabel={modeLabel}
          modeColor={modeColor}
          packTitle={view.config.packTitle}
          currentIndex={view.turn + 1}
          totalCount={view.totalItems}
          exitLabel="LEAVE"
          onExit={onLeave}
          secondsLeft={secondsLeft}
        />

        <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-3 overflow-hidden px-3 py-3 sm:px-5">
          <div className="card-paper flex shrink-0 items-center gap-3 rounded-2xl px-3.5 py-2.5">
            <EntityBadge
              name={view.item.name}
              packId={view.config.packSlug}
              tags={view.item.tags}
              accentColor={modeColor}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#6E685F]">
                Synchronized Reveal
              </div>
              <p className="truncate font-display text-lg font-extrabold leading-tight text-[#161412]">
                {view.item.name}
              </p>
              {view.viewerRoundMatchPercent !== null && (
                <p className="font-tabular font-mono text-[10px] font-bold text-[#5A544C]">
                  Round match: {view.viewerRoundMatchPercent}%
                  {view.viewerMatchPercent !== null
                    ? `  |  Overall: ${view.viewerMatchPercent}%`
                    : ""}
                </p>
              )}
            </div>
          </div>

          {view.viewerForcedBanner !== null && (
            <div className="shrink-0 rounded-xl border border-[var(--accent-gold)]/60 bg-[var(--bg-surface)] px-3 py-1.5 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--accent-gold)]">
              {view.viewerForcedBanner}
            </div>
          )}

          <main className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto py-0.5">
            {view.entries.map((entry, idx) => {
              const isKeepSide = entry.choice === "keep";
              const label = isAttackDefend
                ? isKeepSide
                  ? "DEFEND"
                  : "ATTACK"
                : isKeepSide
                  ? "KEEP"
                  : "CUT";
              return (
                <motion.div
                  key={entry.playerId}
                  initial={{ opacity: 0, rotateX: -70 }}
                  animate={{ opacity: 1, rotateX: 0 }}
                  transition={{ delay: idx * 0.12, duration: 0.3 }}
                  className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 shadow-[0_3px_0_#090807]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-display text-sm font-bold text-[var(--ink-primary)]">
                      {entry.name}
                    </span>
                    {entry.forced && (
                      <span className="rounded bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[var(--accent-gold)]">
                        Forced
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded-lg px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider ${
                      isKeepSide
                        ? "bg-[#22C55E] text-[#161412]"
                        : "bg-[#EF4444] text-white"
                    }`}
                  >
                    {label}
                  </span>
                </motion.div>
              );
            })}
          </main>

          <div className="shrink-0 text-center font-mono text-xs text-[var(--ink-secondary)]">
            Next card in{" "}
            <span className="font-tabular font-bold text-[var(--accent-gold)]">
              {secondsLeft ?? 0} s
            </span>
          </div>
        </div>

        <div aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </div>
      </div>
    );
  }

  // >>> COLLECTING VIEW (ARENA FOR ATTACK/DEFEND, DEALER DESK FOR KEEP/CUT)
  const lockedCount = view.players.filter((p) => p.lockedIn).length;
  const isPlayer = view.viewerRole === "player";
  const boardDisabled = !isPlayer || view.paused || view.viewerLocked;
  const lockedMessage = !isPlayer
    ? "Spectating — waiting for players to lock in"
    : view.viewerLocked
      ? view.viewerForced !== null
        ? `${view.viewerForced.banner} (Auto-locked) — Waiting for room`
        : "Locked In — Waiting for Room"
      : null;

  const roomStrip = (
    <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
      <span className="font-tabular shrink-0 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
        Locked {lockedCount}/{view.players.length}
      </span>
      {view.players.map((p) => (
        <span
          key={p.playerId}
          className={`max-w-28 shrink-0 truncate rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
            p.lockedIn
              ? "bg-[var(--accent-gold)] text-[#161412]"
              : !p.connected
                ? "border border-[var(--accent-cut)] text-[var(--accent-cut)]"
                : "border border-white/12 text-[var(--ink-secondary)]"
          }`}
        >
          {p.name}
          {!p.connected ? " [OFF]" : ""}
        </span>
      ))}
    </div>
  );

  return (
    <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
      <GameTopBar
        modeLabel={modeLabel}
        modeColor={modeColor}
        packTitle={view.config.packTitle}
        currentIndex={view.turn + 1}
        totalCount={view.totalItems}
        exitLabel="LEAVE"
        onExit={onLeave}
        roomLockedCount={lockedCount}
        roomTotalPlayers={view.players.length}
        roomDots={view.players}
        secondsLeft={view.paused ? null : secondsLeft}
      />

      {view.paused && (
        <div
          role="status"
          className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--accent-gold)]"
        >
          Paused: waiting for players to reconnect
        </div>
      )}

      {isAttackDefend ? (
        <AttackDefendArena
          packId={view.config.packSlug}
          currentItem={view.currentItem}
          currentIndex={view.turn}
          totalItems={view.totalItems}
          defendItems={ownHistoryRef.current.kept}
          attackItems={ownHistoryRef.current.cut}
          defendCount={view.viewerKeepCount}
          attackCount={view.viewerCutCount}
          onAssign={handleLocalChoice}
          disabled={boardDisabled}
          lockedMessage={lockedMessage}
          roomStrip={roomStrip}
        />
      ) : (
        <KeepCutDesk
          packId={view.config.packSlug}
          currentItem={view.currentItem}
          currentIndex={view.turn}
          totalItems={view.totalItems}
          keptItems={ownHistoryRef.current.kept}
          cutItems={ownHistoryRef.current.cut}
          keepCount={view.viewerKeepCount}
          cutCount={view.viewerCutCount}
          forcedBucket={view.viewerForced?.bucket ?? null}
          forcedBanner={view.viewerForced?.banner ?? null}
          onPlace={handleLocalChoice}
          disabled={boardDisabled}
          lockedMessage={lockedMessage}
          roomStrip={roomStrip}
        />
      )}

      <div aria-live="polite" aria-atomic="true" className="sr-only">
        Card {view.turn + 1}: {view.currentItem.name}. {lockedCount} of {view.players.length} locked in.
      </div>
    </div>
  );
}
