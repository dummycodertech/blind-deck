// >>> PLAYER COLORS
export const PASS_PLAY_COLORS = [
  "#F5C438", // P1 Trophy Gold
  "#22C55E", // P2 Emerald
  "#38BDF8", // P3 Steel Cyan
  "#A855F7", // P4 Royal Violet
] as const;

export function getPassPlayColor(playerIndex: number): string {
  return PASS_PLAY_COLORS[playerIndex % PASS_PLAY_COLORS.length] ?? "#F5C438";
}

// >>> TYPES
export interface PassPlayHandoffProps {
  playerIndex: number; // 0-based
  playerName: string;
  totalPlayers: number;
  cardNumber?: number | undefined;
  totalCards?: number | undefined;
  eyebrow?: string | undefined;
  subtitle?: string | undefined;
  buttonLabel?: string | undefined;
  onReady: () => void;
}

// >>> COMPONENT
export function PassPlayHandoff({
  playerIndex,
  playerName,
  totalPlayers,
  cardNumber,
  totalCards,
  eyebrow,
  subtitle,
  buttonLabel = "Ready — Deal My Cards",
  onReady,
}: PassPlayHandoffProps) {
  const color = getPassPlayColor(playerIndex);
  const badgeLabel = `P${playerIndex + 1}`;
  const defaultEyebrow =
    cardNumber !== undefined && totalCards !== undefined
      ? `Card ${cardNumber} of ${totalCards}`
      : "Secret Handoff";

  return (
    <div
      role="region"
      aria-label={`Pass device to ${playerName}`}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-[#121110] px-6 text-center"
      style={{
        backgroundImage: `radial-gradient(ellipse 70% 50% at 50% 42%, ${color}20, transparent 70%), radial-gradient(rgba(244,239,230,0.05) 1px, transparent 1px)`,
        backgroundSize: "100% 100%, 24px 24px",
      }}
    >
      {/* Large geometric player badge */}
      <div
        className="relative flex h-28 w-28 items-center justify-center rounded-3xl border-2 font-display text-5xl font-extrabold tracking-[-0.04em] text-[#161412] shadow-[0_8px_0_#090807]"
        style={{ backgroundColor: color, borderColor: "rgba(255,255,255,0.4)" }}
      >
        <span>{badgeLabel}</span>
        <span
          aria-hidden="true"
          className="absolute -bottom-2 -right-2 h-6 w-6 rounded-lg border-2 border-[#121110] bg-[#F4EFE6]"
        />
      </div>

      <div className="flex max-w-md flex-col items-center gap-2">
        <span
          className="rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em]"
          style={{ borderColor: `${color}66`, color }}
        >
          {eyebrow ?? defaultEyebrow}
        </span>

        <h1 className="mt-1 font-display text-3xl font-extrabold leading-[1.08] tracking-[-0.03em] text-[#F5F0E6] sm:text-4xl">
          Pass Device to{" "}
          <span style={{ color }}>{playerName}</span>
        </h1>

        <p className="font-sans text-sm text-[#A8A095]">
          {subtitle ??
            `Player ${playerIndex + 1} of ${totalPlayers}  |  Same 10-card seed`}
        </p>

        {/* Player progress dots */}
        <div className="mt-2 flex items-center gap-2" aria-hidden="true">
          {Array.from({ length: totalPlayers }).map((_, idx) => (
            <span
              key={idx}
              className="h-2.5 rounded-full transition-all"
              style={{
                width: idx === playerIndex ? 24 : 10,
                backgroundColor:
                  idx === playerIndex
                    ? color
                    : idx < playerIndex
                      ? "rgba(244,239,230,0.45)"
                      : "rgba(244,239,230,0.14)",
              }}
            />
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={onReady}
        className="btn-tactile mt-2 min-h-14 w-full max-w-xs rounded-2xl px-6 font-display text-base font-extrabold uppercase tracking-wide text-[#161412]"
        style={{ backgroundColor: color }}
      >
        {buttonLabel}
      </button>

      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6E685F]">
        Screen hidden to prevent peeking
      </p>
    </div>
  );
}
