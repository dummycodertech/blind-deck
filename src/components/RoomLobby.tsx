import { useRef, useState, type ChangeEvent } from "react";
import type { AuctionBidding, AuctionRosterSize } from "../engine/types.ts";
import { importPackJson } from "../lib/customPacks.ts";
import { loadSavedCustomPacks } from "../lib/customPackStorage.ts";
import { getModeDef, isPackCompatibleWithMode, MODE_REGISTRY } from "../lib/modes.ts";
import type { LobbyRoomView, RoomMode, TurnTimerSec } from "../room-core/types.ts";
import type { Pack, PackIndexEntry } from "../schemas/pack.ts";
import { MODE_VISUAL_META } from "../styles/palette.ts";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES AND CONSTANTS
interface RoomLobbyProps {
  view: LobbyRoomView;
  packs: readonly PackIndexEntry[];
  onToggleReady: () => void;
  onConfigure: (config: {
    mode?: RoomMode;
    packSlug?: string;
    turnTimerSec?: TurnTimerSec;
    bidding?: AuctionBidding;
    rosterSize?: AuctionRosterSize;
    auctionSeatIds?: [string, string] | null;
    tierDeckSize?: 12 | 15;
    budgetLimit?: number;
  }) => void;
  onUploadPack: (pack: Pack) => void;
  onStart: () => void;
  onLeave: () => void;
}

const TIMER_OPTIONS: ReadonlyArray<{ label: string; value: TurnTimerSec }> = [
  { label: "10 s", value: 10 },
  { label: "20 s", value: 20 },
  { label: "30 s", value: 30 },
  { label: "Off", value: null },
];

const SEAT_COLORS = [
  "#F5C438",
  "#22C55E",
  "#38BDF8",
  "#A855F7",
  "#FF5A1F",
  "#EC4899",
  "#4ADE80",
  "#F97316",
] as const;

function CrownIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="#F5C438" aria-hidden="true">
      <path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z" />
    </svg>
  );
}

// >>> COMPONENT
export function RoomLobby({
  view,
  packs,
  onToggleReady,
  onConfigure,
  onUploadPack,
  onStart,
  onLeave,
}: RoomLobbyProps) {
  const linkRef = useRef<HTMLInputElement | null>(null);
  const customFileRef = useRef<HTMLInputElement | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [savedCustomPacks] = useState<Pack[]>(() => loadSavedCustomPacks());

  async function handleCustomFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) return;
    try {
      const text = await file.text();
      const imported = importPackJson(text);
      if (!imported.ok) {
        setUploadStatus(imported.errors[0] ?? "Invalid custom pack JSON.");
        return;
      }
      onUploadPack(imported.pack);
      setUploadStatus(`Uploaded "${imported.pack.title}".`);
    } catch {
      setUploadStatus("Could not read custom pack file.");
    }
  }

  const isHost = view.viewerId === view.hostId;
  const me = view.participants.find((p) => p.id === view.viewerId);
  const players = view.participants.filter((p) => p.role === "player");
  const spectators = view.participants.filter((p) => p.role === "spectator");
  const modeDef = getModeDef(view.config.mode);
  const modeMeta = MODE_VISUAL_META[view.config.mode];

  const inviteUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/room/${view.code}${window.location.search}`
      : `/room/${view.code}`;

  async function handleCopyInvite() {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard !== undefined &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        setCopyStatus("Link copied!");
        return;
      } catch {
        // Fall through to selectable input fallback for plain HTTP LAN.
      }
    }
    linkRef.current?.focus();
    linkRef.current?.select();
    setCopyStatus("Select and copy the invite link below.");
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pb-10 pt-4">
      {/* >>> HEADER */}
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onLeave}
          className="btn-tactile-sm flex h-10 items-center rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
        >
          Leave
        </button>
        <span
          className="rounded-md px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#161412]"
          style={{ backgroundColor: modeMeta.accent }}
        >
          {modeDef.label}
        </span>
        <SoundToggle />
      </header>

      {/* >>> HUGE COPYABLE ROOM CODE TICKET */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 text-center shadow-[0_6px_0_#090807]">
        {/* Ticket edge notches */}
        <span aria-hidden="true" className="absolute -left-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-[var(--bg-canvas)]" />
        <span aria-hidden="true" className="absolute -right-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-[var(--bg-canvas)]" />

        <div className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--accent-gold)]">
          Room Ticket Code
        </div>
        <button
          type="button"
          onClick={() => void handleCopyInvite()}
          className="font-tabular mt-1 inline-block font-mono text-4xl font-extrabold tracking-[0.25em] text-[var(--ink-primary)] hover:text-[var(--accent-gold)] sm:text-5xl"
          title="Click to copy invite link"
        >
          {view.code}
        </button>

        <div className="mx-auto mt-3 flex max-w-md items-center gap-2">
          <input
            ref={linkRef}
            id="room-invite-url"
            type="text"
            readOnly
            aria-label="Invite link"
            value={inviteUrl}
            onFocus={(event) => event.currentTarget.select()}
            className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono text-[11px] text-[var(--ink-secondary)]"
          />
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="btn-tactile-sm h-10 shrink-0 rounded-xl bg-[var(--accent-gold)] px-3.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#161412]"
          >
            Copy Invite Link
          </button>
        </div>

        {copyStatus !== null && (
          <p aria-live="polite" className="mt-2 font-mono text-[11px] font-bold text-[#22C55E]">
            {copyStatus}
          </p>
        )}
      </section>

      {/* >>> PLAYER ROSTER GRID (UP TO 8 SEATS) */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-[var(--ink-secondary)]">
            Player Seats
          </h2>
          <span className="font-tabular font-mono text-xs font-bold text-[var(--accent-gold)]">
            {players.length} / 8
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => {
            const p = players[idx];
            const color = SEAT_COLORS[idx % SEAT_COLORS.length] ?? "#F5C438";
            if (p === undefined) {
              return (
                <div
                  key={`empty-seat-${idx}`}
                  className="flex h-[74px] flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-[#141210] font-mono text-[9px] uppercase tracking-wider text-[#6E685F]"
                >
                  Seat 0{idx + 1}
                </div>
              );
            }
            return (
              <div
                key={p.id}
                className={`flex h-[74px] flex-col justify-between rounded-xl border p-2.5 shadow-[0_3px_0_#090807] ${
                  p.ready
                    ? "border-[#22C55E]/55 bg-[#1B241E]"
                    : "border-white/12 bg-[#24211E]"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-md font-display text-[11px] font-extrabold text-[#161412]"
                    style={{ backgroundColor: color }}
                  >
                    {p.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="flex items-center gap-1">
                    {p.isHost && <CrownIcon />}
                    {!p.connected && (
                      <span className="rounded bg-[#EF4444] px-1 font-mono text-[8px] font-bold uppercase text-white">
                        OFF
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-display text-xs font-extrabold text-[#F5F0E6]">
                    {p.name}
                  </span>
                  <span
                    className={`shrink-0 rounded px-1 py-[1px] font-mono text-[8px] font-bold uppercase ${
                      p.ready ? "bg-[#22C55E] text-[#161412]" : "bg-white/10 text-[#A8A095]"
                    }`}
                  >
                    {p.ready ? "RDY" : "..."}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {spectators.length > 0 && (
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-2 font-mono text-[10px] text-[var(--ink-secondary)]">
            Spectators ({spectators.length}/12): {spectators.map((s) => s.name).join(", ")}
          </div>
        )}
      </section>

      {/* >>> HOST ROUND SETUP & CONTROLS */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-col gap-3">
          {isHost && (
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Mode
              </span>
              <div className="no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
                {MODE_REGISTRY.map((def) => {
                  const active = view.config.mode === def.key;
                  const meta = MODE_VISUAL_META[def.key];
                  return (
                    <button
                      key={def.key}
                      type="button"
                      onClick={() => {
                        const compatPack = packs.find((p) =>
                          isPackCompatibleWithMode(p, def.key),
                        );
                        const currentCompat = packs.some(
                          (p) =>
                            p.slug === view.config.packSlug &&
                            isPackCompatibleWithMode(p, def.key),
                        );
                        onConfigure({
                          mode: def.key,
                          ...(!currentCompat && compatPack !== undefined
                            ? { packSlug: compatPack.slug }
                            : {}),
                        });
                      }}
                      className={`btn-tactile-sm h-9 shrink-0 rounded-full px-3 font-mono text-[10px] font-bold uppercase tracking-wider ${
                        active
                          ? "text-[#161412]"
                          : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                      }`}
                      style={active ? { backgroundColor: meta.accent } : undefined}
                    >
                      {def.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Pack
            </span>
            {isHost && packs.length > 0 ? (
              <div className="no-scrollbar mt-1.5 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
                {packs
                  .filter((p) => isPackCompatibleWithMode(p, view.config.mode))
                  .map((pack) => {
                    const active = pack.slug === view.config.packSlug;
                    return (
                      <button
                        key={pack.slug}
                        type="button"
                        onClick={() => onConfigure({ packSlug: pack.slug })}
                        className={`btn-tactile-sm flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-1.5 ${
                          active
                            ? "border-[var(--ink-primary)] bg-[var(--bg-surface-2)] text-[var(--ink-primary)]"
                            : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        <EntityBadge name={pack.title} packId={pack.slug} accentColor={active ? modeMeta.accent : undefined} size="xs" />
                        <span className="font-display text-xs font-bold whitespace-nowrap">
                          {pack.title}
                        </span>
                      </button>
                    );
                  })}
              </div>
            ) : (
              <div className="mt-1.5 flex items-center gap-2">
                <EntityBadge name={view.config.packTitle} packId={view.config.packSlug} size="xs" />
                <span className="font-display text-base font-extrabold text-[var(--ink-primary)]">
                  {view.config.packTitle}
                </span>
              </div>
            )}

            {view.config.isCustomPack === true && (
              <p className="mt-2 inline-block rounded-md border border-[var(--accent-gold)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--accent-gold)]">
                Private Custom Pack (Untrusted): {view.config.packTitle}
              </p>
            )}

            {isHost && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#141210] p-2">
                <button
                  type="button"
                  onClick={() => customFileRef.current?.click()}
                  className="btn-tactile-sm h-8 rounded-lg bg-[var(--bg-surface-2)] px-2.5 font-mono text-[9px] font-bold uppercase text-[var(--accent-gold)]"
                >
                  Upload Custom JSON
                </button>
                <input
                  ref={customFileRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => void handleCustomFileUpload(e)}
                />
                {savedCustomPacks.map((cp) => (
                  <button
                    key={cp.slug}
                    type="button"
                    onClick={() => {
                      onUploadPack(cp);
                      setUploadStatus(`Uploaded "${cp.title}".`);
                    }}
                    className="h-8 rounded-lg border border-white/12 bg-[var(--bg-surface)] px-2 font-mono text-[9px] font-bold text-[var(--ink-primary)]"
                  >
                    Use: {cp.title}
                  </button>
                ))}
                {uploadStatus !== null && (
                  <span aria-live="polite" className="font-mono text-[10px] text-[var(--accent-gold)]">
                    {uploadStatus}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Mode-specific inline options */}
          {(view.config.mode === "tier_list_classic" ||
            view.config.mode === "tier_list_capped") &&
            isHost && (
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                  Deck Size
                </span>
                <div className="flex gap-1.5">
                  {([12, 15] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onConfigure({ tierDeckSize: sz })}
                      className={`font-tabular h-9 rounded-lg px-3 font-mono text-[11px] font-bold ${
                        (view.config.tierDeckSize ?? 12) === sz
                          ? "bg-[var(--accent-gold)] text-[#161412]"
                          : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                      }`}
                    >
                      {sz} Cards
                    </button>
                  ))}
                </div>
              </div>
            )}

          {view.config.mode === "budget" && isHost && (
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                Wallet
              </span>
              <div className="flex gap-1.5">
                {([12, 15, 18] as const).map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => onConfigure({ budgetLimit: amt })}
                    className={`font-tabular h-9 rounded-lg px-3 font-mono text-[11px] font-bold ${
                      (view.config.budgetLimit ?? 15) === amt
                        ? "bg-[#A855F7] text-[#F5F0E6]"
                        : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                    }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {view.config.mode === "auction" ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                  Auction
                </span>
                {isHost ? (
                  <div className="flex flex-wrap gap-1.5">
                    {(["open", "sealed"] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => onConfigure({ bidding: fmt })}
                        className={`h-9 rounded-lg px-3 font-mono text-[10px] font-bold uppercase ${
                          (view.config.bidding ?? "open") === fmt
                            ? "bg-[#F5C438] text-[#161412]"
                            : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                    {([5, 4] as const).map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => onConfigure({ rosterSize: size })}
                        className={`font-tabular h-9 rounded-lg px-2.5 font-mono text-[10px] font-bold ${
                          (view.config.rosterSize ?? 5) === size
                            ? "bg-[var(--accent-brand)] text-[#161412]"
                            : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {size === 5 ? "5 Picks" : "Fast 4"}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="font-mono text-xs text-[var(--ink-primary)]">
                    {(view.config.bidding ?? "open").toUpperCase()} | {view.config.rosterSize ?? 5} picks
                  </span>
                )}
              </div>

              {players.length >= 3 && (() => {
                const readyIds = players.filter((p) => p.ready).map((p) => p.id);
                const fallbackIds = [...readyIds, ...players.map((p) => p.id).filter((id) => !readyIds.includes(id))];
                const activeSeats: [string, string] =
                  view.config.auctionSeatIds != null &&
                  view.config.auctionSeatIds[0] !== view.config.auctionSeatIds[1] &&
                  players.some((p) => p.id === view.config.auctionSeatIds?.[0]) &&
                  players.some((p) => p.id === view.config.auctionSeatIds?.[1])
                    ? view.config.auctionSeatIds
                    : [fallbackIds[0] ?? "", fallbackIds[1] ?? ""];

                if (!isHost) {
                  const seatNames = activeSeats
                    .map((id) => players.find((p) => p.id === id)?.name)
                    .filter((n): n is string => n !== undefined);
                  return (
                    <p className="font-mono text-xs text-[#F5C438]">
                      Bidding: {seatNames.join(" vs ")}
                    </p>
                  );
                }

                return (
                  <div className="flex flex-wrap gap-1.5">
                    {players.map((p) => {
                      const seated = activeSeats.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            if (seated) return;
                            onConfigure({ auctionSeatIds: [activeSeats[1], p.id] });
                          }}
                          className={`h-8 rounded-lg px-2.5 font-mono text-[10px] font-bold ${
                            seated
                              ? "bg-[#22C55E] text-[#161412]"
                              : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                          }`}
                        >
                          {p.name} {seated ? "[SEAT]" : "[WATCH]"}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)]">
                Turn Timer
              </span>
              {isHost ? (
                <div className="flex gap-1.5">
                  {TIMER_OPTIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onConfigure({ turnTimerSec: opt.value })}
                      className={`font-tabular h-9 rounded-lg px-2.5 font-mono text-[10px] font-bold ${
                        view.config.turnTimerSec === opt.value
                          ? "bg-[var(--accent-gold)] text-[#161412]"
                          : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="font-tabular font-mono text-xs text-[var(--ink-primary)]">
                  {view.config.turnTimerSec === null ? "Off" : `${view.config.turnTimerSec}s`}
                </span>
              )}
            </div>
          )}
        </div>
      </section>

      {/* >>> STICKY BOTTOM ACTION BAR */}
      <div className="mt-auto flex flex-col gap-2">
        {me?.role === "player" && (
          <button
            type="button"
            onClick={onToggleReady}
            className={`btn-tactile min-h-12 w-full rounded-xl font-display text-sm font-extrabold uppercase tracking-wide ${
              me.ready
                ? "bg-[var(--bg-surface)] text-[#22C55E]"
                : "bg-[#22C55E] text-[#161412]"
            }`}
          >
            {me.ready ? "Ready (Tap to Unready)" : "Mark Ready"}
          </button>
        )}

        {isHost ? (
          <button
            type="button"
            disabled={!view.canStart}
            onClick={onStart}
            className="btn-tactile min-h-14 w-full rounded-2xl bg-[var(--accent-brand)] px-4 font-display text-base font-extrabold uppercase tracking-wide text-[#161412] disabled:opacity-40"
          >
            {view.canStart ? "Start Match For All ->" : "Need At Least 2 Players"}
          </button>
        ) : (
          <p className="text-center font-mono text-xs text-[var(--ink-secondary)]">
            Waiting for host to start the match...
          </p>
        )}
      </div>
    </div>
  );
}
