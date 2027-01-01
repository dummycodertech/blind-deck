import { useState } from "react";
import type {
  AuctionPlayerSummary,
  AuctionSummary,
} from "../engine/types.ts";
import { getModeDef } from "../lib/modes.ts";
import { buildAuctionUrl, buildKeepCutUrl, buildModeUrl } from "../lib/seed.ts";
import type { ModeShareCardData } from "../lib/modeShareCard.ts";
import { computeDeckRating, effectiveTier } from "../room-core/rating.ts";
import type { ResultsRoomView, RoomPlayerResult } from "../room-core/types.ts";
import { AuctionShareCardModal } from "./AuctionShareCardModal.tsx";
import { ModeShareCardModal } from "./ModeShareCardModal.tsx";
import { MonogramCard } from "./MonogramCard.tsx";
import { ShareCardModal } from "./ShareCardModal.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface RoomResultsProps {
  view: ResultsRoomView;
  onRematch: () => void;
  onLeave: () => void;
}

// >>> AUCTION SHARE HELPER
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

// >>> COMPONENT
export function RoomResults({ view, onRematch, onLeave }: RoomResultsProps) {
  const [shareOpen, setShareOpen] = useState(false);

  const { results } = view;
  const isAuction = view.config.mode === "auction";
  const isKeepCut = view.config.mode === "keep_cut";
  const isPhase4Mode = !isAuction && !isKeepCut;
  const modeDef = getModeDef(view.config.mode);
  const isHost = view.viewerId === view.hostId;
  const winners = results.players.filter((p) =>
    results.winnerIds.includes(p.playerId),
  );
  const myResult = results.players.find((p) => p.playerId === view.viewerId);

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
        ? "Deck Rating (Deck's opinion, not fact)"
        : "Last Player Standing";

  const sortedPlayers = results.players.slice().sort((a, b) => {
    if (results.method === "vote") return b.votes - a.votes;
    if (results.method === "deck_rating") return (b.deckRating ?? 0) - (a.deckRating ?? 0);
    return 0;
  });

  const canShareAuction =
    isAuction &&
    results.players.length === 2 &&
    results.players[0] !== undefined &&
    results.players[1] !== undefined;
  const auctionSummary: AuctionSummary | null = canShareAuction
    ? {
        basis: results.basis,
        bidding: view.config.bidding ?? "open",
        rosterSize: view.config.rosterSize ?? 5,
        players: [
          toAuctionPlayerSummary(results.players[0]!), // guarded by canShareAuction
          toAuctionPlayerSummary(results.players[1]!), // guarded by canShareAuction
        ],
        awards: [],
      }
    : null;

  const phase4ShareData: ModeShareCardData | null =
    isPhase4Mode && myResult !== undefined
      ? {
          modeLabel: modeDef.label,
          packTitle: view.config.packTitle,
          basis: results.basis,
          seed: results.seed,
          shareUrl,
          headline:
            myResult.survivalPercent !== undefined && myResult.survivalPercent !== null
              ? `Survival estimate: ${myResult.survivalPercent}%`
              : myResult.budgetSummary !== undefined
                ? `Spent $${myResult.budgetSummary.totalSpend}/${myResult.budgetSummary.startingBudget}`
                : myResult.briefcaseSummary !== undefined
                  ? `Cost $${myResult.briefcaseSummary.totalCost}`
                  : myResult.placementSummary?.chaosScore != null
                    ? `Chaos Score: ${myResult.placementSummary.chaosScore}%`
                    : `${modeDef.label} complete`,
          sections:
            myResult.placementSummary !== undefined
              ? myResult.placementSummary.slots.map((s) => ({
                  heading: s.label,
                  accent: s.items.some((i) => i.sabotage === true) ? "crimson" : "emerald",
                  lines: s.items.map((i) => i.name),
                }))
              : myResult.briefcaseSummary !== undefined
                ? myResult.briefcaseSummary.rounds.map((r) => {
                    const picked = r.cases.find((c) => c.caseIndex === r.lockedCaseIndex);
                    return {
                      heading: r.label,
                      accent: picked?.option.sabotage === true ? "crimson" : "gold",
                      lines: picked !== undefined ? [`${picked.option.name} ($${picked.option.cost})`] : [],
                    };
                  })
                : myResult.budgetSummary !== undefined
                  ? myResult.budgetSummary.picks.map((p) => ({
                      heading: p.label,
                      accent: myResult.budgetSummary?.valueStealIds.includes(p.option.id) ? "emerald" : "gold",
                      lines: [`${p.option.name} ($${p.option.cost})`],
                    }))
                  : [
                      { heading: "Defending you", accent: "emerald", lines: myResult.kept.map((i) => i.name) },
                      { heading: "Coming for you", accent: "crimson", lines: myResult.cut.map((i) => i.name) },
                    ],
        }
      : null;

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
            {methodBanner}
          </div>
          <h1 className="font-display text-xl font-extrabold text-card">
            {results.isTie
              ? "Shared Win!"
              : winners.length === 1
                ? `${winners[0]?.name ?? "Winner"} Wins`
                : "Round Complete"}
          </h1>
        </div>
        <SoundToggle />
      </header>

      <section className="rounded-2xl border border-gold bg-surface p-4 text-center">
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
          {results.isTie ? "Co-Champions" : "Champion"}
        </p>
        <p className="mt-1 font-display text-2xl font-extrabold text-card">
          {winners.map((w) => w.name).join(" & ")}
        </p>
        <p className="font-tabular mt-2 font-mono text-xs text-zinc-400">
          SEED <strong className="text-card">{results.seed}</strong>
        </p>
        {results.method === "deck_rating" && (
          <p className="mt-2 border-t border-zinc-800 pt-2 text-[11px] text-zinc-400">
            Deck Rating uses the pack's own tier opinions (traps count as 0), not objective truth.
          </p>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2">
        {isHost ? (
          <button
            type="button"
            onClick={onRematch}
            className="col-span-2 min-h-14 rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase tracking-wide text-canvas"
          >
            Rematch (Back to Lobby)
          </button>
        ) : (
          <div className="col-span-2 rounded-xl border border-zinc-800 bg-surface px-4 py-3 text-center font-mono text-xs text-zinc-400">
            Waiting for host to trigger rematch...
          </div>
        )}
        {((!isAuction && myResult !== undefined) || canShareAuction) && (
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="col-span-2 min-h-12 rounded-xl bg-gold px-4 font-display text-sm font-bold text-canvas"
          >
            {isAuction ? "Share Auction Card & Seed Link" : "Share My Build & Seed Link"}
          </button>
        )}
      </div>

      <main className="flex flex-col gap-3">
        {sortedPlayers.map((player) => {
          const isWinner = results.winnerIds.includes(player.playerId);
          return (
            <section
              key={player.playerId}
              className={`flex flex-col gap-2 rounded-2xl border bg-surface p-3.5 ${
                isWinner ? "border-gold" : "border-zinc-800"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-card">
                    {player.name}
                    {player.playerId === view.viewerId ? " (You)" : ""}
                  </h2>
                  {isAuction && player.totalSpend !== undefined ? (
                    <p className="font-tabular font-mono text-[11px] text-zinc-400">
                      Spent ${player.totalSpend}  |  Left ${player.remainingBudget ?? 0}
                    </p>
                  ) : player.budgetSummary !== undefined ? (
                    <p className="font-tabular font-mono text-[11px] text-zinc-400">
                      Spent ${player.budgetSummary.totalSpend}/{player.budgetSummary.startingBudget}
                      {player.budgetSummary.totalPower !== null ? `  |  Power ${player.budgetSummary.totalPower}` : ""}
                    </p>
                  ) : player.briefcaseSummary !== undefined ? (
                    <p className="font-tabular font-mono text-[11px] text-zinc-400">
                      Cost ${player.briefcaseSummary.totalCost}
                      {player.briefcaseSummary.totalPower !== null ? `  |  Power ${player.briefcaseSummary.totalPower}` : ""}
                    </p>
                  ) : player.placementSummary !== undefined ? (
                    <p className="font-tabular font-mono text-[11px] text-zinc-400">
                      {player.placementSummary.chaosScore !== null ? `Chaos ${player.placementSummary.chaosScore}%` : `${player.placementSummary.deckSize} placed`}
                      {player.placementSummary.topTrapBadge ? "  |  TRAP AT TOP" : ""}
                    </p>
                  ) : (
                    <p className="font-tabular font-mono text-[11px] text-zinc-400">
                      {player.sequence.join(" ")}
                      {player.survivalPercent !== undefined && player.survivalPercent !== null
                        ? `  |  Survival ${player.survivalPercent}%`
                        : `  |  Match ${player.matchPercent}%`}
                    </p>
                  )}
                </div>
                <div className="text-right font-mono">
                  {results.method === "vote" && (
                    <span className="font-tabular rounded-lg bg-canvas px-2.5 py-1 text-xs font-bold text-gold">
                      {player.votes} vote{player.votes === 1 ? "" : "s"}
                    </span>
                  )}
                  {results.method === "deck_rating" && (
                    <span className="font-tabular rounded-lg bg-canvas px-2.5 py-1 text-xs font-bold text-gold">
                      Rating {player.deckRating ?? 0}
                    </span>
                  )}
                </div>
              </div>

              {isAuction && player.biggestSteal != null && (
                <p className="font-mono text-[11px] text-emerald">
                  Biggest steal ({results.basis === "taste" ? "opinion" : "value"}):{" "}
                  {player.biggestSteal.itemName} (${player.biggestSteal.price})
                </p>
              )}

              {player.placementSummary !== undefined ? (
                <div className="flex flex-col gap-1.5">
                  {player.placementSummary.slots.map((slot) => (
                    <div key={slot.id} className="rounded-xl border border-zinc-800 bg-canvas px-3 py-2 text-xs">
                      <span className="font-mono font-bold text-gold">{slot.label}: </span>
                      <span className="text-card">{slot.items.length > 0 ? slot.items.map((i) => i.name).join(", ") : "Empty"}</span>
                    </div>
                  ))}
                </div>
              ) : player.briefcaseSummary !== undefined ? (
                <div className="flex flex-col gap-1.5">
                  {player.briefcaseSummary.rounds.map((r) => {
                    const picked = r.cases.find((c) => c.caseIndex === r.lockedCaseIndex);
                    return (
                      <div key={r.slotId} className="rounded-xl border border-zinc-800 bg-canvas px-3 py-2 text-xs">
                        <span className="font-mono font-bold text-gold">{r.label}: </span>
                        <span className="text-card">
                          {picked !== undefined
                            ? `${picked.option.name} ($${picked.option.cost}${player.briefcaseSummary?.totalPower !== null && picked.option.powerScore !== undefined ? ` | Pwr ${picked.option.powerScore}` : ""})`
                            : "None"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : player.budgetSummary !== undefined ? (
                <div className="flex flex-col gap-1.5">
                  {player.budgetSummary.picks.map((pick) => (
                    <div key={pick.slotId} className="rounded-xl border border-zinc-800 bg-canvas px-3 py-2 text-xs">
                      <span className="font-mono font-bold text-gold">{pick.label}: </span>
                      <span className="text-card">
                        {pick.option.name} (${pick.option.cost}
                        {player.budgetSummary?.totalPower !== null && pick.option.powerScore !== undefined ? ` | Pwr ${pick.option.powerScore}` : ""})
                      </span>
                      {player.budgetSummary?.cheapestPickIds.includes(pick.option.id) && (
                        <span className="ml-2 rounded bg-zinc-800 px-1 py-0.5 font-mono text-[9px] font-bold text-zinc-300">Cheapest</span>
                      )}
                      {player.budgetSummary?.valueStealIds.includes(pick.option.id) && (
                        <span className="ml-1 rounded bg-emerald px-1 py-0.5 font-mono text-[9px] font-bold text-canvas">Value steal</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {player.kept.map((item, idx) => (
                    <div key={item.id} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <MonogramCard
                          id={item.id}
                          name={item.name}
                          subtitle={item.subtitle}
                          tags={item.tags}
                          compact
                          highlight={item.sabotage === true ? "trap" : "keep"}
                        />
                      </div>
                      {isAuction && player.prices?.[idx] !== undefined && (
                        <span className="font-tabular shrink-0 rounded-lg bg-canvas px-2.5 py-2 font-mono text-xs font-bold text-gold">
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

      {shareOpen && isKeepCut && myResult !== undefined && (
        <ShareCardModal
          data={{
            packTitle: view.config.packTitle,
            packBasis: results.basis,
            seed: results.seed,
            shareUrl,
            summary: {
              mode: "keep_cut",
              basis: results.basis,
              kept: myResult.kept,
              cut: myResult.cut,
              sequence: myResult.sequence,
              forcedCount: 0,
            },
          }}
          onClose={() => setShareOpen(false)}
        />
      )}

      {shareOpen && phase4ShareData !== null && (
        <ModeShareCardModal
          data={phase4ShareData}
          onClose={() => setShareOpen(false)}
        />
      )}

      {shareOpen &&
        isAuction &&
        auctionSummary !== null &&
        results.players[0] !== undefined &&
        results.players[1] !== undefined && (
          <AuctionShareCardModal
            data={{
              packTitle: view.config.packTitle,
              bidding: view.config.bidding ?? "open",
              playerNames: [results.players[0].name, results.players[1].name],
              seed: results.seed,
              shareUrl,
              summary: auctionSummary,
            }}
            onClose={() => setShareOpen(false)}
          />
        )}
    </div>
  );
}
