import { useEffect, useState } from "react";
import type {
  AuctionBidding,
  AuctionPublicAward,
  AuctionPublicRosterEntry,
  TwoBucketPublicItem,
} from "../../engine/types.ts";
import { formatPlayerLabel } from "../../lib/playerLabel.ts";
import { sanitizeTags } from "../../utils/sanitizePlayCard.ts";
import { EntityBadge } from "../ui/EntityBadge.tsx";

// >>> TYPES
export interface AuctionBidTrailEntry {
  label: string;
  amount: number;
}

export interface AuctionCompetitorChip {
  playerId: string;
  name: string;
  isSelf: boolean;
  budget: number | null;
  rosterCount: number;
  connected: boolean;
  isTurn: boolean;
  isHighBidder: boolean;
  hasSubmittedSealed: boolean;
}

export interface AuctionFloorProps {
  packId: string;
  bidding: AuctionBidding;
  lotIndex: number; // 0-based
  totalLots: number;
  rosterSize: number;
  currentItem: TwoBucketPublicItem | null;
  isOpeningBid: boolean;
  currentBid: number;
  highestBidderName: string | null;
  isViewerHighBidder?: boolean | undefined;
  bidTrail?: readonly AuctionBidTrailEntry[] | undefined;
  isAutoFill: boolean;
  autoFillWinnerName: string | null;
  canAct: boolean;
  isSpectator: boolean;
  waitingMessage: string | null;
  viewerBudget: number | null;
  viewerMaxBid: number;
  myRoster: readonly AuctionPublicRosterEntry[];
  competitors: readonly AuctionCompetitorChip[];
  lastAward: AuctionPublicAward | null;
  lastAwardWinnerName: string | null;
  paused?: boolean | undefined;
  secondsLeft?: number | null | undefined;
  maxTimerSec?: number | undefined;
  errorMessage?: string | null | undefined;
  onBid: (amount: number) => void;
  onFold: () => void;
  onClaimAutoFill: () => void;
}

// >>> GAVEL ICON
function GavelIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 13l-8.5 8.5a2 2 0 0 1-3-3L11 10" />
      <path d="M16 16l6-6" />
      <path d="M8 8l6-6" />
      <path d="M9 7l8 8" />
      <path d="M21 11l-8-8" />
    </svg>
  );
}

// >>> COMPONENT
export function AuctionFloor({
  packId,
  bidding,
  lotIndex,
  totalLots,
  rosterSize,
  currentItem,
  isOpeningBid,
  currentBid,
  highestBidderName,
  isViewerHighBidder = false,
  bidTrail = [],
  isAutoFill,
  autoFillWinnerName,
  canAct,
  isSpectator,
  waitingMessage,
  viewerBudget,
  viewerMaxBid,
  myRoster,
  competitors,
  lastAward,
  lastAwardWinnerName,
  paused = false,
  secondsLeft = null,
  maxTimerSec = 12,
  errorMessage = null,
  onBid,
  onFold,
  onClaimAutoFill,
}: AuctionFloorProps) {
  const minBid =
    bidding === "sealed" ? 0 : isOpeningBid ? 1 : currentBid + 1;
  const lotKey = `${lotIndex}-${currentItem?.id ?? ""}`;
  const defaultLotBid =
    bidding === "sealed"
      ? Math.min(viewerMaxBid, 1)
      : Math.min(viewerMaxBid, isOpeningBid ? 1 : currentBid + 1);
  const [bidAmount, setBidAmount] = useState(defaultLotBid);
  const [lotLocked, setLotLocked] = useState(true);

  // Strict per-lot reset: clear previous lot's bid immediately on lot change.
  useEffect(() => {
    setBidAmount(
      bidding === "sealed"
        ? Math.min(viewerMaxBid, 1)
        : Math.min(viewerMaxBid, isOpeningBid ? 1 : currentBid + 1),
    );
    // Deliberately keyed on lot identity and bidding mode only so intra-lot raises clamp below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lotKey, bidding]);

  // Clamp within valid range when opponent raises or wallet updates mid-lot.
  useEffect(() => {
    setBidAmount((prev) => {
      if (minBid > viewerMaxBid) return viewerMaxBid;
      return Math.max(minBid, Math.min(viewerMaxBid, prev));
    });
  }, [minBid, viewerMaxBid]);

  // 600ms misclick guard at the start of every new lot.
  useEffect(() => {
    setLotLocked(true);
    const id = window.setTimeout(() => {
      setLotLocked(false);
    }, 600);
    return () => window.clearTimeout(id);
  }, [lotKey]);

  const timerPct =
    secondsLeft !== null && maxTimerSec > 0
      ? Math.max(0, Math.min(100, (secondsLeft / maxTimerSec) * 100))
      : null;

  const selfLeadsOpen =
    bidding === "open" &&
    !isOpeningBid &&
    (isViewerHighBidder || competitors.some((c) => c.isSelf && c.isHighBidder));
  const controlsDisabled = paused || lotLocked || selfLeadsOpen;
  const recentBids = bidTrail.slice(-3);
  const leaderHeadline = isOpeningBid
    ? "Opening bid $1"
    : selfLeadsOpen
      ? `You lead at $${currentBid}`
      : `${highestBidderName ?? "Bidder"} leads at $${currentBid}`;

  const displayLotNum = String(Math.min(lotIndex + 1, totalLots)).padStart(2, "0");

  return (
    <div
      className="mx-auto flex w-full max-w-2xl min-h-0 flex-1 flex-col justify-between gap-2 overflow-hidden px-3 pb-3 pt-2 sm:gap-3 sm:px-5 sm:pb-4"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 90% 45% at 50% 40%, rgba(245, 196, 56, 0.06), transparent 70%)",
      }}
    >
      {/* >>> 1. TOP WALLET & ROSTER HUD */}
      <div className="grid shrink-0 grid-cols-2 gap-2">
        {competitors.map((c) => {
          const highlighted =
            bidding === "open" ? c.isHighBidder : c.hasSubmittedSealed;
          return (
            <div
              key={c.playerId}
              className={`rounded-2xl border bg-[#1B1814] px-3 py-2 shadow-[0_3px_0_#090807] transition-all ${
                highlighted
                  ? "border-[#F5C438] shadow-[0_3px_0_#090807,0_0_0_1px_rgba(245,196,56,0.45)]"
                  : "border-[#F5C438]/20"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate font-display text-xs font-extrabold uppercase tracking-wide text-[#F5F0E6]">
                  {formatPlayerLabel(c.name, c.isSelf)}
                </span>
                <span
                  className={`shrink-0 rounded px-1.5 py-[1px] font-mono text-[8px] font-bold uppercase ${
                    !c.connected
                      ? "bg-[#EF4444] text-white"
                      : bidding === "sealed" && c.hasSubmittedSealed
                        ? "bg-[#F5C438] text-[#161412]"
                        : bidding === "open" && c.isHighBidder
                          ? "bg-[#F5C438] text-[#161412]"
                          : c.isTurn
                            ? "bg-[#22C55E] text-[#161412]"
                            : "bg-white/10 text-[#A8A095]"
                  }`}
                >
                  {!c.connected
                    ? "OFF"
                    : bidding === "sealed" && c.hasSubmittedSealed
                      ? "LOCKED"
                      : bidding === "open" && c.isHighBidder
                        ? "HIGH"
                        : c.isTurn
                          ? "BIDDING"
                          : "WAIT"}
                </span>
              </div>

              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-tabular font-mono text-lg font-bold text-[#F5C438]">
                  {c.budget !== null ? `$${c.budget}` : "SEALED"}
                </span>
                <span className="flex items-center gap-1" aria-label={`${c.rosterCount} of ${rosterSize} roster slots filled`}>
                  {Array.from({ length: rosterSize }).map((_, i) => (
                    <span
                      key={i}
                      className="h-2 w-2 rounded-full border"
                      style={
                        i < c.rosterCount
                          ? { backgroundColor: "#F5C438", borderColor: "#F5C438" }
                          : { backgroundColor: "transparent", borderColor: "rgba(245,196,56,0.4)" }
                      }
                    />
                  ))}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Compact last-lot ticker */}
      {lastAward !== null && (
        <div className="shrink-0 truncate rounded-lg border border-white/10 bg-[#1B1917] px-3 py-1 text-center font-mono text-[10px] text-[#A8A095]">
          SOLD:{" "}
          <strong className="text-[#F5F0E6]">{lastAward.item.name}</strong> -&gt;{" "}
          <strong className="text-[#F5C438]">{lastAwardWinnerName ?? lastAward.winnerId}</strong>
          {lastAward.price !== null ? ` ($${lastAward.price})` : ""}
          {lastAward.autoFill ? " [AUTO-FILL]" : ""}
          {lastAward.autoFolded ? " [AUTO-FOLD]" : ""}
        </div>
      )}

      {/* >>> 2. CENTER AUCTION BLOCK (THE LOT PODIUM) */}
      <main className="flex min-h-0 flex-1 flex-col items-center justify-center">
        {currentItem !== null ? (
          <div
            key={`${lotIndex}-${currentItem.id}`}
            className="card-deal-in flex w-full max-w-[420px] flex-col overflow-hidden rounded-3xl border border-[#F5C438]/40 bg-[#1B1814] shadow-[0_8px_0_#090807]"
          >
            {/* Brass top strip */}
            <div className="flex items-center justify-between gap-2 border-b border-[#F5C438]/20 bg-[#231F19] px-4 py-2">
              <div className="flex items-center gap-2">
                <span className="font-tabular rounded-md bg-[#F5C438] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#161412]">
                  LOT #{displayLotNum}
                </span>
                {(() => {
                  const safeTag = sanitizeTags(currentItem.tags)[0];
                  return safeTag !== undefined ? (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[#D4CFC7]">
                      {safeTag}
                    </span>
                  ) : null;
                })()}
              </div>
              <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#F5C438]">
                {bidding === "open" ? "Open Bidding" : "Sealed Envelope"}
              </span>
            </div>

            {/* Horizontal spotlight body */}
            <div className="flex items-center gap-4 bg-[#F4EFE6] px-4 py-4 text-[#161412] sm:py-5">
              <EntityBadge
                name={currentItem.name}
                packId={packId}
                tags={currentItem.tags}
                image={currentItem.image}
                accentColor="#F5C438"
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-2xl font-extrabold leading-[1.06] tracking-[-0.03em] text-[#161412] sm:text-3xl">
                  {currentItem.name}
                </h2>
                {currentItem.subtitle !== undefined && currentItem.subtitle.length > 0 && (
                  <p className="mt-1 line-clamp-2 font-sans text-xs font-medium text-[#5A544C] sm:text-sm">
                    {currentItem.subtitle}
                  </p>
                )}
              </div>
            </div>

            {/* Live Price Ticker Strip */}
            <div className="relative bg-[#141210] px-4 py-2.5">
              {bidding === "open" ? (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#A8A095]">
                        {isOpeningBid ? "Opening Bid" : "Current Leader"}
                      </div>
                      <div className="truncate font-display text-base font-extrabold text-[#F5F0E6] sm:text-lg">
                        {leaderHeadline}
                      </div>
                    </div>
                    <div className="font-tabular shrink-0 font-mono text-3xl font-bold leading-none text-[#F5C438]">
                      ${String(isOpeningBid ? 1 : currentBid).padStart(2, "0")}
                    </div>
                  </div>
                  {recentBids.length > 0 && (
                    <div
                      aria-label="Recent bids"
                      className="truncate font-mono text-[10px] font-medium text-[#A8A095]"
                    >
                      {recentBids
                        .map((entry) => `${entry.label} $${entry.amount}`)
                        .join(" → ")}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#F5C438]/45 bg-[#231F19] py-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#F5C438]">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-10 6L2 7" />
                  </svg>
                  <span>Sealed Bid — Secret Until Reveal</span>
                </div>
              )}

              {timerPct !== null && !paused && (
                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#F5C438] transition-all duration-200"
                    style={{ width: `${timerPct}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex h-44 w-full max-w-[420px] items-center justify-center rounded-3xl border border-white/10 bg-[#1B1917] font-mono text-xs uppercase text-[#A8A095]">
            Next lot loading...
          </div>
        )}
      </main>

      {/* >>> 3. COMPACT MY SQUAD DRAWER */}
      {myRoster.length > 0 && (
        <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto rounded-xl border border-white/10 bg-[#141210] px-2.5 py-1.5">
          <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-wider text-[#A8A095]">
            My Squad
          </span>
          {myRoster.map((entry) => (
            <div
              key={`${entry.itemIndex}-${entry.item.id}`}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#24211E] py-0.5 pl-0.5 pr-1.5"
            >
              <EntityBadge
                name={entry.item.name}
                packId={packId}
                tags={entry.item.tags}
                image={entry.item.image}
                accentColor="#F5C438"
                size="xs"
              />
              <span className="max-w-[84px] truncate font-sans text-[10px] font-bold text-[#F5F0E6]">
                {entry.item.name}
              </span>
              {entry.price !== null && (
                <span className="font-tabular font-mono text-[10px] font-bold text-[#F5C438]">
                  ${entry.price}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {errorMessage !== null && (
        <p role="alert" className="shrink-0 text-center font-mono text-[11px] text-[#EF4444]">
          {errorMessage}
        </p>
      )}

      {/* >>> 4. TACTILE BIDDING CONSOLE */}
      <section className="shrink-0 rounded-2xl border border-[#F5C438]/25 bg-[#1B1814] p-2.5 shadow-[0_5px_0_#090807] sm:p-3">
        {isAutoFill ? (
          isSpectator ? (
            <div className="py-3 text-center font-mono text-xs font-bold uppercase text-[#F5C438]">
              Auto-filling {autoFillWinnerName ?? ""} at $1
            </div>
          ) : (
            <button
              type="button"
              disabled={paused || lotLocked}
              onClick={onClaimAutoFill}
              className="btn-tactile flex h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#F5C438] font-display text-base font-extrabold uppercase text-[#121110] disabled:opacity-40"
            >
              <GavelIcon size={17} />
              <span>Flip Auto-Fill ($1)</span>
            </button>
          )
        ) : selfLeadsOpen ? (
          <div className="py-3.5 text-center font-mono text-xs font-bold uppercase tracking-wider text-[#F5C438]">
            You lead at ${currentBid}
          </div>
        ) : !canAct ? (
          <div className="py-3.5 text-center font-mono text-xs font-bold uppercase tracking-wider text-[#F5C438]">
            {waitingMessage ?? "Waiting for opponent..."}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {/* Wallet & Max Safe Bid Strip */}
            <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase">
              <span className="font-tabular text-[#A8A095]">
                Your Wallet:{" "}
                <strong className="text-[#F5F0E6]">
                  ${viewerBudget ?? "?"}
                </strong>
              </span>
              <span className="font-tabular text-[#F5C438]">
                Max Safe Bid: ${viewerMaxBid}
              </span>
            </div>

            {/* Single clean stepper control */}
            <div className="flex items-center justify-center gap-3 rounded-xl border border-white/12 bg-[#141210] p-1.5">
              <button
                type="button"
                aria-label="Decrease bid"
                disabled={controlsDisabled || bidAmount <= minBid}
                onClick={() => setBidAmount((v) => Math.max(minBid, v - 1))}
                className="btn-tactile-sm flex h-11 w-11 items-center justify-center rounded-lg bg-[#24211E] font-mono text-lg font-bold text-[#F5F0E6] disabled:opacity-30"
              >
                −
              </button>
              <span
                aria-live="polite"
                className="font-tabular min-w-[72px] text-center font-mono text-2xl font-bold text-[#F5C438]"
              >
                ${bidAmount}
              </span>
              <button
                type="button"
                aria-label="Increase bid"
                disabled={controlsDisabled || bidAmount >= viewerMaxBid}
                onClick={() => setBidAmount((v) => Math.min(viewerMaxBid, v + 1))}
                className="btn-tactile-sm flex h-11 w-11 items-center justify-center rounded-lg bg-[#24211E] font-mono text-lg font-bold text-[#F5F0E6] disabled:opacity-30"
              >
                +
              </button>
            </div>

            {/* Primary Action Split */}
            <div className="grid grid-cols-[1fr_1.6fr] gap-2">
              {bidding === "open" && !isOpeningBid ? (
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={onFold}
                  className="btn-tactile flex h-[50px] items-center justify-center rounded-xl bg-[#24211E] font-display text-sm font-extrabold uppercase tracking-wide text-[#A8A095] hover:text-[#F5F0E6] disabled:opacity-40"
                >
                  Pass
                </button>
              ) : bidding === "sealed" ? (
                <button
                  type="button"
                  disabled={controlsDisabled}
                  onClick={() => onBid(0)}
                  className="btn-tactile flex h-[50px] items-center justify-center rounded-xl bg-[#24211E] font-display text-sm font-extrabold uppercase tracking-wide text-[#A8A095] hover:text-[#F5F0E6] disabled:opacity-40"
                >
                  Pass ($0)
                </button>
              ) : (
                <div className="flex h-[50px] items-center justify-center rounded-xl border border-dashed border-white/12 font-mono text-[9px] font-bold uppercase text-[#6E685F]">
                  Opening Lot
                </div>
              )}

              <button
                type="button"
                disabled={controlsDisabled || viewerMaxBid < minBid || bidAmount > viewerMaxBid}
                onClick={() => onBid(bidAmount)}
                className="btn-tactile font-tabular flex h-[50px] items-center justify-center gap-2 rounded-xl bg-[#F5C438] font-display text-base font-extrabold uppercase tracking-wide text-[#121110] disabled:opacity-40"
              >
                <GavelIcon size={17} />
                <span>
                  {bidding === "sealed"
                    ? `Seal $${bidAmount}`
                    : `Bid $${bidAmount}`}
                </span>
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
