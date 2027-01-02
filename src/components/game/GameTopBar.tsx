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

function getShortcutHints(modeLabel: string): readonly string[] {
  const lower = modeLabel.toLowerCase();
  if (lower.includes("keep") || lower.includes("cut")) {
    return ["← or X: Cut", "→ or K: Keep"];
  }
  if (lower.includes("attack") || lower.includes("defend")) {
    return ["← or A: Defend", "→ or D: Attack"];
  }
  if (lower.includes("tier")) {
    return ["S, A, B, C, D, F: Place in tier"];
  }
  if (lower.includes("top")) {
    return ["1–9, 0: Lock slot"];
  }
  if (lower.includes("auction")) {
    return ["Click + / − to adjust bid"];
  }
  return ["Click or tap to play"];
}

function toSentenceLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed.length === 0) return "Card";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

// >>> COMPONENT
export function GameTopBar({
  modeLabel,
  modeColor,
  packTitle,
  currentIndex,
  totalCount,
  exitLabel = "Exit",
  confirmExit = false,
  onExit,
  roomLockedCount,
  roomTotalPlayers,
  roomDots,
  secondsLeft = null,
  progressLabel = "Card",
}: GameTopBarProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const [armed, setArmed] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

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
  const displayProgressLabel = toSentenceLabel(progressLabel);
  const shortcuts = getShortcutHints(modeLabel);
  const soundLabel = soundEnabled ? "Mute sound effects" : "Unmute sound effects";

  return (
    <header className="relative z-20 flex min-h-[56px] w-full shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#141210]/95 px-3 pb-1.5 pt-[calc(0.375rem+env(safe-area-inset-top,0px))] backdrop-blur-sm sm:px-5">
      {/* Left: Quiet Exit button */}
      <button
        type="button"
        onClick={handleExitClick}
        className={`flex h-9 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
          armed
            ? "bg-[#EF4444] text-white"
            : "text-[#A8A095] hover:bg-white/[0.05] hover:text-[#F5F0E6]"
        }`}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
        <span>{armed ? "Quit?" : toSentenceLabel(exitLabel)}</span>
      </button>

      {/* Center: Mode name · Pack name + clean progress indicator */}
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center">
        <div className="flex max-w-full items-center gap-1.5 text-xs sm:text-sm">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: modeColor }}
          />
          <span className="truncate font-semibold text-[#F5F0E6]">
            {modeLabel}
          </span>
          <span className="hidden text-[#6E685F] sm:inline">·</span>
          <span className="hidden truncate text-[#A8A095] sm:inline">
            {packTitle}
          </span>
        </div>

        <div className="font-tabular whitespace-nowrap text-xs text-[#A8A095]">
          {displayProgressLabel} {clampedCurrent} of {totalCount}
          {secondsLeft !== null ? ` · ${secondsLeft}s` : ""}
        </div>
      </div>

      {/* Right: Optional room count + desktop ? shortcuts popover + icon-only speaker */}
      <div className="relative flex shrink-0 items-center gap-1.5">
        {showRoomPill && (
          <div
            className="hidden h-8 shrink-0 items-center gap-1.5 rounded-lg bg-white/[0.04] px-2 text-xs text-[#F5F0E6] whitespace-nowrap sm:flex"
            aria-label={`${roomLockedCount} of ${roomTotalPlayers} players locked in`}
          >
            {roomDots !== undefined && roomDots.length <= 6 && (
              <span className="flex items-center gap-1" aria-hidden="true">
                {roomDots.map((dot) => (
                  <span
                    key={dot.playerId}
                    className="h-1.5 w-1.5 rounded-full"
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
            <span className="font-tabular text-xs font-medium text-[#A8A095]">
              {roomLockedCount}/{roomTotalPlayers}
            </span>
          </div>
        )}

        <button
          type="button"
          aria-expanded={showShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts"
          onClick={() => setShowShortcuts((open) => !open)}
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-[#A8A095] transition-colors hover:bg-white/[0.05] hover:text-[#F5F0E6] md:flex"
        >
          ?
        </button>

        {showShortcuts && (
          <div
            role="dialog"
            aria-label="Keyboard shortcuts"
            className="absolute right-0 top-11 z-40 w-56 rounded-xl border border-white/12 bg-[#1D1B18] p-3 text-left shadow-xl"
          >
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F5F0E6]">
                Shortcuts
              </span>
              <button
                type="button"
                aria-label="Close shortcuts"
                onClick={() => setShowShortcuts(false)}
                className="text-xs text-[#A8A095] hover:text-[#F5F0E6]"
              >
                Close
              </button>
            </div>
            <ul className="flex flex-col gap-1 text-xs text-[#A8A095]">
              {shortcuts.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        <button
          type="button"
          onClick={toggleSound}
          aria-pressed={soundEnabled}
          aria-label={soundLabel}
          title={soundLabel}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
            soundEnabled
              ? "text-[#F5F0E6] hover:bg-white/[0.05]"
              : "text-[#A8A095] hover:bg-white/[0.05] hover:text-[#F5F0E6]"
          }`}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5L6 9H2v6h4l5 4V5z" />
            {soundEnabled ? (
              <path d="M15.5 8.5a5 5 0 0 1 0 7" />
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
