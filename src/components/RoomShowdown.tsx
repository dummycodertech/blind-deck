import { useEffect, useState } from "react";
import type { ShowdownRoomView, VotingRoomView } from "../room-core/types.ts";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface RoomShowdownProps {
  view: ShowdownRoomView | VotingRoomView;
  onAdvance: () => void;
  onVote: (targetPlayerId: string) => void;
  onLeave: () => void;
}

function useSecondsLeft(phaseEndsAt: number | null, paused: boolean): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phaseEndsAt === null || paused) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [phaseEndsAt, paused]);
  if (phaseEndsAt === null) return null;
  return Math.max(0, Math.ceil((phaseEndsAt - now) / 1_000));
}

// >>> COMPONENT
export function RoomShowdown({
  view,
  onAdvance,
  onVote,
  onLeave,
}: RoomShowdownProps) {
  const secondsLeft = useSecondsLeft(view.phaseEndsAt, view.paused);
  const isHost = view.viewerId === view.hostId;
  const isVoting = view.phase === "voting";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onLeave}
          className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase tracking-wider text-card"
        >
          Leave
        </button>
        <div className="text-center">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            {isVoting ? "Vote Best Squad" : "Showdown"}
          </div>
          <div className="font-tabular font-mono text-xs font-bold text-card">
            {secondsLeft !== null ? `${secondsLeft} s left` : view.config.packTitle}
          </div>
        </div>
        <SoundToggle />
      </header>

      <section className="rounded-2xl border border-zinc-800 bg-surface p-3.5 text-center">
        {isVoting ? (
          <>
            <p className="font-display text-base font-extrabold text-card">
              {view.auctionSummary !== undefined
                ? "Pick the best auction roster (not your own)."
                : "Pick the best 5-card build (not your own)."}
            </p>
            <p className="font-tabular mt-1 font-mono text-xs text-gold">
              Votes in: {view.votedVoterIds.length} / {view.eligibleVoterIds.length}
            </p>
          </>
        ) : (
          <>
            <p className="font-display text-base font-extrabold text-card">
              {view.auctionSummary !== undefined
                ? "Compare both auction rosters and prices."
                : "Compare every squad before moving on."}
            </p>
            <p className="mt-1 font-mono text-[11px] text-zinc-400">
              {view.willVote
                ? "Next: 30 s room vote (ties share the win)."
                : "Next: Deck Rating comparison (deck's opinion, not fact)."}
            </p>
          </>
        )}
      </section>

      <main className="flex flex-col gap-4">
        {view.builds.map((build) => {
          const isSelf = build.playerId === view.viewerId;
          const canVoteThis =
            isVoting && view.viewerCanVote && !isSelf;
          const aPlayerSummary = view.auctionSummary?.summary?.players.find(
            (ps) => ps.playerId === build.playerId,
          );

          return (
            <section
              key={build.playerId}
              className="flex flex-col gap-2.5 rounded-2xl border border-zinc-800 bg-surface p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-card">
                    {build.name}
                    {isSelf ? " (You)" : ""}
                  </h2>
                  {aPlayerSummary !== undefined ? (
                    <p className="font-tabular font-mono text-[11px] text-gold">
                      Spent ${aPlayerSummary.totalSpend}  |  Left ${aPlayerSummary.remainingBudget}  |  Rating {aPlayerSummary.deckRating}
                    </p>
                  ) : (
                    <p className="font-tabular font-mono text-[11px] text-zinc-400">
                      {build.sequence.join(" ")}  |  Match {build.matchPercent}%
                    </p>
                  )}
                </div>
                {isVoting && build.hasVoted && (
                  <span className="rounded-md bg-gold px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-canvas">
                    Voted
                  </span>
                )}
              </div>

              {aPlayerSummary !== undefined ? (
                <div className="flex flex-col gap-1.5">
                  {aPlayerSummary.biggestSteal !== null && (
                    <p className="font-mono text-[11px] text-emerald">
                      Biggest steal ({view.auctionSummary?.summary?.basis === "taste" ? "opinion" : "value"}):{" "}
                      {aPlayerSummary.biggestSteal.itemName} (${aPlayerSummary.biggestSteal.price})
                    </p>
                  )}
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald">
                    Roster ({aPlayerSummary.roster.length})
                  </p>
                  {aPlayerSummary.roster.map((entry) => (
                    <div key={entry.item.id} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <MonogramCard
                          id={entry.item.id}
                          name={entry.item.name}
                          subtitle={entry.item.subtitle}
                          tags={entry.item.tags}
                          compact
                          highlight={entry.item.sabotage === true ? "trap" : "keep"}
                        />
                      </div>
                      <span className="font-tabular shrink-0 rounded-lg bg-canvas px-2.5 py-2 font-mono text-xs font-bold text-gold">
                        ${entry.price}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="flex flex-col gap-1.5">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald">
                      Kept (5)
                    </p>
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
                  </div>

                  <div className="flex flex-col gap-1.5 pt-1">
                    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-crimson">
                      Missed (5)
                    </p>
                    <p className="text-xs leading-relaxed text-zinc-400">
                      {build.cut.map((item) => item.name).join(", ")}
                    </p>
                  </div>
                </>
              )}

              {canVoteThis && (
                <button
                  type="button"
                  onClick={() => onVote(build.playerId)}
                  className="mt-1 min-h-12 w-full rounded-xl bg-accent px-4 font-display text-sm font-extrabold uppercase tracking-wide text-canvas active:scale-[0.99]"
                >
                  Vote for {build.name}
                </button>
              )}
            </section>
          );
        })}
      </main>

      {!isVoting && (
        <div className="mt-auto">
          {isHost ? (
            <button
              type="button"
              onClick={onAdvance}
              className="min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase tracking-wide text-canvas active:scale-[0.99]"
            >
              {view.willVote ? "Start Voting" : "Show Results"}
            </button>
          ) : (
            <p className="text-center font-mono text-xs text-zinc-400">
              Host can advance anytime (auto-advances in {secondsLeft ?? 0} s).
            </p>
          )}
        </div>
      )}

      {isVoting && view.viewerHasVoted && (
        <p className="text-center font-mono text-xs font-bold text-gold">
          Vote locked. Waiting for remaining voters...
        </p>
      )}
    </div>
  );
}
