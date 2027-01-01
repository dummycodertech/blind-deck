import { useEffect, useState, type FormEvent } from "react";
import { areRoomsEnabled } from "../lib/roomConfig.ts";
import type { PackIndexEntry } from "../schemas/pack.ts";
import { useRoomStore } from "../store/roomStore.ts";
import { RoomAuctionGame } from "./RoomAuctionGame.tsx";
import { RoomGame } from "./RoomGame.tsx";
import { RoomLobby } from "./RoomLobby.tsx";
import { RoomPhase4Game } from "./RoomPhase4Game.tsx";
import { RoomResults } from "./RoomResults.tsx";
import { RoomShowdown } from "./RoomShowdown.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface RoomViewProps {
  code: string;
  packs: readonly PackIndexEntry[];
  onHome: () => void;
}

// >>> COMPONENT
export function RoomView({ code, packs, onHome }: RoomViewProps) {
  const [nameInput, setNameInput] = useState("");
  const search = typeof window !== "undefined" ? window.location.search : "";
  const enabled = areRoomsEnabled(search);

  const status = useRoomStore((s) => s.status);
  const playerId = useRoomStore((s) => s.playerId);
  const hasSavedToken = useRoomStore((s) => s.hasSavedToken);
  const view = useRoomStore((s) => s.view);
  const error = useRoomStore((s) => s.error);

  const connectToRoom = useRoomStore((s) => s.connectToRoom);
  const disconnectRoom = useRoomStore((s) => s.disconnectRoom);
  const joinWithName = useRoomStore((s) => s.joinWithName);
  const toggleReady = useRoomStore((s) => s.toggleReady);
  const configure = useRoomStore((s) => s.configure);
  const uploadCustomPack = useRoomStore((s) => s.uploadCustomPack);
  const startGame = useRoomStore((s) => s.startGame);
  const submitChoice = useRoomStore((s) => s.submitChoice);
  const submitAuctionAction = useRoomStore((s) => s.submitAuctionAction);
  const submitPhase4Action = useRoomStore((s) => s.submitPhase4Action);
  const advanceShowdown = useRoomStore((s) => s.advanceShowdown);
  const castVote = useRoomStore((s) => s.castVote);
  const rematch = useRoomStore((s) => s.rematch);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    connectToRoom(code, search);
    return () => {
      // Disconnect socket WITHOUT clearing rejoinToken so refresh/lock-screen restores seat.
      disconnectRoom();
    };
  }, [code, enabled, search, connectToRoom, disconnectRoom]);

  function handleLeave() {
    leaveRoom();
    onHome();
  }

  function handleJoinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    joinWithName(nameInput);
  }

  if (!enabled) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-gold">
          Rooms Disabled
        </p>
        <h1 className="font-display text-2xl font-extrabold text-card">
          Rooms are not enabled on this deployment yet
        </h1>
        <p className="text-sm text-zinc-400">
          Play solo Keep 5 / Cut 5 now, or check back once the room server is live.
        </p>
        <button
          type="button"
          onClick={onHome}
          className="min-h-12 rounded-xl bg-accent px-6 font-display text-sm font-bold text-canvas"
        >
          Back to Hub
        </button>
      </div>
    );
  }

  // Reconnecting or waking banner overlaid above active room screens.
  const statusBanner =
    status === "waking" ? (
      <div
        role="status"
        className="fixed inset-x-0 top-0 z-40 bg-gold px-3 py-1.5 text-center font-mono text-xs font-bold uppercase tracking-wider text-canvas"
      >
        Waking room server...
      </div>
    ) : status === "reconnecting" ? (
      <div
        role="status"
        className="fixed inset-x-0 top-0 z-40 bg-accent px-3 py-1.5 text-center font-mono text-xs font-bold uppercase tracking-wider text-canvas"
      >
        Reconnecting to room {code}...
      </div>
    ) : null;

  // Name entry / initial join / rejoin gate.
  if (view === null || playerId === null) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        {statusBanner}
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase tracking-wider text-card"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
              Join Room
            </div>
            <div className="font-tabular font-mono text-xl font-bold tracking-[0.2em] text-card">
              {code}
            </div>
          </div>
          <SoundToggle />
        </header>

        <main className="my-auto flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-surface p-5">
          {status === "waking" && (
            <p className="text-center font-mono text-xs font-bold text-gold">
              Waking server... free servers can take a few seconds.
            </p>
          )}
          {status === "connecting" && (
            <p className="text-center font-mono text-xs text-zinc-400">
              Connecting to room {code}...
            </p>
          )}
          {status === "connected" && hasSavedToken && error === null && (
            <p className="text-center font-mono text-xs text-emerald">
              Restoring your seat...
            </p>
          )}

          <form onSubmit={handleJoinSubmit} className="flex flex-col gap-3">
            <label
              htmlFor="room-player-name"
              className="font-mono text-xs font-bold uppercase tracking-wider text-zinc-400"
            >
              Your Display Name
            </label>
            <input
              id="room-player-name"
              type="text"
              maxLength={16}
              autoComplete="nickname"
              placeholder="e.g. Rohan"
              value={nameInput}
              onChange={(event) => setNameInput(event.target.value)}
              className="min-h-14 w-full rounded-xl border border-zinc-700 bg-canvas px-4 font-display text-lg font-bold text-card placeholder:text-zinc-600"
            />
            {error !== null && (
              <p role="alert" className="font-mono text-xs text-crimson">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={status !== "connected"}
              className="min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase tracking-wide text-canvas disabled:opacity-40"
            >
              {status === "connected" ? "Enter Room" : "Connecting..."}
            </button>
          </form>
        </main>
      </div>
    );
  }

  // Active room phase switch.
  return (
    <>
      {statusBanner}
      {error !== null && (
        <div
          role="alert"
          className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-lg rounded-xl border border-crimson bg-surface px-4 py-2 text-center font-mono text-xs text-crimson shadow-lg"
        >
          {error}
        </div>
      )}

      {view.phase === "lobby" && (
        <RoomLobby
          view={view}
          packs={packs}
          onToggleReady={toggleReady}
          onConfigure={configure}
          onUploadPack={uploadCustomPack}
          onStart={startGame}
          onLeave={handleLeave}
        />
      )}

      {(view.phase === "countdown" ||
        view.phase === "collecting" ||
        view.phase === "reveal") &&
        ((view.phase === "collecting" || view.phase === "reveal") &&
        view.auction !== undefined ? (
          <RoomAuctionGame
            view={view}
            onAction={submitAuctionAction}
            onLeave={handleLeave}
          />
        ) : (view.phase === "collecting" &&
            (view.placement !== undefined ||
              view.briefcase !== undefined ||
              view.budget !== undefined)) ||
          (view.phase === "reveal" &&
            (view.placementReveals !== undefined ||
              view.briefcaseReveals !== undefined ||
              view.budgetReveals !== undefined)) ? (
          <RoomPhase4Game
            view={view}
            onAction={submitPhase4Action}
            onLeave={handleLeave}
          />
        ) : (
          <RoomGame
            view={view}
            onChoice={submitChoice}
            onLeave={handleLeave}
          />
        ))}

      {(view.phase === "showdown" || view.phase === "voting") && (
        <RoomShowdown
          view={view}
          onAdvance={advanceShowdown}
          onVote={castVote}
          onLeave={handleLeave}
        />
      )}

      {view.phase === "results" && (
        <RoomResults
          view={view}
          onRematch={rematch}
          onLeave={handleLeave}
        />
      )}
    </>
  );
}
