import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { getModeDef } from "../lib/modes.ts";
import type {
  CollectingRoomView,
  Phase4ClientAction,
  RevealRoomView,
} from "../room-core/types.ts";
import { MODE_VISUAL_META } from "../styles/palette.ts";
import { GameTopBar } from "./game/GameTopBar.tsx";
import { BlindRankingBoard } from "./modes/BlindRankingBoard.tsx";
import { BudgetBuilderMarket } from "./modes/BudgetBuilderMarket.tsx";
import { PickACaseVault } from "./modes/PickACaseVault.tsx";
import { TierListBoard } from "./modes/TierListBoard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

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
    const modeDef = getModeDef(view.config.mode);
    const modeMeta = MODE_VISUAL_META[view.config.mode];
    if (view.placementReveals !== undefined) {
      return (
        <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
          <GameTopBar
            modeLabel={modeDef.label}
            modeColor={modeMeta.accent}
            packTitle={view.config.packTitle}
            currentIndex={view.turn + 1}
            totalCount={view.totalItems}
            exitLabel="LEAVE"
            onExit={onLeave}
            secondsLeft={secondsLeft}
            progressLabel="ROUND"
          />

          <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-3 overflow-hidden px-3 py-3 sm:px-5">
            <div className="card-paper flex shrink-0 items-center gap-3 rounded-2xl px-3.5 py-2.5">
              <EntityBadge
                name={view.item.name}
                packId={view.config.packSlug}
                accentColor={modeMeta.accent}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#6E685F]">
                  Synchronized Reveal
                </div>
                <p className="truncate font-display text-lg font-extrabold text-[#161412]">
                  {view.item.name}
                </p>
              </div>
            </div>

            <main className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto py-0.5">
              {view.placementReveals.map((entry, idx) => (
                <motion.div
                  key={entry.playerId}
                  initial={{ opacity: 0, rotateX: -65 }}
                  animate={{ opacity: 1, rotateX: 0 }}
                  transition={{ delay: idx * 0.12, duration: 0.25 }}
                  className="flex min-h-12 items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 shadow-[0_3px_0_#090807]"
                >
                  <span className="truncate font-display text-sm font-bold text-[var(--ink-primary)]">
                    {entry.name}
                    {entry.forced ? " [FORCED]" : ""}
                  </span>
                  <span
                    className="rounded-lg px-2.5 py-1 font-mono text-xs font-bold text-[#161412]"
                    style={{ backgroundColor: modeMeta.accent }}
                  >
                    {entry.slotLabel}
                  </span>
                </motion.div>
              ))}
            </main>

            <div className="shrink-0 text-center font-mono text-xs text-[var(--ink-secondary)]">
              Next round in{" "}
              <span className="font-tabular font-bold text-[var(--accent-gold)]">
                {secondsLeft ?? 0} s
              </span>
            </div>
          </div>
        </div>
      );
    }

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

  // >>> COLLECTING PHASE
  const lockedCount = view.players.filter((p) => p.lockedIn).length;
  const isPlayer = view.viewerRole === "player";

  // Board-first placement modes (Tier List, Capped Tier List, Blind Top 5, Blind Top 10)
  if (view.placement !== undefined) {
    const modeDef = getModeDef(view.config.mode);
    const modeMeta = MODE_VISUAL_META[view.config.mode];
    const isTierMode = !view.placement.config.isRankMode;
    const isCapped = view.placement.config.mode === "tier_list_capped";
    const isTop10 = view.placement.config.mode === "top_10";
    const boardDisabled = !isPlayer || view.paused || view.viewerLocked;
    const lockedMessage = !isPlayer
      ? "Spectating"
      : view.viewerLocked
        ? "Locked In — Waiting for Room"
        : null;

    const roomStrip = (
      <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
        <span className="font-tabular shrink-0 font-mono text-[10px] font-bold uppercase text-[var(--ink-secondary)]">
          Locked {lockedCount}/{view.players.length}
        </span>
        {view.players.map((p) => (
          <span
            key={p.playerId}
            className={`shrink-0 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
              p.lockedIn
                ? "bg-[var(--accent-gold)] text-[#161412]"
                : !p.connected
                  ? "border border-[var(--accent-cut)] text-[var(--accent-cut)]"
                  : "border border-white/12 text-[var(--ink-secondary)]"
            }`}
          >
            {p.name}
          </span>
        ))}
      </div>
    );

    return (
      <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
        <GameTopBar
          modeLabel={modeDef.label}
          modeColor={modeMeta.accent}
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
            className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold uppercase text-[var(--accent-gold)]"
          >
            Paused: waiting for players to reconnect
          </div>
        )}

        {isTierMode ? (
          <TierListBoard
            packId={view.config.packSlug}
            currentItem={view.placement.currentItem}
            currentIndex={view.turn}
            totalItems={view.totalItems}
            slots={view.placement.slots}
            isCapped={isCapped}
            disabled={boardDisabled}
            lockedMessage={lockedMessage}
            roomStrip={roomStrip}
            onPlace={(slotId) => onAction(view.turn, { type: "placeSlot", slotId })}
          />
        ) : (
          <BlindRankingBoard
            packId={view.config.packSlug}
            isTop10={isTop10}
            currentItem={view.placement.currentItem}
            currentIndex={view.turn}
            totalItems={view.totalItems}
            slots={view.placement.slots}
            disabled={boardDisabled}
            lockedMessage={lockedMessage}
            roomStrip={roomStrip}
            onPlace={(slotId) => onAction(view.turn, { type: "placeSlot", slotId })}
          />
        )}
      </div>
    );
  }

  // Room status strip shared across Pick A Case and Budget Builder collecting screens
  const modeDef = getModeDef(view.config.mode);
  const modeMeta = MODE_VISUAL_META[view.config.mode];
  const sharedRoomStrip = (
    <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5">
      <span className="font-tabular shrink-0 font-mono text-[10px] font-bold uppercase text-[var(--ink-secondary)]">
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
        </span>
      ))}
    </div>
  );

  // >>> BRIEFCASE MODE (METALLIC VAULT)
  if (view.briefcase !== undefined) {
    return (
      <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
        <GameTopBar
          modeLabel={modeDef.label}
          modeColor="#38BDF8"
          packTitle={view.config.packTitle}
          currentIndex={view.turn + 1}
          totalCount={view.totalItems}
          progressLabel="ROUND"
          exitLabel="LEAVE"
          onExit={onLeave}
          roomLockedCount={lockedCount}
          roomTotalPlayers={view.players.length}
          roomDots={view.players}
          secondsLeft={view.paused ? null : secondsLeft}
        />
        {view.paused && (
          <div role="status" className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold uppercase text-[var(--accent-gold)]">
            Paused: waiting for players to reconnect
          </div>
        )}
        <PickACaseVault
          packId={view.config.packSlug}
          roundIndex={view.turn}
          totalRounds={view.totalItems}
          currentLabel={view.briefcase.currentLabel ?? ""}
          cases={view.briefcase.cases}
          openedCaseIndex={view.briefcase.openedCaseIndex}
          disabled={!isPlayer || view.paused || view.viewerLocked}
          lockedMessage={
            !isPlayer
              ? "Spectating"
              : view.viewerLocked
                ? "Case locked! Waiting for room..."
                : null
          }
          roomStrip={sharedRoomStrip}
          onOpenCase={(caseIndex) => onAction(view.turn, { type: "openCase", caseIndex })}
          onSwapCase={(caseIndex) => onAction(view.turn, { type: "swapCase", caseIndex })}
          onLockCase={() => onAction(view.turn, { type: "lockCase" })}
        />
      </div>
    );
  }

  // >>> BUDGET MODE (MARKET SHELF)
  if (view.budget !== undefined) {
    return (
      <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
        <GameTopBar
          modeLabel={modeDef.label}
          modeColor={modeMeta.accent}
          packTitle={view.config.packTitle}
          currentIndex={view.turn + 1}
          totalCount={view.totalItems}
          progressLabel="LEVEL"
          exitLabel="LEAVE"
          onExit={onLeave}
          roomLockedCount={lockedCount}
          roomTotalPlayers={view.players.length}
          roomDots={view.players}
          secondsLeft={view.paused ? null : secondsLeft}
        />
        {view.paused && (
          <div role="status" className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold uppercase text-[var(--accent-gold)]">
            Paused: waiting for players to reconnect
          </div>
        )}
        <BudgetBuilderMarket
          packId={view.config.packSlug}
          startingBudget={view.config.budgetLimit ?? 15}
          wallet={view.budget.wallet}
          maxAffordable={view.budget.maxAffordable}
          currentLevelIndex={view.turn}
          totalLevels={view.totalItems}
          currentLabel={view.budget.currentLabel ?? ""}
          options={view.budget.options}
          disabled={!isPlayer || view.paused || view.viewerLocked}
          lockedMessage={
            !isPlayer
              ? "Spectating"
              : view.viewerLocked
                ? "Choice locked — Waiting for room"
                : null
          }
          roomStrip={sharedRoomStrip}
          onBuy={(optionId) => onAction(view.turn, { type: "buyOption", optionId })}
        />
      </div>
    );
  }

  return null;
}
