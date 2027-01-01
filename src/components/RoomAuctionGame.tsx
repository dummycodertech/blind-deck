import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import type {
  AuctionClientAction,
  CollectingRoomView,
  RevealRoomView,
} from "../room-core/types.ts";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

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
  const [bidAmount, setBidAmount] = useState(1);

  useEffect(() => {
    if (auction === undefined || view.phase !== "collecting") {
      return;
    }
    const maxBid = auction.viewerMaxLegalBid ?? 0;
    const minBid =
      auction.bidding === "sealed"
        ? 0
        : auction.isOpeningBid
          ? 1
          : auction.currentBid + 1;
    setBidAmount((prev) => {
      if (minBid > maxBid) return maxBid;
      return Math.max(minBid, Math.min(maxBid, prev));
    });
  }, [auction, view.phase]);

  if (auction === undefined) {
    return null;
  }

  function nameFor(playerId: string): string {
    return (
      view.participants.find((p) => p.id === playerId)?.name ?? playerId
    );
  }

  function participantFor(playerId: string) {
    return view.participants.find((p) => p.id === playerId);
  }

  const seatedIds = [
    auction.players[0].playerId,
    auction.players[1].playerId,
  ];
  const isSeatedBidder = seatedIds.includes(view.viewerId);

  // >>> REVEAL VIEW (3 S AWARD REVEAL)
  if (view.phase === "reveal") {
    const last = auction.lastAward;
    const winnerName = last !== null ? nameFor(last.winnerId) : "Unknown";

    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-3 overflow-hidden px-3 py-3">
        <header className="flex shrink-0 items-center justify-between gap-2">
          <button
            type="button"
            onClick={onLeave}
            className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-card"
          >
            Leave
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
              Awarded
            </div>
            <div className="font-tabular font-mono text-xs font-bold text-card">
              ITEM {view.turn + 1} / {view.totalItems}
            </div>
          </div>
          <SoundToggle />
        </header>

        {view.viewerForcedBanner !== null && (
          <div className="shrink-0 rounded-lg border border-gold bg-surface px-3 py-1 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-gold">
            {view.viewerForcedBanner}
          </div>
        )}

        <main className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4">
          <div className="w-full max-w-sm">
            <MonogramCard
              id={view.item.id}
              name={view.item.name}
              subtitle={view.item.subtitle}
              tags={view.item.tags}
              highlight="keep"
            />
          </div>

          <section className="w-full rounded-2xl border border-gold bg-surface p-4 text-center">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
              Winner
            </p>
            <p className="mt-1 font-display text-2xl font-extrabold text-card">
              {winnerName}
              {last?.winnerId === view.viewerId ? " (You)" : ""}
            </p>
            <p className="font-tabular mt-1.5 font-mono text-sm font-bold text-emerald">
              {last?.price !== null && last?.price !== undefined
                ? `Winning price: $${last.price}`
                : "Price hidden until showdown"}
            </p>
            {auction.bidding === "open" && last?.tiedPriority && (
              <p className="mt-1 font-mono text-[10px] uppercase text-zinc-400">
                Won on tie priority
              </p>
            )}
          </section>
        </main>

        <div className="shrink-0 text-center font-mono text-xs text-zinc-400">
          Next item in{" "}
          <span className="font-tabular font-bold text-gold">
            {secondsLeft ?? 0} s
          </span>
        </div>
      </div>
    );
  }

  // >>> COLLECTING VIEW (NO-SCROLL 360x640)
  const minBid =
    auction.bidding === "sealed"
      ? 0
      : auction.isOpeningBid
        ? 1
        : auction.currentBid + 1;
  const maxBid = auction.viewerMaxLegalBid ?? 0;
  const isMyTurn =
    isSeatedBidder &&
    (auction.bidding === "sealed"
      ? !auction.viewerHasSealedBid
      : auction.turnPlayerId === view.viewerId);

  return (
    <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
      <header className="flex shrink-0 items-center justify-between gap-2">
        <button
          type="button"
          onClick={onLeave}
          className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-card"
        >
          Leave
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-xs font-bold text-zinc-300">
            {view.config.packTitle} ({auction.bidding})
          </div>
          <div className="font-tabular font-mono text-xs font-bold text-gold">
            ITEM {Math.min(auction.currentIndex + 1, auction.totalItems)} /{" "}
            {auction.totalItems}
            {secondsLeft !== null && !view.paused ? `  |  ${secondsLeft}s` : ""}
          </div>
        </div>
        <SoundToggle />
      </header>

      {view.paused && (
        <div
          role="status"
          className="shrink-0 rounded-lg border border-gold bg-surface px-3 py-1 text-center font-mono text-[11px] font-bold uppercase tracking-wider text-gold"
        >
          Paused: waiting for bidder to reconnect
        </div>
      )}

      {/* >>> BIDDER WALLETS & ROSTER STATUS */}
      <div className="grid shrink-0 grid-cols-2 gap-2">
        {auction.players.map((slot, idx) => {
          const p = participantFor(slot.playerId);
          const isTurn =
            auction.bidding === "open" &&
            auction.turnPlayerId === slot.playerId;
          const locked =
            auction.bidding === "sealed" && slot.hasSubmittedSealed;
          const isSelf = slot.playerId === view.viewerId;

          return (
            <div
              key={slot.playerId}
              className={`rounded-xl border bg-surface px-3 py-2 ${
                isTurn ? "border-gold" : "border-zinc-800"
              }`}
            >
              <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-bold">
                <span
                  className={`truncate ${
                    idx === 0 ? "text-emerald" : "text-accent"
                  }`}
                >
                  {p?.name ?? slot.playerId}
                  {isSelf ? " (You)" : ""}
                </span>
                <span className="font-tabular shrink-0 text-zinc-300">
                  {slot.rosterCount}/{auction.rosterSize}
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <span className="font-tabular font-mono text-lg font-bold text-card">
                  {slot.budget !== null ? `$${slot.budget}` : "HIDDEN"}
                </span>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                    p !== undefined && !p.connected
                      ? "bg-crimson text-white"
                      : locked
                        ? "bg-gold text-canvas"
                        : isTurn
                          ? "bg-emerald text-canvas"
                          : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {p !== undefined && !p.connected
                    ? "OFF"
                    : locked
                      ? "LOCKED"
                      : isTurn
                        ? "TURN"
                        : "WAIT"}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* >>> CARD STAGE */}
      <main
        className="relative flex min-h-0 flex-1 items-center justify-center py-0.5"
        style={{ perspective: "1000px" }}
      >
        <AnimatePresence mode="wait">
          {auction.currentItem !== null && (
            <motion.div
              key={`${auction.currentIndex}-${auction.currentItem.id}`}
              initial={{ rotateY: -80, opacity: 0 }}
              animate={{ rotateY: 0, opacity: 1 }}
              exit={{ rotateY: 70, opacity: 0 }}
              transition={{ duration: 0.28 }}
              className="h-full w-full"
            >
              <MonogramCard
                id={auction.currentItem.id}
                name={auction.currentItem.name}
                subtitle={auction.currentItem.subtitle}
                tags={auction.currentItem.tags}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* >>> CONTROLS */}
      {auction.isAutoFill ? (
        isSeatedBidder ? (
          <button
            type="button"
            disabled={view.paused}
            onClick={() =>
              onAction(auction.currentIndex, { type: "claimAutoFill" })
            }
            className="min-h-14 shrink-0 w-full rounded-xl bg-gold px-4 font-display text-base font-extrabold uppercase text-canvas disabled:opacity-40"
          >
            Flip Auto-Fill ($1)
          </button>
        ) : (
          <div className="shrink-0 rounded-xl border border-zinc-800 bg-surface px-4 py-3 text-center font-mono text-xs font-bold uppercase text-gold">
            Auto-filling {auction.autoFillPlayerId !== null ? nameFor(auction.autoFillPlayerId) : ""} at $1
          </div>
        )
      ) : !isSeatedBidder ? (
        <div className="shrink-0 rounded-xl border border-zinc-800 bg-surface px-4 py-3 text-center font-mono text-xs font-bold uppercase tracking-wider text-zinc-400">
          {auction.bidding === "open"
            ? `Watching — Current $${auction.currentBid} (${auction.turnPlayerId !== null ? nameFor(auction.turnPlayerId) : ""}'s turn)`
            : "Watching — Secret bids in progress (you vote at showdown)"}
        </div>
      ) : !isMyTurn ? (
        <div className="flex min-h-14 shrink-0 items-center justify-center rounded-xl border border-gold bg-surface px-4 font-mono text-xs font-bold uppercase tracking-wider text-gold">
          {auction.bidding === "sealed"
            ? "Secret Bid Locked — Waiting for Opponent"
            : `Waiting for ${auction.turnPlayerId !== null ? nameFor(auction.turnPlayerId) : "opponent"}...`}
        </div>
      ) : (
        <div className="flex shrink-0 flex-col gap-2">
          <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3 py-1.5 font-mono text-[11px]">
            <span className="truncate text-zinc-400">
              {auction.bidding === "open"
                ? auction.isOpeningBid
                  ? "You open (min $1)"
                  : `Current $${auction.currentBid} (${auction.highestBidderId !== null ? nameFor(auction.highestBidderId) : ""})`
                : "Secret bid (0 = pass)"}
            </span>
            <span className="font-tabular shrink-0 font-bold text-gold">
              Max ${maxBid}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Decrease bid"
              disabled={view.paused || bidAmount <= minBid}
              onClick={() => setBidAmount((v) => Math.max(minBid, v - 1))}
              className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface font-mono text-lg font-bold text-card disabled:opacity-40"
            >
              -
            </button>
            <div className="font-tabular flex min-h-12 flex-1 items-center justify-center rounded-xl border border-gold bg-canvas font-mono text-2xl font-bold text-gold">
              ${bidAmount}
            </div>
            <button
              type="button"
              aria-label="Increase bid"
              disabled={view.paused || bidAmount >= maxBid}
              onClick={() => setBidAmount((v) => Math.min(maxBid, v + 1))}
              className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface font-mono text-lg font-bold text-card disabled:opacity-40"
            >
              +
            </button>
          </div>

          <div
            className={`grid gap-2 ${
              auction.bidding === "open" && !auction.isOpeningBid
                ? "grid-cols-2"
                : "grid-cols-1"
            }`}
          >
            {auction.bidding === "open" && !auction.isOpeningBid && (
              <button
                type="button"
                disabled={view.paused}
                onClick={() =>
                  onAction(auction.currentIndex, { type: "fold" })
                }
                className="min-h-14 rounded-xl bg-crimson px-4 font-display text-base font-extrabold uppercase text-white disabled:opacity-40"
              >
                Fold
              </button>
            )}
            <button
              type="button"
              disabled={view.paused || maxBid < minBid}
              onClick={() =>
                onAction(
                  auction.currentIndex,
                  auction.bidding === "sealed"
                    ? { type: "sealedBid", amount: bidAmount }
                    : { type: "bid", amount: bidAmount },
                )
              }
              className="font-tabular min-h-14 rounded-xl bg-emerald px-4 font-display text-base font-extrabold uppercase text-canvas disabled:opacity-40"
            >
              {auction.bidding === "sealed"
                ? bidAmount === 0
                  ? "Pass ($0)"
                  : `Lock $${bidAmount}`
                : `Bid $${bidAmount}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
