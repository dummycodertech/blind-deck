import { useGameStore } from "../store/gameStore.ts";

// >>> COMPONENT
export function SoundToggle() {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const toggleSound = useGameStore((s) => s.toggleSound);

  return (
    <button
      type="button"
      onClick={toggleSound}
      aria-pressed={soundEnabled}
      aria-label={soundEnabled ? "Sound effects on" : "Sound effects off"}
      className={`btn-tactile-sm flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 font-mono text-[11px] font-bold uppercase tracking-wider ${
        soundEnabled
          ? "bg-[var(--bg-surface-2)] text-[var(--accent-gold)]"
          : "bg-[var(--bg-surface-2)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
      }`}
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        {soundEnabled ? (
          <>
            <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            <path d="M19 5a10 10 0 0 1 0 14" />
          </>
        ) : (
          <>
            <line x1="23" y1="9" x2="17" y2="15" />
            <line x1="17" y1="9" x2="23" y2="15" />
          </>
        )}
      </svg>
      <span>{soundEnabled ? "SFX ON" : "SFX"}</span>
    </button>
  );
}
