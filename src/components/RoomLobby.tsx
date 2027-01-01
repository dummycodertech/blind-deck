import { useRef, useState } from "react";
import type { LobbyRoomView, TurnTimerSec } from "../room-core/types.ts";
import type { PackIndexEntry } from "../schemas/pack.ts";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface RoomLobbyProps {
  view: LobbyRoomView;
  packs: readonly PackIndexEntry[];
  onToggleReady: () => void;
  onConfigure: (config: { packSlug?: string; turnTimerSec?: TurnTimerSec }) => void;
  onStart: () => void;
  onLeave: () => void;
}

const TIMER_OPTIONS: ReadonlyArray<{ label: string; value: TurnTimerSec }> = [
  { label: "10 s", value: 10 },
  { label: "20 s", value: 20 },
  { label: "30 s", value: 30 },
  { label: "Off", value: null },
];

// >>> COMPONENT
export function RoomLobby({
  view,
  packs,
  onToggleReady,
  onConfigure,
  onStart,
  onLeave,
}: RoomLobbyProps) {
  const linkRef = useRef<HTMLInputElement | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const isHost = view.viewerId === view.hostId;
  const me = view.participants.find((p) => p.id === view.viewerId);
  const players = view.participants.filter((p) => p.role === "player");
  const spectators = view.participants.filter((p) => p.role === "spectator");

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
        setCopyStatus("Invite link copied.");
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
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
      {/* >>> HEADER */}
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onLeave}
          className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase tracking-wider text-card hover:border-gold"
        >
          Leave
        </button>
        <div className="text-center">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            Room Code
          </div>
          <div className="font-tabular font-mono text-2xl font-bold tracking-[0.22em] text-card">
            {view.code}
          </div>
        </div>
        <SoundToggle />
      </header>

      {/* >>> INVITE LINK (PLAIN HTTP LAN SAFE) */}
      <section className="rounded-2xl border border-zinc-800 bg-surface p-3.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="room-invite-url"
            className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400"
          >
            Invite Friends
          </label>
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="min-h-10 rounded-lg bg-gold px-3 font-mono text-xs font-bold uppercase tracking-wider text-canvas"
          >
            Copy Link
          </button>
        </div>
        <input
          ref={linkRef}
          id="room-invite-url"
          type="text"
          readOnly
          value={inviteUrl}
          onFocus={(event) => event.currentTarget.select()}
          className="mt-2 min-h-12 w-full rounded-xl border border-zinc-700 bg-canvas px-3 font-mono text-xs text-card"
        />
        {copyStatus !== null && (
          <p aria-live="polite" className="mt-1.5 font-mono text-[11px] text-gold">
            {copyStatus}
          </p>
        )}
      </section>

      {/* >>> ROOM CONFIG */}
      <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Round Setup
          </h2>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
            Keep 5 / Cut 5
          </span>
        </div>

        <div className="mt-3 flex flex-col gap-3">
          <div>
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Pack
            </span>
            {isHost && packs.length > 0 ? (
              <div className="mt-1.5 grid grid-cols-1 gap-2">
                {packs.map((pack) => {
                  const active = pack.slug === view.config.packSlug;
                  return (
                    <button
                      key={pack.slug}
                      type="button"
                      onClick={() => onConfigure({ packSlug: pack.slug })}
                      className={`flex min-h-12 items-center justify-between rounded-xl border px-3 text-left font-display text-sm font-bold ${
                        active
                          ? "border-accent bg-canvas text-accent"
                          : "border-zinc-700 bg-canvas text-card hover:border-zinc-500"
                      }`}
                    >
                      <span>{pack.title}</span>
                      <span className="font-mono text-[10px] uppercase tracking-wider">
                        {active ? "Selected" : "Choose"}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-1 font-display text-lg font-extrabold text-card">
                {view.config.packTitle}
              </p>
            )}
          </div>

          <div>
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Turn Timer
            </span>
            {isHost ? (
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {TIMER_OPTIONS.map((opt) => {
                  const active = view.config.turnTimerSec === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => onConfigure({ turnTimerSec: opt.value })}
                      className={`font-tabular min-h-12 rounded-xl border font-mono text-xs font-bold ${
                        active
                          ? "border-gold bg-gold text-canvas"
                          : "border-zinc-700 bg-canvas text-card hover:border-gold"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="font-tabular mt-1 font-mono text-sm font-bold text-card">
                {view.config.turnTimerSec === null
                  ? "Off"
                  : `${view.config.turnTimerSec} s per card`}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* >>> PLAYERS LIST */}
      <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Players
          </h2>
          <span className="font-tabular font-mono text-xs font-bold text-gold">
            {players.length} / 8
          </span>
        </div>

        <ul className="mt-3 flex flex-col gap-2">
          {players.map((p) => (
            <li
              key={p.id}
              className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-canvas px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate font-display text-base font-bold text-card">
                  {p.name}
                </span>
                {p.isHost && (
                  <span className="rounded bg-gold px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-canvas">
                    Host
                  </span>
                )}
                {!p.connected && (
                  <span className="rounded bg-crimson px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                    Offline
                  </span>
                )}
              </div>
              <span
                className={`rounded-md px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider ${
                  p.ready
                    ? "bg-emerald text-canvas"
                    : "border border-zinc-700 text-zinc-400"
                }`}
              >
                {p.ready ? "Ready" : "Waiting"}
              </span>
            </li>
          ))}
        </ul>

        {spectators.length > 0 && (
          <div className="mt-3 border-t border-zinc-800 pt-2.5">
            <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Spectators ({spectators.length} / 12)
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              {spectators.map((s) => s.name).join(", ")}
            </p>
          </div>
        )}
      </section>

      {/* >>> ACTIONS */}
      <div className="mt-auto flex flex-col gap-2">
        {me?.role === "player" && (
          <button
            type="button"
            onClick={onToggleReady}
            className={`min-h-14 w-full rounded-xl px-4 font-display text-base font-extrabold uppercase tracking-wide ${
              me.ready
                ? "border border-emerald bg-surface text-emerald"
                : "bg-emerald text-canvas"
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
            className="min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase tracking-wide text-canvas disabled:opacity-40"
          >
            {view.canStart ? "Start Game" : "Need at least 2 players"}
          </button>
        ) : (
          <p className="text-center font-mono text-xs text-zinc-400">
            Waiting for the host to start...
          </p>
        )}
      </div>
    </div>
  );
}
