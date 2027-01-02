import { useEffect, useState } from "react";
import type {
  AuctionClientAction,
  CollectingRoomView,
  RevealRoomView,
} from "../room-core/types.ts";
import { formatPlayerLabel } from "../lib/playerLabel.ts";
import { GameTopBar } from "./game/GameTopBar.tsx";
import { AuctionFloor } from "./modes/AuctionFloor.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES
interface RoomAuctionGameProps {
  view: CollectingRoomView | RevealRoomView;
  onAction: (turn: number, action: AuctionClientAction) => void;
  onLeave: () => void;
}

// >>> COUNTDOWN HOOK
function useSecondsLeft(phaseEndsAt: number | null, paused: boolean): number | null {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (phaseEndsAt === null || paused) {
      return;
    }
    setNow(Date.now());
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 200);
    return () => window.clearInterval(id);
  }, [phaseEndsAt, paused]);

  if (phaseEndsAt === null) {
    return null;
  }
  return Math.max(0, Math.ceil((phaseEndsAt - now) / 1_000));
}

// >>> COMPONENT
export function RoomAuctionGame({
  view,
  onAction,
  onLeave,
}: RoomAuctionGameProps) {
  const secondsLeft = useSecondsLeft(view.phaseEndsAt, view.paused);
  const auction = view.auction;

  if (auction === undefined) {
    return null;
  }

  function nameFor(playerId: string): string {
    return view.participants.find((p) => p.id === playerId)?.name ?? playerId;
  }

  function participantFor(playerId: string) {
    return view.participants.find((p) => p.id === playerId);
  }

  const seatedIds = [
    auction.players[0].playerId,
    auction.players[1].playerId,
  ];
  const isSeatedBidder = seatedIds.includes(view.viewerId);

  // >>> REVEAL VIEW (AWARD SOLD! STAMP)
  if (view.phase === "reveal") {
    const last = auction.lastAward;
    const winnerName = last !== null ? nameFor(last.winnerId) : "Unknown";

    return (
      <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
        <GameTopBar
          modeLabel={`Auction | ${auction.bidding}`}
          modeColor="#F5C438"
          packTitle={view.config.packTitle}
          currentIndex={view.turn + 1}
          totalCount={view.totalItems}
          progressLabel="LOT"
          exitLabel="LEAVE"
          onExit={onLeave}
          secondsLeft={secondsLeft}
        />

        <main className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 px-4 py-4">
          {view.viewerForcedBanner !== null && (
            <div className="w-full rounded-xl border border-[#F5C438]/60 bg-[#1B1917] px-3 py-1.5 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-[#F5C438]">
              {view.viewerForcedBanner}
            </div>
          )}

          <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border-2 border-[#F5C438] bg-[#F4EFE6] p-5 text-[#161412] shadow-[0_8px_0_#090807]">
            <div className="flex items-center gap-3.5">
              <EntityBadge
                name={view.item.name}
                packId={view.config.packSlug}
                tags={view.item.tags}
                image={view.item.image}
                accentColor="#F5C438"
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-[#6E685F]">
                  LOT #{String(view.turn + 1).padStart(2, "0")}
                </span>
                <h2 className="font-display text-2xl font-extrabold leading-tight">
                  {view.item.name}
                </h2>
                {view.item.subtitle !== undefined && (
                  <p className="mt-0.5 text-xs text-[#5A544C]">{view.item.subtitle}</p>
                )}
              </div>
            </div>

            <div className="pointer-events-none absolute right-3 top-3 stamp-slap rounded-md border-4 border-[#161412] bg-[#F5C438] px-3 py-0.5 font-display text-xl font-extrabold uppercase tracking-wider text-[#161412]">
              SOLD!
            </div>
          </div>

          <section className="w-full max-w-sm rounded-2xl border border-[#F5C438]/40 bg-[#1B1814] p-4 text-center shadow-[0_5px_0_#090807]">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#F5C438]">
              Awarded To
            </p>
            <p className="mt-1 font-display text-2xl font-extrabold text-[#F5F0E6]">
              {formatPlayerLabel(winnerName, last?.winnerId === view.viewerId)}
            </p>
            <p className="font-tabular mt-1 font-mono text-sm font-bold text-[#22C55E]">
              {last?.price !== null && last?.price !== undefined
                ? `Winning bid: $${last.price}`
                : "Price sealed until showdown"}
            </p>
            {auction.bidding === "open" && last?.tiedPriority && (
              <p className="mt-1 font-mono text-[10px] uppercase text-[#A8A095]">
                Won on tie priority
              </p>
            )}
          </section>

          <p className="font-mono text-xs text-[#A8A095]">
            Next lot in{" "}
            <span className="font-tabular font-bold text-[#F5C438]">
              {secondsLeft ?? 0} s
            </span>
          </p>
        </main>
      </div>
    );
  }

  // >>> COLLECTING VIEW
  const isMyTurn =
    isSeatedBidder &&
    (auction.bidding === "sealed"
      ? !auction.viewerHasSealedBid
      : auction.turnPlayerId === view.viewerId);
  const mySlot = auction.players.find((s) => s.playerId === view.viewerId);
  const waitingMessage = !isSeatedBidder
    ? auction.bidding === "open"
      ? `Watching — Current $${auction.currentBid} (${auction.turnPlayerId !== null ? nameFor(auction.turnPlayerId) : ""}'s turn)`
      : "Watching — Secret bids in progress (you vote at showdown)"
    : auction.bidding === "sealed"
      ? "Secret bid locked — Waiting for opponent"
      : `Waiting for ${auction.turnPlayerId !== null ? nameFor(auction.turnPlayerId) : "opponent"}...`;

  return (
    <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
      <GameTopBar
        modeLabel={`Auction | ${auction.bidding}`}
        modeColor="#F5C438"
        packTitle={view.config.packTitle}
        currentIndex={Math.min(auction.currentIndex + 1, auction.totalItems)}
        totalCount={auction.totalItems}
        progressLabel="LOT"
        exitLabel="LEAVE"
        onExit={onLeave}
        secondsLeft={view.paused ? null : secondsLeft}
      />

      {view.paused && (
        <div
          role="status"
          className="shrink-0 border-b border-[#F5C438]/40 bg-[#F5C438]/12 px-3 py-1 text-center font-mono text-[10px] font-bold uppercase tracking-wider text-[#F5C438]"
        >
          Paused: waiting for bidder to reconnect
        </div>
      )}

      <AuctionFloor
        packId={view.config.packSlug}
        bidding={auction.bidding}
        lotIndex={auction.currentIndex}
        totalLots={auction.totalItems}
        rosterSize={auction.rosterSize}
        currentItem={auction.currentItem}
        isOpeningBid={auction.isOpeningBid}
        currentBid={auction.currentBid}
        highestBidderName={auction.highestBidderId !== null ? nameFor(auction.highestBidderId) : null}
        isViewerHighBidder={auction.bidding === "open" && auction.highestBidderId === view.viewerId}
        bidTrail={(auction.lotBids ?? []).map((entry) => ({
          label: entry.playerId === view.viewerId ? "You" : nameFor(entry.playerId),
          amount: entry.amount,
        }))}
        isAutoFill={auction.isAutoFill}
        autoFillWinnerName={auction.autoFillPlayerId !== null ? nameFor(auction.autoFillPlayerId) : null}
        canAct={isMyTurn}
        isSpectator={!isSeatedBidder}
        waitingMessage={waitingMessage}
        viewerBudget={auction.viewerBudget}
        viewerMaxBid={auction.viewerMaxLegalBid ?? 0}
        myRoster={mySlot?.roster ?? []}
        competitors={auction.players.map((slot) => {
          const p = participantFor(slot.playerId);
          return {
            playerId: slot.playerId,
            name: p?.name ?? slot.playerId,
            isSelf: slot.playerId === view.viewerId,
            budget: slot.budget,
            rosterCount: slot.rosterCount,
            connected: p?.connected ?? true,
            isTurn: auction.bidding === "open" && auction.turnPlayerId === slot.playerId,
            isHighBidder: auction.bidding === "open" && auction.highestBidderId === slot.playerId,
            hasSubmittedSealed: auction.bidding === "sealed" && slot.hasSubmittedSealed,
          };
        })}
        lastAward={auction.lastAward}
        lastAwardWinnerName={auction.lastAward !== null ? nameFor(auction.lastAward.winnerId) : null}
        paused={view.paused}
        secondsLeft={secondsLeft}
        maxTimerSec={auction.bidding === "open" && !auction.isOpeningBid ? 7 : 12}
        onBid={(amount) =>
          onAction(
            auction.currentIndex,
            auction.bidding === "sealed"
              ? { type: "sealedBid", amount }
              : { type: "bid", amount },
          )
        }
        onFold={() => onAction(auction.currentIndex, { type: "fold" })}
        onClaimAutoFill={() => onAction(auction.currentIndex, { type: "claimAutoFill" })}
      />
    </div>
  );
}
