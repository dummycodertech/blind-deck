import { useEffect, useState } from "react";
import { useGameStore } from "../../store/gameStore.ts";

// >>> TYPES
export interface RoomPlayerDot {
  playerId: string;
  lockedIn: boolean;
  connected: boolean;
}

export interface GameTopBarProps {
  modeLabel: string;
  modeColor: string;
  packTitle: string;
  currentIndex: number; // 1-based display index
  totalCount: number;
  exitLabel?: string | undefined;
  confirmExit?: boolean | undefined;
  onExit: () => void;
  roomLockedCount?: number | undefined;
  roomTotalPlayers?: number | undefined;
  roomDots?: readonly RoomPlayerDot[] | undefined;
  secondsLeft?: number | null | undefined;
  progressLabel?: string | undefined;
}

function pad2(n: number): string {
  return String(Math.max(0, n)).padStart(2, "0");
}

// >>> COMPONENT
export function GameTopBar({
  modeLabel,
  modeColor,
  packTitle,
  currentIndex,
  totalCount,
  exitLabel = "EXIT",
  confirmExit = false,
  onExit,
  roomLockedCount,
  roomTotalPlayers,
  roomDots,
  secondsLeft = null,
  progressLabel = "CARD",
}: GameTopBarProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), 2_600);
    return () => window.clearTimeout(id);
  }, [armed]);

  function handleExitClick() {
    if (!confirmExit || armed) {
      setArmed(false);
      onExit();
      return;
    }
    setArmed(true);
  }

  const clampedCurrent = Math.min(Math.max(currentIndex, 0), totalCount);
  const showRoomPill =
    roomLockedCount !== undefined &&
    roomTotalPlayers !== undefined &&
    roomTotalPlayers > 0;
  const maxSegments = Math.min(Math.max(totalCount, 1), 15);

  return (
    <header className="relative z-20 flex min-h-[56px] w-full shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 px-2.5 pb-1.5 pt-[calc(0.375rem+env(safe-area-inset-top,0px))] backdrop-blur-sm sm:px-4">
      {/* Left: Tactile exit button */}
      <button
        type="button"
        onClick={handleExitClick}
        className={`btn-tactile-sm flex h-9 shrink-0 items-center gap-1 rounded-lg px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${
          armed
            ? "bg-[var(--accent-cut)] text-white"
            : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
        }`}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
        <span>{armed ? "QUIT?" : exitLabel}</span>
      </button>

      {/* Center: Mode badge, pack name, segmented progress */}
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center overflow-hidden">
        <div className="flex max-w-full items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: modeColor }}
          />
          <span className="truncate font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--ink-primary)]">
            {modeLabel}
          </span>
          <span className="hidden text-[var(--ink-muted)] sm:inline">|</span>
          <span className="hidden truncate font-sans text-xs font-semibold text-[var(--ink-secondary)] sm:inline">
            {packTitle}
          </span>
        </div>

        <div className="mt-0.5 flex items-center gap-2">
          <span className="font-tabular whitespace-nowrap font-mono text-[10px] font-bold text-[var(--ink-secondary)]">
            {progressLabel} {pad2(clampedCurrent)} / {pad2(totalCount)}
            {secondsLeft !== null ? `  ${secondsLeft}s` : ""}
          </span>
          <div
            aria-hidden="true"
            className="hidden h-1.5 items-center gap-[2px] sm:flex"
          >
            {Array.from({ length: maxSegments }).map((_, i) => {
              const filled = i < clampedCurrent - 1;
              const current = i === clampedCurrent - 1;
              return (
                <span
                  key={i}
                  className="h-full w-2.5 rounded-[1px]"
                  style={{
                    backgroundColor: filled
                      ? modeColor
                      : current
                        ? "#F5F0E6"
                        : "rgba(244,239,230,0.14)",
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Optional room progress pill + compact SFX toggle */}
      <div className="flex shrink-0 items-center gap-1.5">
        {showRoomPill && (
          <div
            className="hidden h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 whitespace-nowrap sm:flex"
            aria-label={`${roomLockedCount} of ${roomTotalPlayers} players locked in`}
          >
            {roomDots !== undefined && roomDots.length <= 6 && (
              <span className="flex items-center gap-1" aria-hidden="true">
                {roomDots.map((dot) => (
                  <span
                    key={dot.playerId}
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: !dot.connected
                        ? "#EF4444"
                        : dot.lockedIn
                          ? "#F5C438"
                          : "#4D4740",
                    }}
                  />
                ))}
              </span>
            )}
            <span className="font-tabular font-mono text-[10px] font-bold text-[var(--accent-gold)]">
              {roomLockedCount}/{roomTotalPlayers}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={toggleSound}
          aria-pressed={soundEnabled}
          aria-label={soundEnabled ? "Sound effects on" : "Sound effects off"}
          className={`btn-tactile-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            soundEnabled
              ? "bg-[var(--bg-surface-2)] text-[var(--accent-gold)]"
              : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5L6 9H2v6h4l5 4V5z" />
            {soundEnabled ? (
              <>
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
              </>
            ) : (
              <>
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </>
            )}
          </svg>
        </button>
      </div>
    </header>
  );
}
