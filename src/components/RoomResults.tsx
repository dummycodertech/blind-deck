import { useState } from "react";
import type { AuctionPlayerSummary } from "../engine/types.ts";
import { getModeDef } from "../lib/modes.ts";
import { buildAuctionUrl, buildKeepCutUrl, buildModeUrl } from "../lib/seed.ts";
import { computeDeckRating, effectiveTier } from "../room-core/rating.ts";
import type { ResultsRoomView, RoomPlayerResult } from "../room-core/types.ts";
import {
  ResultSharePoster,
  type ResultPosterModel,
} from "./share/ResultSharePoster.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { formatPlayerLabel } from "../lib/playerLabel.ts";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES
interface RoomResultsProps {
  view: ResultsRoomView;
  onRematch: () => void;
  onLeave: () => void;
}

// >>> HELPERS
function toAuctionPlayerSummary(player: RoomPlayerResult): AuctionPlayerSummary {
  const roster = player.kept.map((item, idx) => {
    const price = player.prices?.[idx] ?? 0;
    const eff = effectiveTier(item);
    return {
      item,
      itemIndex: idx,
      autoFill: false,
      price,
      effectiveTier: eff,
      steal: eff - price,
    };
  });
  return {
    playerId: player.playerId,
    roster,
    totalSpend: player.totalSpend ?? roster.reduce((acc, e) => acc + e.price, 0),
    remainingBudget: player.remainingBudget ?? 0,
    deckRating: player.deckRating ?? computeDeckRating(player.kept),
    biggestSteal: player.biggestSteal ?? null,
  };
}

function buildPosterModel(
  view: ResultsRoomView,
  player: RoomPlayerResult,
): ResultPosterModel {
  const mode = view.config.mode;
  const modeDef = getModeDef(mode);
  if (mode === "auction") {
    return {
      kind: "auction",
      playerName: player.name,
      summary: toAuctionPlayerSummary(player),
      bidding: view.config.bidding ?? "open",
    };
  }
  if (player.placementSummary !== undefined) {
    const isRank = mode === "top_5" || mode === "top_10";
    return isRank
      ? { kind: "ranking", summary: player.placementSummary, modeLabel: modeDef.label }
      : { kind: "tier_list", summary: player.placementSummary, modeLabel: modeDef.label };
  }
  if (player.briefcaseSummary !== undefined) {
    return { kind: "briefcase", summary: player.briefcaseSummary };
  }
  if (player.budgetSummary !== undefined) {
    return { kind: "budget", summary: player.budgetSummary };
  }
  if (mode === "attack_defend") {
    return {
      kind: "attack_defend",
      summary: {
        mode: "attack_defend",
        basis: view.results.basis,
        kept: player.kept,
        cut: player.cut,
        sequence: player.sequence,
        forcedCount: 0,
      },
      survivalPercent: player.survivalPercent ?? null,
    };
  }
  return {
    kind: "keep_cut",
    summary: {
      mode: "keep_cut",
      basis: view.results.basis,
      kept: player.kept,
      cut: player.cut,
      sequence: player.sequence,
      forcedCount: 0,
    },
  };
}

// >>> COMPONENT
export function RoomResults({ view, onRematch, onLeave }: RoomResultsProps) {
  const { results } = view;
  const modeDef = getModeDef(view.config.mode);
  const isAuction = view.config.mode === "auction";
  const isKeepCut = view.config.mode === "keep_cut";
  const isHost = view.viewerId === view.hostId;
  const winners = results.players.filter((p) =>
    results.winnerIds.includes(p.playerId),
  );

  const sortedPlayers = results.players.slice().sort((a, b) => {
    if (results.method === "vote") return b.votes - a.votes;
    if (results.method === "deck_rating") return (b.deckRating ?? 0) - (a.deckRating ?? 0);
    return 0;
  });

  const defaultTab =
    sortedPlayers.find((p) => p.playerId === view.viewerId)?.playerId ??
    sortedPlayers[0]?.playerId ??
    "compare";
  const [activeTab, setActiveTab] = useState<string>(defaultTab);

  const origin =
    typeof window !== "undefined" ? window.location.origin : undefined;
  const shareUrl = isAuction
    ? buildAuctionUrl(results.packSlug, results.packVersion, results.seed, {
        bidding: view.config.bidding ?? "open",
        fast: (view.config.rosterSize ?? 5) === 4,
        ...(origin !== undefined ? { origin } : {}),
      })
    : isKeepCut
      ? buildKeepCutUrl(
          results.packSlug,
          results.packVersion,
          results.seed,
          origin,
        )
      : buildModeUrl(modeDef.slug, results.packSlug, results.packVersion, results.seed, {
          ...(view.config.tierDeckSize !== undefined ? { size: view.config.tierDeckSize } : {}),
          ...(view.config.budgetLimit !== undefined ? { budget: view.config.budgetLimit } : {}),
          ...(origin !== undefined ? { origin } : {}),
        });

  const methodBanner =
    results.method === "vote"
      ? "Room Vote Results"
      : results.method === "deck_rating"
        ? "Deck Rating (Opinion)"
        : "Last Player Standing";

  const selectedPlayer =
    activeTab !== "compare"
      ? (sortedPlayers.find((p) => p.playerId === activeTab) ?? null)
      : null;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-5 px-4 pb-10 pt-4">
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onLeave}
          className="btn-tactile-sm flex h-10 items-center rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
        >
          Leave
        </button>
        <div className="text-center">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#F5C438]">
            {methodBanner}
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink-primary)]">
            {results.isTie
              ? "Shared Win!"
              : winners.length === 1
                ? `${winners[0]?.name ?? "Winner"} Wins`
                : "Round Complete"}
          </h1>
        </div>
        <SoundToggle />
      </header>

      {/* Champion Strip + Rematch */}
      <section className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-[#F5C438]/60 bg-[var(--bg-surface)] p-4 text-center shadow-[0_5px_0_#090807] sm:flex-row sm:text-left">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#F5C438]">
            {results.isTie ? "Co-Champions" : "Champion"}
          </p>
          <p className="font-display text-2xl font-extrabold text-[var(--ink-primary)]">
            {winners.map((w) => w.name).join(" & ")}
          </p>
          <p className="font-tabular font-mono text-[11px] text-[#A8A095]">
            SEED <strong className="text-[#F5F0E6]">{results.seed}</strong>
            {results.method === "deck_rating"
              ? "  |  Deck Rating uses the pack's own opinions (traps count as 0)"
              : ""}
          </p>
        </div>

        {isHost ? (
          <button
            type="button"
            onClick={onRematch}
            className="btn-tactile h-12 shrink-0 rounded-xl bg-[var(--accent-brand)] px-6 font-display text-sm font-extrabold uppercase tracking-wide text-[#161412]"
          >
            Rematch
          </button>
        ) : (
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#A8A095]">
            Waiting for host rematch...
          </span>
        )}
      </section>

      {/* >>> PLAYER SWITCHER TABS: YOU | PLAYER 2 | PLAYER 3 | COMPARE */}
      <div
        role="tablist"
        aria-label="Inspect player results"
        className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
      >
        {sortedPlayers.map((player) => {
          const isSelf = player.playerId === view.viewerId;
          const active = activeTab === player.playerId;
          return (
            <button
              key={player.playerId}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(player.playerId)}
              className={`btn-tactile-sm flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 font-mono text-[11px] font-bold uppercase tracking-wider ${
                active
                  ? "bg-[#F5C438] text-[#161412]"
                  : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span>{isSelf ? "YOU" : player.name}</span>
              {results.method === "vote" && (
                <span className="font-tabular opacity-75">({player.votes})</span>
              )}
              {results.method === "deck_rating" && (
                <span className="font-tabular opacity-75">({player.deckRating ?? 0})</span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "compare"}
          onClick={() => setActiveTab("compare")}
          className={`btn-tactile-sm h-10 shrink-0 rounded-xl px-3.5 font-mono text-[11px] font-bold uppercase tracking-wider ${
            activeTab === "compare"
              ? "bg-[var(--ink-primary)] text-[#161412]"
              : "bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          }`}
        >
          Compare All
        </button>
      </div>

      {/* >>> SINGLE PLAYER POSTER VIEW OR COMPARE ALL */}
      {selectedPlayer !== null ? (
        <div className="flex justify-center">
          <ResultSharePoster
            packTitle={view.config.packTitle}
            packId={results.packSlug}
            seed={results.seed}
            shareUrl={shareUrl}
            subtitle={`${selectedPlayer.name}${results.winnerIds.includes(selectedPlayer.playerId) ? " | CHAMPION" : ""}`}
            model={buildPosterModel(view, selectedPlayer)}
            onPlayAgain={isHost ? onRematch : undefined}
            playAgainLabel="Rematch"
            onSwitchMode={onLeave}
          />
        </div>
      ) : (
        <main className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {sortedPlayers.map((player) => {
            const isWinner = results.winnerIds.includes(player.playerId);
            return (
              <section
                key={player.playerId}
                className={`flex flex-col gap-2 rounded-2xl border bg-[var(--bg-surface)] p-3.5 shadow-[0_4px_0_#090807] ${
                  isWinner ? "border-[#F5C438]" : "border-[var(--border-subtle)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-lg font-extrabold text-[var(--ink-primary)]">
                      {formatPlayerLabel(player.name, player.playerId === view.viewerId)}
                    </h2>
                    <p className="font-tabular font-mono text-[10px] text-[#A8A095]">
                      {isAuction && player.totalSpend !== undefined
                        ? `Spent $${player.totalSpend} | Left $${player.remainingBudget ?? 0}`
                        : player.budgetSummary !== undefined
                          ? `Spent $${player.budgetSummary.totalSpend}/${player.budgetSummary.startingBudget}`
                          : player.briefcaseSummary !== undefined
                            ? `Cost $${player.briefcaseSummary.totalCost}`
                            : player.placementSummary !== undefined
                              ? player.placementSummary.chaosScore !== null
                                ? `Chaos ${player.placementSummary.chaosScore}%`
                                : `${player.placementSummary.deckSize} ranked`
                              : `${player.sequence.join(" ")} | Match ${player.matchPercent}%`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab(player.playerId)}
                    className="btn-tactile-sm h-8 shrink-0 rounded-lg bg-[var(--bg-surface-2)] px-2.5 font-mono text-[9px] font-bold uppercase text-[#F5C438]"
                  >
                    Poster
                  </button>
                </div>

                {player.placementSummary !== undefined ? (
                  <div className="flex flex-col gap-1">
                    {player.placementSummary.slots.map((slot) => (
                      <div key={slot.id} className="rounded-lg border border-white/10 bg-[#161412] px-2.5 py-1.5 text-xs">
                        <span className="font-mono font-bold text-[#F5C438]">{slot.label}: </span>
                        <span className="text-[#F5F0E6]">
                          {slot.items.length > 0 ? slot.items.map((i) => i.name).join(", ") : "-"}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : player.briefcaseSummary !== undefined ? (
                  <div className="flex flex-col gap-1">
                    {player.briefcaseSummary.rounds.map((r) => {
                      const picked = r.cases.find((c) => c.caseIndex === r.lockedCaseIndex);
                      return (
                        <div key={r.slotId} className="rounded-lg border border-white/10 bg-[#161412] px-2.5 py-1.5 text-xs">
                          <span className="font-mono font-bold text-[#38BDF8]">{r.label}: </span>
                          <span className="text-[#F5F0E6]">
                            {picked !== undefined ? `${picked.option.name} ($${picked.option.cost})` : "None"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : player.budgetSummary !== undefined ? (
                  <div className="flex flex-col gap-1">
                    {player.budgetSummary.picks.map((pick) => (
                      <div key={pick.slotId} className="rounded-lg border border-white/10 bg-[#161412] px-2.5 py-1.5 text-xs">
                        <span className="font-mono font-bold text-[#C084FC]">{pick.label}: </span>
                        <span className="text-[#F5F0E6]">{pick.option.name} (${pick.option.cost})</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {player.kept.map((item, idx) => (
                      <div key={item.id} className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#161412] p-1.5">
                        <EntityBadge
                          name={item.name}
                          packId={results.packSlug}
                          tags={item.tags}
                          image={item.image}
                          accentColor={item.sabotage === true ? "#EF4444" : "#22C55E"}
                          size="xs"
                        />
                        <span className="min-w-0 flex-1 truncate font-display text-xs font-extrabold text-[#F5F0E6]">
                          {item.name}
                        </span>
                        {isAuction && player.prices?.[idx] !== undefined && (
                          <span className="font-tabular rounded bg-[#F5C438] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#161412]">
                            ${player.prices[idx]}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </main>
      )}
    </div>
  );
}
