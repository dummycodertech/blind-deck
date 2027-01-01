import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { auctionEngine, getMaxLegalBid } from "../engine/auction.ts";
import { sampleEntityDeck } from "../engine/sampler.ts";
import type {
  AuctionBidding,
  AuctionRosterSize,
  AuctionState,
} from "../engine/types.ts";
import { loadEntityPack } from "../lib/packs.ts";
import { buildAuctionUrl, generateSeed } from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import type { EntityPoolPack, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { AuctionShareCardModal } from "./AuctionShareCardModal.tsx";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface AuctionPassAndPlayProps {
  packs: readonly PackIndexEntry[];
  onSwitchMode?: () => void;
  onHome: () => void;
}

const P1_ID = "p1";
const P2_ID = "p2";

// >>> COMPONENT
export function AuctionPassAndPlay({
  packs,
  onSwitchMode,
  onHome,
}: AuctionPassAndPlayProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const [shareOpen, setShareOpen] = useState(false);
  const auctionPacks = packs.filter(
    (p) => p.modeType === "entity_pool" && p.compatibleModes.includes("auction"),
  );

  const [names, setNames] = useState<[string, string]>(["Player 1", "Player 2"]);
  const [selectedSlug, setSelectedSlug] = useState(
    auctionPacks[0]?.slug ?? packs[0]?.slug ?? "ipl-legends",
  );
  const [bidding, setBidding] = useState<AuctionBidding>("open");
  const [rosterSize, setRosterSize] = useState<AuctionRosterSize>(5);
  const [activePack, setActivePack] = useState<EntityPoolPack | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [activeNames, setActiveNames] = useState<[string, string]>(["Player 1", "Player 2"]);
  const [state, setState] = useState<AuctionState | null>(null);
  const [bidAmount, setBidAmount] = useState(1);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (
      auctionPacks.length > 0 &&
      !auctionPacks.some((p) => p.slug === selectedSlug)
    ) {
      setSelectedSlug(auctionPacks[0]!.slug); // auctionPacks.length > 0
    }
  }, [auctionPacks, selectedSlug]);

  function getActiveBidderId(current: AuctionState): string {
    if (current.config.bidding === "sealed") {
      if (current.sealedBids[P1_ID] === undefined) return P1_ID;
      return P2_ID;
    }
    return current.turnPlayerId;
  }

  function nameFor(playerId: string): string {
    return playerId === P1_ID ? activeNames[0] : activeNames[1];
  }

  // Clamp bidAmount whenever state changes.
  useEffect(() => {
    if (state === null || auctionEngine.isOver(state)) {
      return;
    }
    const actorId = getActiveBidderId(state);
    const player = state.players[0].id === actorId ? state.players[0] : state.players[1];
    const maxBid = getMaxLegalBid(
      player.budget,
      state.config.rosterSize,
      player.roster.length,
    );
    const minBid =
      state.config.bidding === "sealed"
        ? 0
        : state.isOpeningBid
          ? 1
          : state.currentBid + 1;
    setBidAmount(minBid > maxBid ? maxBid : minBid);
  }, [state]);

  async function handleStart() {
    const p1 = names[0].trim();
    const p2 = names[1].trim();
    if (p1.length < 1 || p1.length > 16 || p2.length < 1 || p2.length > 16) {
      setError("Each player name must be 1-16 characters.");
      return;
    }
    if (p1.toLowerCase() === p2.toLowerCase()) {
      setError("Player names must be unique.");
      return;
    }

    const packEntry =
      auctionPacks.find((p) => p.slug === selectedSlug) ?? auctionPacks[0];
    if (packEntry === undefined) {
      setError("No auction-compatible packs available.");
      return;
    }

    setLoading(true);
    setError(null);
    setShareOpen(false);
    try {
      const pack = await loadEntityPack(packEntry.slug);
      const seed = generateSeed();
      const sampled = sampleEntityDeck(pack, rosterSize * 2, "auction", seed);
      if (!sampled.ok) {
        setError(sampled.error.message);
        setLoading(false);
        return;
      }

      const initial = auctionEngine.init(sampled.deck, {
        budget: 20,
        rosterSize,
        bidding,
        playerIds: [P1_ID, P2_ID],
        basis: pack.basis,
      });
      setActivePack(pack);
      setActiveSeed(seed);
      setActiveNames([p1, p2]);
      setState(initial);
      setRevealedKey(null);
      setLoading(false);
      playCue("flip", soundEnabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load pack.");
      setLoading(false);
    }
  }

  function handleReset() {
    setState(null);
    setActivePack(null);
    setActiveSeed(null);
    setRevealedKey(null);
    setError(null);
    setShareOpen(false);
  }

  function handleBid(actorId: string, amount: number) {
    if (state === null) return;
    const action =
      state.config.bidding === "sealed"
        ? { type: "sealedBid" as const, playerId: actorId, amount }
        : { type: "bid" as const, playerId: actorId, amount };
    const next = auctionEngine.reduce(state, action);
    if (!next.ok) {
      setError(next.error.message);
      return;
    }
    setError(null);
    setRevealedKey(null);
    playCue(next.state.currentIndex > state.currentIndex ? "lock" : "outbid", soundEnabled);
    vibrate(18, soundEnabled);
    setState(next.state);
  }

  function handleFold(actorId: string) {
    if (state === null) return;
    const next = auctionEngine.reduce(state, { type: "fold", playerId: actorId });
    if (!next.ok) {
      setError(next.error.message);
      return;
    }
    setError(null);
    setRevealedKey(null);
    playCue("lock", soundEnabled);
    setState(next.state);
  }

  function handleAutoFillStep() {
    if (state === null) return;
    const view = auctionEngine.view(state, P1_ID);
    if (!view.isAutoFill || view.autoFillPlayerId === null) return;
    const next = auctionEngine.reduce(state, {
      type: "claimAutoFill",
      playerId: view.autoFillPlayerId,
    });
    if (next.ok) {
      playCue("forced", soundEnabled);
      setRevealedKey(null);
      setState(next.state);
    }
  }

  // >>> SETUP SCREEN
  if (state === null || activePack === null || activeSeed === null) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
              One Phone (2 Players)
            </div>
            <h1 className="font-display text-xl font-extrabold text-card">
              Blind $20 Auction
            </h1>
          </div>
          <SoundToggle />
        </header>

        {onSwitchMode !== undefined && (
          <button
            type="button"
            onClick={onSwitchMode}
            className="min-h-11 w-full rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase tracking-wider text-zinc-300"
          >
            Switch Mode (Keep 5 / Cut 5)
          </button>
        )}

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Bidders (2 Players)
          </h2>
          <div className="mt-2.5 flex flex-col gap-2">
            {[0, 1].map((idx) => (
              <input
                key={idx}
                type="text"
                maxLength={16}
                aria-label={`Bidder ${idx + 1} name`}
                value={names[idx]}
                onChange={(event) => {
                  const val = event.target.value;
                  setNames((prev) =>
                    idx === 0 ? [val, prev[1]] : [prev[0], val],
                  );
                }}
                className="min-h-12 w-full rounded-xl border border-zinc-700 bg-canvas px-3 font-display text-base font-bold text-card"
              />
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Bidding Format
          </h2>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {(["open", "sealed"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBidding(mode)}
                className={`min-h-12 rounded-xl border font-display text-sm font-bold uppercase ${
                  bidding === mode
                    ? "border-gold bg-gold text-canvas"
                    : "border-zinc-700 bg-canvas text-card"
                }`}
              >
                {mode === "open" ? "Open Raising" : "Sealed Secret"}
              </button>
            ))}
          </div>

          <h2 className="mt-4 font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Roster Size
          </h2>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {([5, 4] as const).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setRosterSize(size)}
                className={`font-tabular min-h-12 rounded-xl border font-mono text-xs font-bold uppercase ${
                  rosterSize === size
                    ? "border-accent bg-accent text-canvas"
                    : "border-zinc-700 bg-canvas text-card"
                }`}
              >
                {size === 5 ? "Standard (5)" : "Fast Mode (4)"}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Pack
          </h2>
          <div className="mt-2.5 flex flex-col gap-2">
            {auctionPacks.map((pack) => (
              <button
                key={pack.slug}
                type="button"
                onClick={() => setSelectedSlug(pack.slug)}
                className={`flex min-h-12 items-center justify-between rounded-xl border px-3 font-display text-sm font-bold ${
                  selectedSlug === pack.slug
                    ? "border-accent bg-canvas text-accent"
                    : "border-zinc-700 bg-canvas text-card"
                }`}
              >
                <span>{pack.title}</span>
                <span className="font-mono text-[10px] uppercase">
                  {selectedSlug === pack.slug ? "Selected" : "Choose"}
                </span>
              </button>
            ))}
          </div>
        </section>

        {error !== null && (
          <p role="alert" className="text-center font-mono text-xs text-crimson">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={loading || auctionPacks.length === 0}
          onClick={() => void handleStart()}
          className="mt-auto min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase tracking-wide text-canvas disabled:opacity-40"
        >
          {loading ? "Shuffling..." : "Start Pass & Play Auction"}
        </button>
      </div>
    );
  }

  // >>> END SCREEN
  const endCheck = auctionEngine.view(state, P1_ID);
  if (endCheck.isOver && endCheck.summary !== null) {
    const [p1Sum, p2Sum] = endCheck.summary.players;
    const shareUrl = buildAuctionUrl(activePack.slug, activePack.version, activeSeed, {
      bidding: state.config.bidding,
      fast: state.config.rosterSize === 4,
      ...(typeof window !== "undefined" ? { origin: window.location.origin } : {}),
    });

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
              Auction Complete
            </div>
            <h1 className="font-display text-xl font-extrabold text-card">
              {activePack.title}
            </h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-zinc-800 bg-surface p-4 text-center">
          <p className="font-tabular font-mono text-xs text-gold">
            SEED {activeSeed}  |  {state.config.bidding.toUpperCase()}
          </p>
          {endCheck.summary.basis === "taste" && (
            <p className="mt-1.5 text-[11px] text-zinc-400">
              Taste pack: Deck Rating and Biggest Steal are the deck&apos;s opinion, not fact.
            </p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="min-h-12 rounded-xl bg-accent px-3 font-display text-sm font-extrabold uppercase text-canvas"
            >
              Share Card
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="min-h-12 rounded-xl bg-gold px-3 font-display text-sm font-bold text-canvas"
            >
              Play Again
            </button>
          </div>
        </section>

        {[
          { label: activeNames[0], data: p1Sum },
          { label: activeNames[1], data: p2Sum },
        ].map(({ label, data }) => (
          <section
            key={data.playerId}
            className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-surface p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-extrabold text-card">
                {label}
              </h2>
              <div className="font-tabular text-right font-mono text-[11px] text-gold">
                Spent ${data.totalSpend}  |  Rating {data.deckRating}
              </div>
            </div>
            {data.biggestSteal !== null && (
              <p className="font-mono text-[11px] text-emerald">
                Biggest steal ({endCheck.summary?.basis === "taste" ? "opinion" : "value"}):{" "}
                {data.biggestSteal.itemName} (${data.biggestSteal.price})
              </p>
            )}
            <div className="flex flex-col gap-1.5">
              {data.roster.map((entry) => (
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
          </section>
        ))}

        {shareOpen && (
          <AuctionShareCardModal
            data={{
              packTitle: activePack.title,
              bidding: state.config.bidding,
              playerNames: activeNames,
              seed: activeSeed,
              shareUrl,
              summary: endCheck.summary,
            }}
            onClose={() => setShareOpen(false)}
          />
        )}
      </div>
    );
  }

  // >>> AUTO-FILL STEP (SHARED SCREEN, NO PRIVACY COVER NEEDED)
  const actorId = getActiveBidderId(state);
  const view = auctionEngine.view(state, actorId);
  if (view.isAutoFill) {
    const recipient = view.autoFillPlayerId !== null ? nameFor(view.autoFillPlayerId) : "";
    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
        <header className="flex shrink-0 items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card"
          >
            Quit
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
              Auto-Fill Flip
            </div>
            <div className="font-tabular font-mono text-xs font-bold text-card">
              ITEM {Math.min(view.currentIndex + 1, view.totalItems)} / {view.totalItems}
            </div>
          </div>
          <SoundToggle />
        </header>

        <main className="relative flex min-h-0 flex-1 items-center justify-center py-1">
          {view.currentItem !== null && (
            <MonogramCard
              id={view.currentItem.id}
              name={view.currentItem.name}
              subtitle={view.currentItem.subtitle}
              tags={view.currentItem.tags}
            />
          )}
        </main>

        <div className="flex shrink-0 flex-col gap-2">
          <div className="rounded-lg border border-gold bg-surface px-3 py-1.5 text-center font-mono text-xs font-bold uppercase text-gold">
            {recipient} auto-fills this item for $1
          </div>
          <button
            type="button"
            onClick={handleAutoFillStep}
            className="min-h-14 w-full rounded-xl bg-gold px-4 font-display text-base font-extrabold uppercase text-canvas"
          >
            Flip Auto-Fill ($1)
          </button>
        </div>
      </div>
    );
  }

  // >>> PRIVACY COVER ("PASS TO <NAME>")
  const turnKey = `${state.currentIndex}:${state.currentBid}:${actorId}`;
  if (revealedKey !== turnKey) {
    const actorName = nameFor(actorId);
    const last = view.lastAward;
    return (
      <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col items-center justify-center gap-5 overflow-hidden px-4 text-center">
        {last !== null && (
          <div className="rounded-xl border border-zinc-800 bg-surface px-4 py-2 font-mono text-xs text-zinc-300">
            Last: <strong>{last.item.name}</strong> -&gt; {nameFor(last.winnerId)}
            {last.price !== null ? ` ($${last.price})` : " (price hidden)"}
            {last.autoFolded ? " [AUTO-FOLD]" : ""}
          </div>
        )}
        <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-gold">
          Item {view.currentIndex + 1} / {view.totalItems}  |  {view.bidding.toUpperCase()}
        </p>
        <h1 className="font-display text-4xl font-extrabold text-card">
          Pass to {actorName}
        </h1>
        <p className="text-sm text-zinc-400">
          {view.bidding === "sealed"
            ? `Keep wallets and secret bids hidden until ${actorName} holds the phone.`
            : `Hand the phone to ${actorName} for the next bid.`}
        </p>
        <button
          type="button"
          onClick={() => {
            setRevealedKey(turnKey);
            playCue("flip", soundEnabled);
          }}
          className="min-h-14 w-full max-w-xs rounded-xl bg-accent px-6 font-display text-base font-extrabold uppercase tracking-wide text-canvas"
        >
          I am {actorName}
        </button>
      </div>
    );
  }

  // >>> ACTIVE BIDDING SCREEN (NO-SCROLL 360x640)
  const selfSlot = view.players[0].playerId === actorId ? view.players[0] : view.players[1];
  const oppSlot = view.players[0].playerId === actorId ? view.players[1] : view.players[0];
  const minBid =
    view.bidding === "sealed"
      ? 0
      : view.isOpeningBid
        ? 1
        : view.currentBid + 1;
  const maxBid = view.viewerMaxLegalBid ?? 0;

  return (
    <div className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-3">
      <header className="flex shrink-0 items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleReset}
          className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card"
        >
          Quit
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-sm font-extrabold text-gold">
            {nameFor(actorId)}
          </div>
          <div className="font-tabular font-mono text-xs text-zinc-300">
            ITEM {view.currentIndex + 1} / {view.totalItems} ({view.bidding})
          </div>
        </div>
        <SoundToggle />
      </header>

      <div className="grid shrink-0 grid-cols-2 gap-2">
        <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-2">
          <div className="flex items-center justify-between font-mono text-[10px] font-bold text-emerald">
            <span className="truncate">{nameFor(selfSlot.playerId)}</span>
            <span className="font-tabular">{selfSlot.rosterCount}/{view.rosterSize}</span>
          </div>
          <div className="font-tabular font-mono text-lg font-bold text-card">
            ${selfSlot.budget ?? "?"}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-2">
          <div className="flex items-center justify-between font-mono text-[10px] font-bold text-accent">
            <span className="truncate">{nameFor(oppSlot.playerId)}</span>
            <span className="font-tabular">{oppSlot.rosterCount}/{view.rosterSize}</span>
          </div>
          <div className="font-tabular font-mono text-lg font-bold text-card">
            {oppSlot.budget !== null ? `$${oppSlot.budget}` : "HIDDEN"}
          </div>
        </div>
      </div>

      <main className="relative flex min-h-0 flex-1 items-center justify-center py-0.5">
        {view.currentItem !== null && (
          <motion.div
            key={`${view.currentIndex}-${view.currentItem.id}`}
            initial={{ rotateY: -75, opacity: 0 }}
            animate={{ rotateY: 0, opacity: 1 }}
            transition={{ duration: 0.28 }}
            className="h-full w-full"
          >
            <MonogramCard
              id={view.currentItem.id}
              name={view.currentItem.name}
              subtitle={view.currentItem.subtitle}
              tags={view.currentItem.tags}
            />
          </motion.div>
        )}
      </main>

      {error !== null && (
        <p role="alert" className="shrink-0 text-center font-mono text-xs text-crimson">
          {error}
        </p>
      )}

      <div className="flex shrink-0 flex-col gap-2">
        <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3 py-1.5 font-mono text-[11px]">
          <span className="text-zinc-400">
            {view.bidding === "open"
              ? view.isOpeningBid
                ? "Opening bid (min $1)"
                : `Current $${view.currentBid} (${view.highestBidderId !== null ? nameFor(view.highestBidderId) : ""})`
              : "Secret bid (0 = pass)"}
          </span>
          <span className="font-tabular font-bold text-gold">
            Max ${maxBid}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Decrease bid"
            disabled={bidAmount <= minBid}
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
            disabled={bidAmount >= maxBid}
            onClick={() => setBidAmount((v) => Math.min(maxBid, v + 1))}
            className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface font-mono text-lg font-bold text-card disabled:opacity-40"
          >
            +
          </button>
        </div>

        <div
          className={`grid gap-2 ${
            view.bidding === "open" && !view.isOpeningBid
              ? "grid-cols-2"
              : "grid-cols-1"
          }`}
        >
          {view.bidding === "open" && !view.isOpeningBid && (
            <button
              type="button"
              onClick={() => handleFold(actorId)}
              className="min-h-14 rounded-xl bg-crimson px-4 font-display text-base font-extrabold uppercase text-white"
            >
              Fold
            </button>
          )}
          <button
            type="button"
            onClick={() => handleBid(actorId, bidAmount)}
            className="font-tabular min-h-14 rounded-xl bg-emerald px-4 font-display text-base font-extrabold uppercase text-canvas"
          >
            {view.bidding === "sealed"
              ? bidAmount === 0
                ? "Pass ($0)"
                : `Lock $${bidAmount}`
              : `Bid $${bidAmount}`}
          </button>
        </div>
      </div>
    </div>
  );
}
