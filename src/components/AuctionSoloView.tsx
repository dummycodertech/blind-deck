import { useEffect, useRef, useState } from "react";
import { auctionEngine } from "../engine/auction.ts";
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
import { GameTopBar } from "./game/GameTopBar.tsx";
import { AuctionFloor } from "./modes/AuctionFloor.tsx";
import { ResultSharePoster } from "./share/ResultSharePoster.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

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
      <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="btn-tactile-sm flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#F5C438]">
              Solo vs AI
            </div>
            <h1 className="font-display text-2xl font-extrabold text-[var(--ink-primary)]">
              Blind $20 Auction
            </h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Bidding Format
          </h2>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            {(["open", "sealed"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBidding(mode)}
                className={`btn-tactile-sm min-h-12 rounded-xl font-display text-sm font-extrabold uppercase ${
                  bidding === mode
                    ? "bg-[#F5C438] text-[#161412]"
                    : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                }`}
              >
                {mode === "open" ? "Open Raising" : "Sealed Secret"}
              </button>
            ))}
          </div>

          <h2 className="mt-4 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Roster Size
          </h2>
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            {([5, 4] as const).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setRosterSize(size)}
                className={`btn-tactile-sm font-tabular min-h-12 rounded-xl font-mono text-xs font-bold uppercase ${
                  rosterSize === size
                    ? "bg-[var(--accent-brand)] text-[#161412]"
                    : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                }`}
              >
                {size === 5 ? "Standard (5)" : "Fast Mode (4)"}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Pack
          </h2>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {auctionPacks.map((pack) => {
              const active = selectedSlug === pack.slug;
              return (
                <button
                  key={pack.slug}
                  type="button"
                  onClick={() => setSelectedSlug(pack.slug)}
                  className={`btn-tactile-sm flex flex-col gap-2 rounded-2xl p-3 text-left ${
                    active
                      ? "border-[var(--ink-primary)] bg-[var(--bg-surface-2)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                  }`}
                >
                  <EntityBadge name={pack.title} packId={pack.slug} accentColor={active ? "#F5C438" : undefined} size="sm" />
                  <span className="line-clamp-2 font-display text-sm font-extrabold text-[var(--ink-primary)]">
                    {pack.title}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {error !== null && (
          <p role="alert" className="text-center font-mono text-xs text-[#EF4444]">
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
          className="btn-tactile mt-auto min-h-14 w-full rounded-2xl bg-[#F5C438] px-4 font-display text-base font-extrabold uppercase tracking-wide text-[#161412] disabled:opacity-40"
        >
          {loading ? "Shuffling..." : "Open Auction Floor"}
        </button>
      </div>
    );
  }

  const view = auctionEngine.view(state, HUMAN_ID);

  // >>> END SCREEN WITH RESULT SHARE POSTER
  if (view.isOver && view.summary !== null) {
    const [youSum, aiSum] = view.summary.players;
    const shareUrl = buildAuctionUrl(activePack.slug, activePack.version, activeSeed, {
      bidding: state.config.bidding,
      fast: state.config.rosterSize === 4,
      ...(typeof window !== "undefined" ? { origin: window.location.origin } : {}),
    });

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-5 px-4 pb-10 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="btn-tactile-sm flex h-10 items-center rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--ink-secondary)]"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#F5C438]">
              Auction Complete
            </div>
            <h1 className="font-display text-xl font-extrabold text-[var(--ink-primary)]">
              {activePack.title}
            </h1>
          </div>
          <SoundToggle />
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[auto_1fr] lg:items-start">
          <ResultSharePoster
            packTitle={activePack.title}
            packId={activePack.slug}
            seed={activeSeed}
            shareUrl={shareUrl}
            subtitle={`${state.config.bidding.toUpperCase()} BIDDING`}
            model={{
              kind: "auction",
              playerName: "You",
              summary: youSum,
              bidding: state.config.bidding,
            }}
            onPlayAgain={() =>
              void startRound(
                activePack.slug,
                generateSeed(),
                state.config.bidding,
                state.config.rosterSize,
                null,
                true,
              )
            }
            playAgainLabel="New Seed"
            onSwitchMode={onHome}
          />

          <div className="flex flex-col gap-3">
            {[
              { label: "You", data: youSum },
              { label: "AI Bidder", data: aiSum },
            ].map(({ label, data }) => (
              <section
                key={data.playerId}
                className="flex flex-col gap-2 rounded-2xl border border-[#F5C438]/25 bg-[var(--bg-surface)] p-3.5 shadow-[0_4px_0_#090807]"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-extrabold text-[var(--ink-primary)]">
                    {label}
                  </h2>
                  <div className="font-tabular font-mono text-[11px] text-[#F5C438]">
                    Spent ${data.totalSpend} | Left ${data.remainingBudget} | Rating {data.deckRating}
                  </div>
                </div>
                {data.biggestSteal !== null && (
                  <p className="font-mono text-[11px] text-[#22C55E]">
                    Biggest steal ({view.summary?.basis === "taste" ? "opinion" : "value"}):{" "}
                    {data.biggestSteal.itemName} (${data.biggestSteal.price})
                  </p>
                )}
                <div className="flex flex-col gap-1.5">
                  {data.roster.map((entry) => (
                    <div
                      key={entry.item.id}
                      className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#24211E] p-2"
                    >
                      <EntityBadge
                        name={entry.item.name}
                        packId={activePack.slug}
                        tags={entry.item.tags}
                        image={entry.item.image}
                        accentColor={entry.item.sabotage === true ? "#EF4444" : "#F5C438"}
                        size="xs"
                      />
                      <span className="min-w-0 flex-1 truncate font-display text-sm font-extrabold text-[#F5F0E6]">
                        {entry.item.name}
                      </span>
                      <span className="font-tabular shrink-0 rounded-md bg-[#F5C438] px-2 py-0.5 font-mono text-xs font-bold text-[#161412]">
                        ${entry.price}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // >>> ACTIVE AUCTION FLOOR
  const you = view.players[0];
  const ai = view.players[1];
  const isYourTurn =
    view.bidding === "sealed"
      ? !view.viewerHasSealedBid
      : view.turnPlayerId === HUMAN_ID;

  return (
    <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
      <GameTopBar
        modeLabel={`Auction | ${view.bidding}`}
        modeColor="#F5C438"
        packTitle={activePack.title}
        currentIndex={Math.min(view.currentIndex + 1, view.totalItems)}
        totalCount={view.totalItems}
        progressLabel="LOT"
        exitLabel="EXIT"
        confirmExit
        onExit={() => setState(null)}
      />

      {versionMismatch && (
        <div className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold text-[var(--accent-gold)]">
          Pack version differs from link; deck may differ.
        </div>
      )}

      <AuctionFloor
        packId={activePack.slug}
        bidding={view.bidding}
        lotIndex={view.currentIndex}
        totalLots={view.totalItems}
        rosterSize={view.rosterSize}
        currentItem={view.currentItem}
        isOpeningBid={view.isOpeningBid}
        currentBid={view.currentBid}
        highestBidderName={view.highestBidderId === HUMAN_ID ? "You" : view.highestBidderId === AI_ID ? "AI Bidder" : null}
        isViewerHighBidder={view.bidding === "open" && view.highestBidderId === HUMAN_ID}
        bidTrail={(view.lotBids ?? []).map((entry) => ({
          label: entry.playerId === HUMAN_ID ? "You" : "AI Bidder",
          amount: entry.amount,
        }))}
        isAutoFill={view.isAutoFill}
        autoFillWinnerName={view.autoFillPlayerId === HUMAN_ID ? "You" : "AI Bidder"}
        canAct={isYourTurn}
        isSpectator={false}
        waitingMessage="AI is deciding..."
        viewerBudget={you.budget}
        viewerMaxBid={view.viewerMaxLegalBid ?? 0}
        myRoster={you.roster}
        competitors={[
          {
            playerId: HUMAN_ID,
            name: "You",
            isSelf: true,
            budget: you.budget,
            rosterCount: you.rosterCount,
            connected: true,
            isTurn: view.bidding === "open" && view.turnPlayerId === HUMAN_ID,
            isHighBidder: view.bidding === "open" && view.highestBidderId === HUMAN_ID,
            hasSubmittedSealed: view.bidding === "sealed" && you.hasSubmittedSealed,
          },
          {
            playerId: AI_ID,
            name: "AI Bidder",
            isSelf: false,
            budget: ai.budget,
            rosterCount: ai.rosterCount,
            connected: true,
            isTurn: view.bidding === "open" && view.turnPlayerId === AI_ID,
            isHighBidder: view.bidding === "open" && view.highestBidderId === AI_ID,
            hasSubmittedSealed: view.bidding === "sealed" && ai.hasSubmittedSealed,
          },
        ]}
        lastAward={view.lastAward}
        lastAwardWinnerName={view.lastAward?.winnerId === HUMAN_ID ? "You" : "AI Bidder"}
        errorMessage={error}
        onBid={handleHumanBid}
        onFold={handleHumanFold}
        onClaimAutoFill={handleAutoFillStep}
      />
    </div>
  );
}
