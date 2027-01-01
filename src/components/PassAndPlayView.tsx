import { useEffect, useRef, useState } from "react";
import { createRoomHost, type RoomHost } from "../adapters/host/roomHost.ts";
import { loadEntityPack } from "../lib/packs.ts";
import { generateSeed } from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import { buildRoomView } from "../room-core/view.ts";
import type { RoomView } from "../room-core/types.ts";
import type { PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { AuctionPassAndPlay } from "./AuctionPassAndPlay.tsx";
import { MonogramCard } from "./MonogramCard.tsx";
import { RoomResults } from "./RoomResults.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES AND CONSTANTS
const MAX_LOCAL_PLAYERS = 4;
const MIN_LOCAL_PLAYERS = 2;

interface PassAndPlayViewProps {
  packs: readonly PackIndexEntry[];
  onHome: () => void;
}

interface LocalPlayerEntry {
  playerId: string;
  connId: string;
  name: string;
}

// >>> COMPONENT
export function PassAndPlayView({ packs, onHome }: PassAndPlayViewProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);

  const [mode, setMode] = useState<"keep_cut" | "auction">("keep_cut");
  const [playerNames, setPlayerNames] = useState<string[]>(["Player 1", "Player 2"]);
  const [selectedSlug, setSelectedSlug] = useState<string>(
    packs[0]?.slug ?? "ipl-legends",
  );
  const [setupError, setSetupError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const hostRef = useRef<RoomHost | null>(null);
  const playersRef = useRef<LocalPlayerEntry[]>([]);
  const [, setVersion] = useState(0);
  const [revealedForTurnKey, setRevealedForTurnKey] = useState<string | null>(null);

  useEffect(() => {
    if (packs.length > 0 && !packs.some((p) => p.slug === selectedSlug)) {
      setSelectedSlug(packs[0]!.slug); // packs.length > 0
    }
  }, [packs, selectedSlug]);

  useEffect(() => {
    return () => {
      hostRef.current?.dispose();
      hostRef.current = null;
    };
  }, []);

  function updateName(index: number, value: string) {
    setPlayerNames((prev) => prev.map((name, i) => (i === index ? value : name)));
  }

  function addPlayer() {
    if (playerNames.length >= MAX_LOCAL_PLAYERS) return;
    setPlayerNames((prev) => [...prev, `Player ${prev.length + 1}`]);
  }

  function removePlayer(index: number) {
    if (playerNames.length <= MIN_LOCAL_PLAYERS) return;
    setPlayerNames((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleStartLocal() {
    const trimmed = playerNames.map((n) => n.trim());
    if (trimmed.some((n) => n.length < 1 || n.length > 16)) {
      setSetupError("Each player name must be 1-16 characters.");
      return;
    }
    const lowerSet = new Set(trimmed.map((n) => n.toLowerCase()));
    if (lowerSet.size !== trimmed.length) {
      setSetupError("Player names must be unique.");
      return;
    }

    const packEntry = packs.find((p) => p.slug === selectedSlug) ?? packs[0];
    if (packEntry === undefined) {
      setSetupError("No packs available.");
      return;
    }

    setSetupError(null);
    setStarting(true);
    hostRef.current?.dispose();

    const welcomed: LocalPlayerEntry[] = [];
    const host = createRoomHost(
      {
        code: "LOCAL",
        config: {
          mode: "keep_cut",
          packSlug: packEntry.slug,
          packTitle: packEntry.title,
          packVersion: packEntry.version,
          packBasis: packEntry.basis,
          turnTimerSec: null,
        },
      },
      {
        timers: {
          now: () => Date.now(),
          setTimer: (cb, ms) => window.setTimeout(cb, ms),
          clearTimer: (handle) => window.clearTimeout(handle as number),
        },
        loadPack: loadEntityPack,
        generateSeed,
        send: (connId, msg) => {
          if (msg.type === "welcome") {
            const existing = welcomed.find((entry) => entry.connId === connId);
            if (existing !== undefined) {
              existing.playerId = msg.playerId;
            }
          } else if (msg.type === "error") {
            setSetupError(msg.message);
          }
        },
        onStateChange: () => {
          setVersion((v) => v + 1);
        },
      },
    );

    hostRef.current = host;
    playersRef.current = welcomed;

    for (let i = 0; i < trimmed.length; i += 1) {
      const name = trimmed[i]!; // loop bounds
      const connId = `local-${i + 1}`;
      welcomed.push({ playerId: "", connId, name });
      await host.handleClientMessage(connId, { type: "join", name });
    }

    const first = welcomed[0];
    if (first === undefined) {
      setStarting(false);
      return;
    }
    await host.handleClientMessage(first.connId, { type: "start" });
    setRevealedForTurnKey(null);
    setStarting(false);
    playCue("flip", soundEnabled);
    setVersion((v) => v + 1);
  }

  function handleResetToSetup() {
    hostRef.current?.dispose();
    hostRef.current = null;
    playersRef.current = [];
    setRevealedForTurnKey(null);
    setVersion((v) => v + 1);
  }

  // >>> SETUP SCREEN
  const host = hostRef.current;
  const localPlayers = playersRef.current;
  if (host === null || localPlayers.length === 0) {
    if (mode === "auction") {
      return (
        <AuctionPassAndPlay
          packs={packs}
          onSwitchMode={() => setMode("keep_cut")}
          onHome={onHome}
        />
      );
    }
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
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
              One Phone
            </div>
            <h1 className="font-display text-xl font-extrabold text-card">
              Pass &amp; Play
            </h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Mode
          </h2>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("keep_cut")}
              className="min-h-12 rounded-xl border border-accent bg-accent px-2 font-display text-xs font-extrabold uppercase text-canvas"
            >
              Keep 5 / Cut 5
            </button>
            <button
              type="button"
              onClick={() => setMode("auction")}
              className="min-h-12 rounded-xl border border-zinc-700 bg-canvas px-2 font-display text-xs font-extrabold uppercase text-card"
            >
              Blind $20 Auction
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
              Players (2 to 4)
            </h2>
            {playerNames.length < MAX_LOCAL_PLAYERS && (
              <button
                type="button"
                onClick={addPlayer}
                className="min-h-10 rounded-lg border border-gold bg-canvas px-3 font-mono text-xs font-bold text-gold"
              >
                + Add Player
              </button>
            )}
          </div>

          <div className="mt-3 flex flex-col gap-2">
            {playerNames.map((name, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  type="text"
                  maxLength={16}
                  aria-label={`Player ${idx + 1} name`}
                  value={name}
                  onChange={(event) => updateName(idx, event.target.value)}
                  className="min-h-12 flex-1 rounded-xl border border-zinc-700 bg-canvas px-3 font-display text-base font-bold text-card"
                />
                {playerNames.length > MIN_LOCAL_PLAYERS && (
                  <button
                    type="button"
                    aria-label={`Remove player ${idx + 1}`}
                    onClick={() => removePlayer(idx)}
                    className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-canvas px-3 font-mono text-xs font-bold text-crimson"
                  >
                    X
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Pack
          </h2>
          <div className="mt-2.5 flex flex-col gap-2">
            {packs.map((pack) => {
              const active = pack.slug === selectedSlug;
              return (
                <button
                  key={pack.slug}
                  type="button"
                  onClick={() => setSelectedSlug(pack.slug)}
                  className={`flex min-h-12 items-center justify-between rounded-xl border px-3 font-display text-sm font-bold ${
                    active
                      ? "border-accent bg-canvas text-accent"
                      : "border-zinc-700 bg-canvas text-card"
                  }`}
                >
                  <span>{pack.title}</span>
                  <span className="font-mono text-[10px] uppercase">
                    {active ? "Selected" : "Choose"}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {setupError !== null && (
          <p role="alert" className="text-center font-mono text-xs text-crimson">
            {setupError}
          </p>
        )}

        <button
          type="button"
          disabled={starting || packs.length === 0}
          onClick={() => void handleStartLocal()}
          className="mt-auto min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase tracking-wide text-canvas disabled:opacity-40"
        >
          {starting ? "Shuffling Deck..." : "Start Pass & Play"}
        </button>
      </div>
    );
  }

  // >>> ACTIVE IN-MEMORY ROOMHOST STATE
  const rawState = host.getState();
  const hostEntry = localPlayers[0]!; // length >= 2
  const hostView: RoomView = buildRoomView(rawState, hostEntry.playerId);

  if (hostView.phase === "countdown") {
    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col items-center justify-center gap-4 overflow-hidden px-4 text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.22em] text-gold">
          Pass &amp; Play
        </p>
        <h1 className="font-display text-4xl font-extrabold text-card">
          {hostView.config.packTitle}
        </h1>
        <p className="font-mono text-xs text-zinc-400">
          Get ready — secret picks flip together after everyone locks in.
        </p>
      </div>
    );
  }

  // >>> COLLECTING WITH "PASS TO <NAME>" PRIVACY COVER (FORCED MOVES AUTO-LOCKED & SKIPPED)
  if (hostView.phase === "collecting") {
    const nextUnlocked = localPlayers.find(
      (entry) => rawState.pendingChoices[entry.playerId] === undefined,
    );
    if (nextUnlocked !== undefined) {
      const turnKey = `collect:${hostView.turn}:${nextUnlocked.playerId}`;
      const viewerView = buildRoomView(rawState, nextUnlocked.playerId);

      if (revealedForTurnKey !== turnKey) {
        return (
          <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col items-center justify-center gap-5 overflow-hidden px-4 text-center">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-gold">
              Card {hostView.turn + 1} / {hostView.totalItems}
            </p>
            <h1 className="font-display text-4xl font-extrabold text-card">
              Pass to {nextUnlocked.name}
            </h1>
            <p className="text-sm text-zinc-400">
              Keep the screen hidden until {nextUnlocked.name} holds the phone.
            </p>
            <button
              type="button"
              onClick={() => {
                setRevealedForTurnKey(turnKey);
                playCue("flip", soundEnabled);
              }}
              className="min-h-14 w-full max-w-xs rounded-xl bg-accent px-6 font-display text-base font-extrabold uppercase tracking-wide text-canvas"
            >
              I am {nextUnlocked.name}
            </button>
          </div>
        );
      }

      if (viewerView.phase === "collecting") {
        const submit = (bucket: "keep" | "cut") => {
          playCue("lock", soundEnabled);
          vibrate(18, soundEnabled);
          setRevealedForTurnKey(null);
          void host.handleClientMessage(nextUnlocked.connId, {
            type: "action",
            turn: viewerView.turn,
            action: { type: "place", bucket },
          });
        };

        return (
          <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
            <header className="flex shrink-0 items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleResetToSetup}
                className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card"
              >
                Quit
              </button>
              <div className="text-center">
                <div className="font-display text-sm font-extrabold text-gold">
                  {nextUnlocked.name}
                </div>
                <div className="font-tabular font-mono text-xs text-zinc-300">
                  CARD {viewerView.turn + 1} / {viewerView.totalItems}
                </div>
              </div>
              <SoundToggle />
            </header>

            <div className="grid shrink-0 grid-cols-2 gap-2">
              <div className="flex min-h-10 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3">
                <span className="font-mono text-xs font-bold text-crimson">CUT</span>
                <span className="font-tabular font-mono text-xs font-bold text-card">
                  {viewerView.viewerCutCount} / 5
                </span>
              </div>
              <div className="flex min-h-10 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3">
                <span className="font-mono text-xs font-bold text-emerald">KEEP</span>
                <span className="font-tabular font-mono text-xs font-bold text-card">
                  {viewerView.viewerKeepCount} / 5
                </span>
              </div>
            </div>

            <main className="min-h-0 flex-1 py-1">
              <MonogramCard
                id={viewerView.currentItem.id}
                name={viewerView.currentItem.name}
                subtitle={viewerView.currentItem.subtitle}
                tags={viewerView.currentItem.tags}
              />
            </main>

            <div className="grid shrink-0 grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => submit("cut")}
                className="min-h-14 rounded-xl bg-crimson px-4 font-display text-lg font-extrabold uppercase text-white active:scale-[0.98]"
              >
                CUT
              </button>
              <button
                type="button"
                onClick={() => submit("keep")}
                className="min-h-14 rounded-xl bg-emerald px-4 font-display text-lg font-extrabold uppercase text-canvas active:scale-[0.98]"
              >
                KEEP
              </button>
            </div>
          </div>
        );
      }
    }
  }

  // >>> SYNCHRONIZED 3 S REVEAL
  if (hostView.phase === "reveal") {
    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-3 overflow-hidden px-4 py-4">
        <header className="text-center">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            Synchronized Reveal
          </div>
          <h1 className="font-display text-2xl font-extrabold text-card">
            {hostView.item.name}
          </h1>
          <p className="font-tabular font-mono text-xs text-zinc-400">
            Card {hostView.turn + 1} / {hostView.totalItems}
          </p>
        </header>

        <main className="flex flex-col gap-2">
          {hostView.entries.map((entry) => (
            <div
              key={entry.playerId}
              className="flex min-h-14 items-center justify-between rounded-xl border border-zinc-800 bg-surface px-4 py-2"
            >
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold text-card">
                  {entry.name}
                </span>
                {entry.forced && (
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-gold">
                    Forced
                  </span>
                )}
              </div>
              <span
                className={`rounded-lg px-3 py-1 font-mono text-xs font-bold uppercase ${
                  entry.choice === "keep"
                    ? "bg-emerald text-canvas"
                    : "bg-crimson text-white"
                }`}
              >
                {entry.choice === "keep" ? "KEEP" : "CUT"}
              </span>
            </div>
          ))}
        </main>
      </div>
    );
  }

  // >>> SHOWDOWN
  if (hostView.phase === "showdown") {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="text-center">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            Showdown
          </div>
          <h1 className="font-display text-2xl font-extrabold text-card">
            Every Squad Revealed
          </h1>
        </header>

        <main className="flex flex-col gap-4">
          {hostView.builds.map((build) => (
            <section
              key={build.playerId}
              className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-surface p-3.5"
            >
              <h2 className="font-display text-lg font-extrabold text-card">
                {build.name}
              </h2>
              {build.kept.map((item) => (
                <MonogramCard
                  key={item.id}
                  id={item.id}
                  name={item.name}
                  subtitle={item.subtitle}
                  tags={item.tags}
                  compact
                  highlight={item.sabotage === true ? "trap" : "keep"}
                />
              ))}
            </section>
          ))}
        </main>

        <button
          type="button"
          onClick={() => {
            setRevealedForTurnKey(null);
            void host.handleClientMessage(hostEntry.connId, { type: "advance" });
          }}
          className="mt-auto min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase text-canvas"
        >
          {hostView.willVote ? "Start Voting" : "Show Results"}
        </button>
      </div>
    );
  }

  // >>> VOTING WITH SEQUENTIAL "PASS TO <NAME>"
  if (hostView.phase === "voting") {
    const nextVoter = localPlayers.find(
      (entry) => rawState.votes[entry.playerId] === undefined,
    );
    if (nextVoter !== undefined) {
      const voteKey = `vote:${nextVoter.playerId}`;
      if (revealedForTurnKey !== voteKey) {
        return (
          <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col items-center justify-center gap-5 overflow-hidden px-4 text-center">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-gold">
              Secret Vote
            </p>
            <h1 className="font-display text-4xl font-extrabold text-card">
              Pass to {nextVoter.name}
            </h1>
            <button
              type="button"
              onClick={() => setRevealedForTurnKey(voteKey)}
              className="min-h-14 w-full max-w-xs rounded-xl bg-accent px-6 font-display text-base font-extrabold uppercase text-canvas"
            >
              I am {nextVoter.name}
            </button>
          </div>
        );
      }

      return (
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
          <header className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
              {nextVoter.name}&apos;s Vote
            </div>
            <h1 className="font-display text-2xl font-extrabold text-card">
              Pick the Best Squad
            </h1>
          </header>

          <main className="flex flex-col gap-3">
            {hostView.builds
              .filter((b) => b.playerId !== nextVoter.playerId)
              .map((build) => (
                <section
                  key={build.playerId}
                  className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-surface p-3.5"
                >
                  <h2 className="font-display text-lg font-extrabold text-card">
                    {build.name}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {build.kept.map((item) => item.name).join(", ")}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setRevealedForTurnKey(null);
                      void host.handleClientMessage(nextVoter.connId, {
                        type: "vote",
                        targetPlayerId: build.playerId,
                      });
                    }}
                    className="min-h-12 w-full rounded-xl bg-accent px-4 font-display text-sm font-extrabold uppercase text-canvas"
                  >
                    Vote for {build.name}
                  </button>
                </section>
              ))}
          </main>
        </div>
      );
    }
  }

  // >>> RESULTS
  if (hostView.phase === "results") {
    return (
      <RoomResults
        view={hostView}
        onRematch={() => void handleResetToSetup()}
        onLeave={() => {
          handleResetToSetup();
          onHome();
        }}
      />
    );
  }

  return null;
}
