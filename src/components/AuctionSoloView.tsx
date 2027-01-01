import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { auctionEngine, getMaxLegalBid } from "../engine/auction.ts";
import { chooseAuctionAiAction } from "../engine/auctionAi.ts";
import { sampleEntityDeck } from "../engine/sampler.ts";
import type {
  AuctionBidding,
  AuctionRosterSize,
  AuctionState,
} from "../engine/types.ts";
import { loadEntityPack } from "../lib/packs.ts";
import {
  buildAuctionUrl,
  generateSeed,
  hasPackVersionMismatch,
  type AuctionUrlParams,
} from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import type { EntityPoolPack, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { AuctionShareCardModal } from "./AuctionShareCardModal.tsx";
import { MonogramCard } from "./MonogramCard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface AuctionSoloViewProps {
  packs: readonly PackIndexEntry[];
  urlParams: AuctionUrlParams;
  onNavigateUrl: (url: string, replace?: boolean) => void;
  onHome: () => void;
}

const HUMAN_ID = "you";
const AI_ID = "ai";

// >>> COMPONENT
export function AuctionSoloView({
  packs,
  urlParams,
  onNavigateUrl,
  onHome,
}: AuctionSoloViewProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const [shareOpen, setShareOpen] = useState(false);

  const [selectedSlug, setSelectedSlug] = useState(
    urlParams.pack ?? packs[0]?.slug ?? "ipl-legends",
  );
  const [bidding, setBidding] = useState<AuctionBidding>(urlParams.bidding);
  const [rosterSize, setRosterSize] = useState<AuctionRosterSize>(
    urlParams.fast ? 4 : 5,
  );
  const [activePack, setActivePack] = useState<EntityPoolPack | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [state, setState] = useState<AuctionState | null>(null);
  const [bidAmount, setBidAmount] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startedFromUrlRef = useRef<string | null>(null);

  async function startRound(
    slug: string,
    seed: string,
    modeBidding: AuctionBidding,
    size: AuctionRosterSize,
    requestedVersion: number | null,
    syncUrl: boolean,
  ) {
    setLoading(true);
    setError(null);
    setShareOpen(false);
    try {
      const pack = await loadEntityPack(slug);
      if (!pack.compatibleModes.includes("auction")) {
        setError(`"${pack.title}" does not support Auction.`);
        setLoading(false);
        return;
      }
      const sampled = sampleEntityDeck(pack, size * 2, "auction", seed);
      if (!sampled.ok) {
        setError(sampled.error.message);
        setLoading(false);
        return;
      }

      const initial = auctionEngine.init(sampled.deck, {
        budget: 20,
        rosterSize: size,
        bidding: modeBidding,
        playerIds: [HUMAN_ID, AI_ID],
        basis: pack.basis,
      });

      setActivePack(pack);
      setActiveSeed(seed);
      setVersionMismatch(hasPackVersionMismatch(requestedVersion, pack.version));
      setState(initial);
      setBidAmount(1);
      setLoading(false);
      playCue("flip", soundEnabled);

      if (syncUrl) {
        const nextUrl = buildAuctionUrl(pack.slug, pack.version, seed, {
          bidding: modeBidding,
          fast: size === 4,
        });
        startedFromUrlRef.current = `${pack.slug}|${seed}|${modeBidding}|${size}`;
        onNavigateUrl(nextUrl, true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load pack.");
      setLoading(false);
    }
  }

  // Hydrate automatically when opened via seed link with ?pack=&seed=.
  useEffect(() => {
    if (urlParams.pack === null || urlParams.seed === null) {
      return;
    }
    const size: AuctionRosterSize = urlParams.fast ? 4 : 5;
    const key = `${urlParams.pack}|${urlParams.seed}|${urlParams.bidding}|${size}`;
    if (startedFromUrlRef.current === key) {
      return;
    }
    startedFromUrlRef.current = key;
    void startRound(
      urlParams.pack,
      urlParams.seed,
      urlParams.bidding,
      size,
      urlParams.version,
      false,
    );
  }, [urlParams]);

  // Keep bidAmount clamped to legal bounds on every state update.
  useEffect(() => {
    if (state === null || auctionEngine.isOver(state)) {
      return;
    }
    const human = state.players[0];
    const maxBid = getMaxLegalBid(
      human.budget,
      state.config.rosterSize,
      human.roster.length,
    );
    const minBid =
      state.config.bidding === "sealed"
        ? 0
        : state.isOpeningBid
          ? 1
          : state.currentBid + 1;
    setBidAmount((prev) => Math.max(minBid, Math.min(maxBid, prev)));
  }, [state]);

  // Trigger seeded AI turn automatically (never during auto-fill; user taps to flip).
  useEffect(() => {
    if (state === null || activeSeed === null || auctionEngine.isOver(state)) {
      return;
    }
    const view = auctionEngine.view(state, HUMAN_ID);
    if (view.isAutoFill) {
      return;
    }
    const aiNeedsToAct =
      state.config.bidding === "sealed"
        ? state.sealedBids[AI_ID] === undefined
        : state.turnPlayerId === AI_ID;

    if (!aiNeedsToAct) {
      return;
    }

    const timer = window.setTimeout(() => {
      const action = chooseAuctionAiAction(state, AI_ID, activeSeed);
      const next = auctionEngine.reduce(state, action);
      if (next.ok) {
        if (next.state.currentIndex > state.currentIndex) {
          playCue("lock", soundEnabled);
        } else if (action.type === "bid") {
          playCue("outbid", soundEnabled);
        }
        setState(next.state);
      }
    }, 320);

    return () => window.clearTimeout(timer);
  }, [state, activeSeed, soundEnabled]);

  function handleHumanBid(amount: number) {
    if (state === null) return;
    const action =
      state.config.bidding === "sealed"
        ? { type: "sealedBid" as const, playerId: HUMAN_ID, amount }
        : { type: "bid" as const, playerId: HUMAN_ID, amount };
    const next = auctionEngine.reduce(state, action);
    if (!next.ok) {
      setError(next.error.message);
      return;
    }
    setError(null);
    playCue("lock", soundEnabled);
    vibrate(18, soundEnabled);
    setState(next.state);
  }

  function handleHumanFold() {
    if (state === null) return;
    const next = auctionEngine.reduce(state, { type: "fold", playerId: HUMAN_ID });
    if (!next.ok) {
      setError(next.error.message);
      return;
    }
    setError(null);
    playCue("lock", soundEnabled);
    setState(next.state);
  }

  function handleAutoFillStep() {
    if (state === null) return;
    const view = auctionEngine.view(state, HUMAN_ID);
    if (!view.isAutoFill || view.autoFillPlayerId === null) return;
    const next = auctionEngine.reduce(state, {
      type: "claimAutoFill",
      playerId: view.autoFillPlayerId,
    });
    if (next.ok) {
      playCue("forced", soundEnabled);
      setState(next.state);
    }
  }

  // >>> SETUP SCREEN
  if (state === null || activePack === null || activeSeed === null) {
    const auctionPacks = packs.filter(
      (p) => p.modeType === "entity_pool" && p.compatibleModes.includes("auction"),
    );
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
              Solo vs AI
            </div>
            <h1 className="font-display text-xl font-extrabold text-card">
              Blind $20 Auction
            </h1>
          </div>
          <SoundToggle />
        </header>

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
          onClick={() =>
            void startRound(
              selectedSlug,
              generateSeed(),
              bidding,
              rosterSize,
              null,
              true,
            )
          }
          className="mt-auto min-h-14 w-full rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase tracking-wide text-canvas disabled:opacity-40"
        >
          {loading ? "Shuffling..." : "Start Auction"}
        </button>
      </div>
    );
  }

  const view = auctionEngine.view(state, HUMAN_ID);

  // >>> END SCREEN
  if (view.isOver && view.summary !== null) {
    const [youSum, aiSum] = view.summary.players;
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
          {view.summary.basis === "taste" && (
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
              onClick={() =>
                void startRound(
                  activePack.slug,
                  generateSeed(),
                  state.config.bidding,
                  state.config.rosterSize,
                  null,
                  true,
                )
              }
              className="min-h-12 rounded-xl bg-gold px-3 font-display text-sm font-bold text-canvas"
            >
              New Seed
            </button>
          </div>
        </section>

        {[
          { label: "You", data: youSum },
          { label: "AI Bidder", data: aiSum },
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
                Biggest steal ({view.summary?.basis === "taste" ? "opinion" : "value"}):{" "}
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
              playerNames: ["You", "AI"],
              seed: activeSeed,
              shareUrl,
              summary: view.summary,
            }}
            onClose={() => setShareOpen(false)}
          />
        )}
      </div>
    );
  }

  // >>> ACTIVE DECISION SCREEN (NO-SCROLL 360x640)
  const you = view.players[0];
  const ai = view.players[1];
  const isYourTurn =
    view.bidding === "sealed"
      ? !view.viewerHasSealedBid
      : view.turnPlayerId === HUMAN_ID;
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
          onClick={() => setState(null)}
          className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-[11px] font-bold uppercase text-card"
        >
          Quit
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="truncate font-display text-xs font-bold text-zinc-300">
            {activePack.title} ({view.bidding})
          </div>
          <div className="font-tabular font-mono text-xs font-bold text-gold">
            ITEM {Math.min(view.currentIndex + 1, view.totalItems)} / {view.totalItems}
          </div>
        </div>
        <SoundToggle />
      </header>

      {versionMismatch && (
        <div className="shrink-0 rounded-lg border border-gold/60 bg-surface px-3 py-1 text-center font-mono text-[10px] font-bold text-gold">
          Pack version differs from link; deck may differ.
        </div>
      )}

      {/* >>> WALLETS AND ROSTER COUNTS */}
      <div className="grid shrink-0 grid-cols-2 gap-2">
        <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-2">
          <div className="flex items-center justify-between font-mono text-[10px] font-bold text-emerald">
            <span>YOU</span>
            <span className="font-tabular">{you.rosterCount}/{view.rosterSize}</span>
          </div>
          <div className="font-tabular font-mono text-lg font-bold text-card">
            ${you.budget ?? "?"}
          </div>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-surface px-3 py-2">
          <div className="flex items-center justify-between font-mono text-[10px] font-bold text-accent">
            <span>AI</span>
            <span className="font-tabular">{ai.rosterCount}/{view.rosterSize}</span>
          </div>
          <div className="font-tabular font-mono text-lg font-bold text-card">
            {ai.budget !== null ? `$${ai.budget}` : "HIDDEN"}
          </div>
        </div>
      </div>

      {view.lastAward !== null && (
        <div className="shrink-0 rounded-lg border border-zinc-800 bg-surface px-3 py-1 text-center font-mono text-[11px] text-zinc-300">
          Last: <strong>{view.lastAward.item.name}</strong> -&gt;{" "}
          {view.lastAward.winnerId === HUMAN_ID ? "YOU" : "AI"}
          {view.lastAward.price !== null ? ` ($${view.lastAward.price})` : ""}
          {view.lastAward.autoFill ? " [AUTO-FILL]" : ""}
          {view.lastAward.autoFolded ? " [AUTO-FOLD]" : ""}
        </div>
      )}

      {/* >>> CARD STAGE */}
      <main className="relative flex min-h-0 flex-1 items-center justify-center py-0.5">
        {view.currentItem !== null && (
          <motion.div
            key={`${view.currentIndex}-${view.currentItem.id}`}
            initial={{ rotateY: -80, opacity: 0 }}
            animate={{ rotateY: 0, opacity: 1 }}
            transition={{ duration: 0.3 }}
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

      {/* >>> BIDDING CONTROLS */}
      {view.isAutoFill ? (
        <div className="flex shrink-0 flex-col gap-2">
          <div className="rounded-lg border border-gold bg-surface px-3 py-1 text-center font-mono text-[11px] font-bold uppercase text-gold">
            Auto-fill: {view.autoFillPlayerId === HUMAN_ID ? "You get" : "AI gets"} this for $1
          </div>
          <button
            type="button"
            onClick={handleAutoFillStep}
            className="min-h-14 w-full rounded-xl bg-gold px-4 font-display text-base font-extrabold uppercase text-canvas"
          >
            Flip Auto-Fill ($1)
          </button>
        </div>
      ) : !isYourTurn ? (
        <div className="flex min-h-14 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-surface font-mono text-xs font-bold uppercase tracking-wider text-gold">
          AI is deciding...
        </div>
      ) : (
        <div className="flex shrink-0 flex-col gap-2">
          <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-surface px-3 py-1.5 font-mono text-[11px]">
            <span className="text-zinc-400">
              {view.bidding === "open"
                ? view.isOpeningBid
                  ? "You open (min $1)"
                  : `Current $${view.currentBid} (${view.highestBidderId === HUMAN_ID ? "YOU" : "AI"})`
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

          <div className={`grid gap-2 ${view.bidding === "open" && !view.isOpeningBid ? "grid-cols-2" : "grid-cols-1"}`}>
            {view.bidding === "open" && !view.isOpeningBid && (
              <button
                type="button"
                onClick={handleHumanFold}
                className="min-h-14 rounded-xl bg-crimson px-4 font-display text-base font-extrabold uppercase text-white"
              >
                Fold
              </button>
            )}
            <button
              type="button"
              onClick={() => handleHumanBid(bidAmount)}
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
      )}
    </div>
  );
}
