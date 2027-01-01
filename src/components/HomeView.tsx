import { useState, type FormEvent } from "react";
import { isPackCompatibleWithMode, MODE_REGISTRY } from "../lib/modes.ts";
import type { ServerWarmupStatus } from "../lib/serverWarmup.ts";
import type { PackIndexEntry } from "../schemas/pack.ts";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface HomeViewProps {
  packs: readonly PackIndexEntry[];
  loading: boolean;
  error: string | null;
  roomsEnabled: boolean;
  creatingRoom: boolean;
  roomError: string | null;
  serverWakeStatus: ServerWarmupStatus;
  onRetry: () => void;
  onSelectPack: (slug: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onOpenDaily: () => void;
  onOpenPassAndPlay: () => void;
  onOpenAuction: () => void;
  onOpenMode: (routePath: string) => void;
  onOpenCreate: () => void;
}

// >>> COMPONENT
export function HomeView({
  packs,
  loading,
  error,
  roomsEnabled,
  creatingRoom,
  roomError,
  serverWakeStatus,
  onRetry,
  onSelectPack,
  onCreateRoom,
  onJoinRoom,
  onOpenDaily,
  onOpenPassAndPlay,
  onOpenAuction,
  onOpenMode,
  onOpenCreate,
}: HomeViewProps) {
  const [joinCode, setJoinCode] = useState("");

  function handleJoinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length === 5) {
      onJoinRoom(cleaned);
    }
  }
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 pb-8 pt-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Blind Deck
          </p>
          <h1 className="font-display text-3xl font-extrabold leading-none tracking-tight text-card">
            Keep 5 / Cut 5
          </h1>
        </div>
        <SoundToggle />
      </header>

      <section className="mt-5 rounded-2xl border border-zinc-800 bg-surface p-4">
        <p className="font-display text-lg font-bold leading-snug text-card">
          Ten blind cards. Five keeps. Five cuts. No undo.
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
          You never see what comes next. Lock each pick as it flips, then share
          the exact same seed link so friends face the same ten cards.
        </p>
      </section>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onOpenDaily}
          className="flex min-h-14 flex-col items-start justify-center rounded-xl border border-gold bg-surface px-3.5 py-2 text-left hover:border-accent active:scale-[0.99]"
        >
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-gold">
            Today
          </span>
          <span className="font-display text-base font-extrabold leading-tight text-card">
            Daily Deck
          </span>
        </button>
        <button
          type="button"
          onClick={onOpenPassAndPlay}
          className="flex min-h-14 flex-col items-start justify-center rounded-xl border border-emerald bg-surface px-3.5 py-2 text-left hover:border-gold active:scale-[0.99]"
        >
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald">
            1 Phone (2-4)
          </span>
          <span className="font-display text-base font-extrabold leading-tight text-card">
            Pass &amp; Play
          </span>
        </button>
        <button
          type="button"
          onClick={onOpenAuction}
          className="col-span-2 flex min-h-14 items-center justify-between rounded-xl border border-accent bg-surface px-4 py-2 text-left hover:border-gold active:scale-[0.99]"
        >
          <div className="flex flex-col">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-accent">
              Solo vs AI  |  Open or Sealed
            </span>
            <span className="font-display text-base font-extrabold leading-tight text-card">
              Blind $20 Auction
            </span>
          </div>
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-accent">
            Play &gt;
          </span>
        </button>
        <button
          type="button"
          onClick={onOpenCreate}
          className="col-span-2 flex min-h-12 items-center justify-between rounded-xl border border-gold/60 bg-surface px-4 py-2 text-left hover:border-gold active:scale-[0.99]"
        >
          <span className="font-display text-sm font-extrabold text-card">
            Create Custom Pack
          </span>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-gold">
            /create &gt;
          </span>
        </button>
      </div>

      <section aria-label="More game modes" className="mt-4 flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            All Blind Modes
          </h2>
          <span className="font-mono text-[10px] text-zinc-500">Solo &amp; Rooms</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {MODE_REGISTRY.filter(
            (mode) => mode.key !== "keep_cut" && mode.key !== "auction",
          ).map((mode) => (
            <button
              key={mode.key}
              type="button"
              onClick={() => onOpenMode(mode.routePath)}
              className="flex min-h-14 flex-col items-start justify-center rounded-xl border border-zinc-800 bg-surface px-3 py-2 text-left hover:border-gold active:scale-[0.99]"
            >
              <span className="font-display text-sm font-extrabold leading-tight text-card">
                {mode.label}
              </span>
              <span className="mt-0.5 line-clamp-1 font-mono text-[10px] text-zinc-400">
                {mode.tagline}
              </span>
            </button>
          ))}
        </div>
      </section>

      {roomsEnabled && (
        <section
          aria-label="Private rooms"
          className="mt-4 flex flex-col gap-2.5 rounded-2xl border border-gold/50 bg-surface p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-gold">
              Play With Friends
            </h2>
            <span className="font-mono text-[10px] text-zinc-400">
              Up to 8 players
            </span>
          </div>
          <button
            type="button"
            disabled={creatingRoom}
            onClick={onCreateRoom}
            className="min-h-12 w-full rounded-xl bg-accent px-4 font-display text-sm font-extrabold uppercase tracking-wide text-canvas disabled:opacity-50"
          >
            {creatingRoom ? "Creating Room..." : "Create Private Room"}
          </button>
          <form onSubmit={handleJoinSubmit} className="flex gap-2">
            <input
              type="text"
              maxLength={5}
              aria-label="5-character room code"
              placeholder="CODE"
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              className="font-tabular min-h-12 flex-1 rounded-xl border border-zinc-700 bg-canvas px-3 font-mono text-sm font-bold uppercase tracking-[0.2em] text-card placeholder:text-zinc-600"
            />
            <button
              type="submit"
              disabled={joinCode.trim().length !== 5}
              className="min-h-12 rounded-xl border border-gold bg-canvas px-4 font-display text-sm font-bold text-gold disabled:opacity-40"
            >
              Join
            </button>
          </form>
          {roomError !== null && (
            <p role="alert" className="font-mono text-xs text-crimson">
              {roomError}
            </p>
          )}
          {serverWakeStatus === "waking" && (
            <p aria-live="polite" className="font-mono text-[11px] text-gold">
              Waking server... free hosting can take up to 50 s on first load.
            </p>
          )}
          {serverWakeStatus === "ready" && (
            <p aria-live="polite" className="font-mono text-[11px] text-emerald">
              Room server ready.
            </p>
          )}
          {serverWakeStatus === "error" && (
            <p aria-live="polite" className="font-mono text-[11px] text-zinc-400">
              Room server is sleeping or unreachable right now. Solo play still works.
            </p>
          )}
        </section>
      )}

      <main className="mt-6 flex flex-1 flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Pick a Pack
          </h2>
          <span className="font-mono text-[11px] text-zinc-500">
            Solo Round ~ 60 s
          </span>
        </div>

        {loading && (
          <div className="rounded-2xl border border-zinc-800 bg-surface p-6 text-center font-mono text-sm text-zinc-400">
            Loading packs...
          </div>
        )}

        {error !== null && !loading && (
          <div className="rounded-2xl border border-crimson/60 bg-surface p-5">
            <p className="font-display text-base font-bold text-card">
              Could not load packs
            </p>
            <p className="mt-1 text-sm text-zinc-400">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 min-h-12 w-full rounded-xl bg-accent px-4 font-display text-sm font-bold text-canvas"
            >
              Retry
            </button>
          </div>
        )}

        {!loading &&
          error === null &&
          packs
            .filter((pack) => isPackCompatibleWithMode(pack, "keep_cut"))
            .map((pack, idx) => (
            <button
              key={pack.id}
              type="button"
              onClick={() => onSelectPack(pack.slug)}
              className="group relative flex min-h-24 w-full flex-col justify-between overflow-hidden rounded-2xl border border-zinc-800 bg-surface p-4 text-left transition-colors hover:border-accent active:scale-[0.99]"
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-1.5"
                style={{
                  backgroundColor:
                    idx % 3 === 0
                      ? "#FF6B1A"
                      : idx % 3 === 1
                        ? "#F2B705"
                        : "#14A66B",
                }}
              />
              <div className="flex items-start justify-between gap-3 pl-2">
                <div>
                  <h3 className="font-display text-xl font-extrabold leading-tight text-card group-hover:text-accent">
                    {pack.title}
                  </h3>
                  <p className="mt-1 text-sm leading-snug text-zinc-400">
                    {pack.description}
                  </p>
                </div>
                <span className="font-tabular shrink-0 rounded-lg bg-canvas px-2.5 py-1 font-mono text-[11px] font-bold text-gold">
                  {pack.itemCount} cards
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between pl-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  {pack.basis === "taste" ? "Taste pack (opinion)" : "Objective pack"}
                </span>
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-accent">
                  Play &gt;
                </span>
              </div>
            </button>
          ))}
      </main>

      <footer className="mt-8 border-t border-zinc-800 pt-4 text-center font-mono text-[11px] text-zinc-500">
        Taste packs show opinions, never objective scores.
      </footer>
    </div>
  );
}
