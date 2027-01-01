import { useEffect, useRef, useState } from "react";
import { cappedPlacementEngine } from "../engine/cappedPlacement.ts";
import { sampleEntityDeck } from "../engine/sampler.ts";
import {
  createTierCappedConfig,
  createTierClassicConfig,
  TOP_10_CONFIG,
  TOP_5_CONFIG,
  type PlacementConfig,
  type PlacementModeKey,
  type PlacementState,
} from "../engine/types.ts";
import { getModeDef, isPackCompatibleWithMode } from "../lib/modes.ts";
import { loadEntityPack } from "../lib/packs.ts";
import {
  buildModeUrl,
  generateSeed,
  hasPackVersionMismatch,
  type ModeUrlParams,
} from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import type { EntityPoolPack, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import {
  MODE_VISUAL_META,
  TIER_LIST_COLORS,
  type TierLetter,
} from "../styles/palette.ts";
import { GameTopBar } from "./game/GameTopBar.tsx";
import { ModeShareCardModal } from "./ModeShareCardModal.tsx";
import { BlindRankingBoard } from "./modes/BlindRankingBoard.tsx";
import { TierListBoard } from "./modes/TierListBoard.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES
interface PlacementSoloViewProps {
  mode: PlacementModeKey;
  packs: readonly PackIndexEntry[];
  urlParams: ModeUrlParams;
  onNavigateUrl: (url: string, replace?: boolean) => void;
  onHome: () => void;
}

function buildConfig(
  mode: PlacementModeKey,
  tierSize: 12 | 15,
  basis: "taste" | "objective",
): PlacementConfig {
  if (mode === "top_5") return { ...TOP_5_CONFIG, basis };
  if (mode === "top_10") return { ...TOP_10_CONFIG, basis };
  if (mode === "tier_list_classic") return createTierClassicConfig(tierSize, basis);
  return createTierCappedConfig(tierSize, basis);
}

function getTierColor(label: string): string {
  const key = label.trim().toUpperCase();
  if (key in TIER_LIST_COLORS) {
    return TIER_LIST_COLORS[key as TierLetter];
  }
  return "#8B7BFF";
}

function getRankColor(rank: number): { bg: string; ink: string } {
  if (rank === 1) return { bg: "#F5C438", ink: "#161412" };
  if (rank === 2) return { bg: "#CBD5E1", ink: "#161412" };
  if (rank === 3) return { bg: "#D97706", ink: "#161412" };
  return { bg: "#2A2724", ink: "#A8A095" };
}

// >>> COMPONENT
export function PlacementSoloView({
  mode,
  packs,
  urlParams,
  onNavigateUrl,
  onHome,
}: PlacementSoloViewProps) {
  const modeDef = getModeDef(mode);
  const modeMeta = MODE_VISUAL_META[mode];
  const isTierMode = mode === "tier_list_classic" || mode === "tier_list_capped";
  const isCapped = mode === "tier_list_capped";
  const isTop10 = mode === "top_10";
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const compatPacks = packs.filter((p) => isPackCompatibleWithMode(p, mode));

  const [selectedSlug, setSelectedSlug] = useState(
    urlParams.pack ?? compatPacks[0]?.slug ?? "movies",
  );
  const [tierSize, setTierSize] = useState<12 | 15>(urlParams.size ?? 12);
  const [activePack, setActivePack] = useState<EntityPoolPack | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [state, setState] = useState<PlacementState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const startedKeyRef = useRef<string | null>(null);

  async function startRound(
    slug: string,
    seed: string,
    size: 12 | 15,
    requestedVersion: number | null,
    syncUrl: boolean,
  ) {
    setLoading(true);
    setError(null);
    setShareOpen(false);
    try {
      const pack = await loadEntityPack(slug);
      const config = buildConfig(mode, size, pack.basis);
      const samplerMode = isTierMode ? "blind_tier" : "blind_top";
      const sampled = sampleEntityDeck(pack, config.deckSize, samplerMode, seed);
      if (!sampled.ok) {
        setError(sampled.error.message);
        setLoading(false);
        return;
      }
      setActivePack(pack);
      setActiveSeed(seed);
      setVersionMismatch(hasPackVersionMismatch(requestedVersion, pack.version));
      setState(cappedPlacementEngine.init(sampled.deck, config));
      setLoading(false);
      playCue("flip", soundEnabled);

      if (syncUrl) {
        startedKeyRef.current = `${mode}|${pack.slug}|${seed}|${size}`;
        onNavigateUrl(
          buildModeUrl(modeDef.slug, pack.slug, pack.version, seed, {
            ...(isTierMode ? { size } : {}),
          }),
          true,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load pack.");
      setLoading(false);
    }
  }

  useEffect(() => {
    setState(null);
    setActivePack(null);
    setActiveSeed(null);
    startedKeyRef.current = null;
  }, [mode]);

  useEffect(() => {
    if (urlParams.pack === null || urlParams.seed === null) return;
    const size = urlParams.size ?? 12;
    const key = `${mode}|${urlParams.pack}|${urlParams.seed}|${size}`;
    if (startedKeyRef.current === key) return;
    startedKeyRef.current = key;
    void startRound(urlParams.pack, urlParams.seed, size, urlParams.version, false);
  }, [mode, urlParams]);

  function handlePlace(slotId: string) {
    if (state === null) return;
    const res = cappedPlacementEngine.reduce(state, { type: "place", slotId });
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setError(null);
    const forcedNow = cappedPlacementEngine.view(state, "solo").forcedSlotId !== null;
    playCue(forcedNow ? "forced" : "lock", soundEnabled);
    vibrate(18, soundEnabled);
    setState(res.state);
  }

  // >>> SETUP
  if (state === null || activePack === null || activeSeed === null) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="btn-tactile-sm flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div
              className="font-mono text-[10px] font-bold uppercase tracking-[0.18em]"
              style={{ color: modeMeta.accent }}
            >
              {modeMeta.badge}
            </div>
            <h1 className="font-display text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink-primary)]">
              {modeDef.label}
            </h1>
          </div>
          <SoundToggle />
        </header>

        {isTierMode && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
              Deck Size
            </h2>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              {([12, 15] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setTierSize(sz)}
                  className={`btn-tactile-sm font-tabular min-h-12 rounded-xl font-mono text-xs font-bold uppercase tracking-wider ${
                    tierSize === sz
                      ? "text-[#161412]"
                      : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                  }`}
                  style={tierSize === sz ? { backgroundColor: modeMeta.accent } : undefined}
                >
                  {sz} Cards
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Pick a Pack
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {compatPacks.map((pack) => {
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
                  <div className="flex items-start justify-between gap-2">
                    <EntityBadge
                      name={pack.title}
                      packId={pack.slug}
                      accentColor={active ? modeMeta.accent : undefined}
                      size="sm"
                    />
                    <span className="font-tabular font-mono text-[10px] font-bold text-[var(--ink-muted)]">
                      {pack.itemCount}
                    </span>
                  </div>
                  <span className="line-clamp-2 font-display text-sm font-extrabold leading-tight text-[var(--ink-primary)]">
                    {pack.title}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {error !== null && (
          <p role="alert" className="text-center font-mono text-xs text-[var(--accent-cut)]">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={loading || compatPacks.length === 0}
          onClick={() => void startRound(selectedSlug, generateSeed(), tierSize, null, true)}
          className="btn-tactile mt-auto min-h-14 w-full rounded-2xl bg-[var(--accent-brand)] px-4 font-display text-base font-extrabold uppercase tracking-wide text-[#161412] disabled:opacity-40"
        >
          {loading ? "Shuffling..." : "Deal Cards"}
        </button>
      </div>
    );
  }

  const view = cappedPlacementEngine.view(state, "solo");

  // >>> RESULTS
  if (view.isOver && view.summary !== null) {
    const shareUrl = buildModeUrl(modeDef.slug, activePack.slug, activePack.version, activeSeed, {
      ...(isTierMode ? { size: tierSize } : {}),
      ...(typeof window !== "undefined" ? { origin: window.location.origin } : {}),
    });

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-4 px-4 pb-10 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="btn-tactile-sm flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div
              className="font-mono text-[10px] font-bold uppercase tracking-[0.18em]"
              style={{ color: modeMeta.accent }}
            >
              {modeDef.label}
            </div>
            <h1 className="font-display text-xl font-extrabold tracking-[-0.03em] text-[var(--ink-primary)]">
              {activePack.title}
            </h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 text-center shadow-[0_5px_0_#090807]">
          <p className="font-tabular font-mono text-xs font-bold tracking-widest text-[var(--accent-gold)]">
            SEED {activeSeed}
          </p>
          {view.summary.chaosScore !== null && (
            <p className="font-tabular mt-1 font-display text-3xl font-extrabold text-[var(--accent-brand)]">
              Chaos Score: {view.summary.chaosScore}%
            </p>
          )}
          {view.summary.topTrapBadge && (
            <p className="mt-2 inline-block rounded-lg border border-[var(--accent-cut)] bg-[var(--accent-cut)]/15 px-3 py-1 font-mono text-xs font-bold uppercase text-[#FF8A8A]">
              Trap Badge: {view.summary.topTrapItemName} at {isTierMode ? "S" : "#1"}
            </p>
          )}
          {view.summary.basis === "taste" && (
            <p className="mt-1.5 font-sans text-xs text-[var(--ink-secondary)]">
              Taste pack: rankings reflect your call, not objective truth.
            </p>
          )}
          <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="btn-tactile min-h-12 rounded-xl bg-[var(--accent-brand)] px-3 font-display text-sm font-extrabold uppercase text-[#161412]"
            >
              Share Card
            </button>
            <button
              type="button"
              onClick={() => void startRound(activePack.slug, generateSeed(), tierSize, null, true)}
              className="btn-tactile min-h-12 rounded-xl bg-[var(--accent-gold)] px-3 font-display text-sm font-extrabold uppercase text-[#161412]"
            >
              New Seed
            </button>
          </div>
        </section>

        {/* Results Board matching authentic mode visual */}
        {isTierMode ? (
          <main className="flex flex-col divide-y divide-black/70 overflow-hidden rounded-2xl border border-white/10 bg-[#161412] shadow-[0_6px_0_#090807]">
            {view.summary.slots.map((slot) => {
              const color = getTierColor(slot.label);
              return (
                <div key={slot.id} className="flex min-h-[60px] items-stretch">
                  <div
                    className="flex w-[64px] shrink-0 flex-col items-center justify-center text-[#161412] sm:w-[76px]"
                    style={{
                      backgroundColor: color,
                      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.35)",
                    }}
                  >
                    <span className="font-display text-2xl font-extrabold leading-none">
                      {slot.label}
                    </span>
                    <span className="font-tabular mt-0.5 rounded bg-black/20 px-1.5 font-mono text-[9px] font-bold">
                      {slot.items.length}
                      {slot.capacity !== null ? `/${slot.capacity}` : ""}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-wrap items-center gap-2 bg-[#1E1C1A] p-2.5">
                    {slot.items.length === 0 ? (
                      <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                        Empty
                      </span>
                    ) : (
                      slot.items.map((item) => (
                        <div
                          key={item.id}
                          className={`flex items-center gap-2 rounded-lg border py-1 pl-1 pr-2.5 ${
                            item.sabotage === true
                              ? "border-[var(--accent-cut)] bg-[var(--accent-cut)]/15"
                              : "border-white/12 bg-[#2A2622]"
                          }`}
                        >
                          <EntityBadge
                            name={item.name}
                            packId={activePack.slug}
                            tags={item.tags}
                            accentColor={item.sabotage === true ? "#EF4444" : color}
                            size="xs"
                          />
                          <span className="font-sans text-xs font-bold text-[#F5F0E6]">
                            {item.name}
                          </span>
                          {item.sabotage === true && (
                            <span className="rounded bg-[var(--accent-cut)] px-1 py-0.5 font-mono text-[8px] font-bold uppercase text-white">
                              TRAP
                            </span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </main>
        ) : (
          <main className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {view.summary.slots.map((slot, idx) => {
              const rank = Number.parseInt(slot.id, 10) || idx + 1;
              const badge = getRankColor(rank);
              const item = slot.items[0] ?? null;
              return (
                <div
                  key={slot.id}
                  className={`flex items-center gap-3 rounded-xl border p-2.5 shadow-[0_3px_0_#090807] ${
                    item?.sabotage === true
                      ? "border-[var(--accent-cut)] bg-[var(--accent-cut)]/12"
                      : "border-white/12 bg-[var(--bg-surface)]"
                  }`}
                >
                  <span
                    className="font-tabular flex h-10 w-10 shrink-0 items-center justify-center rounded-lg font-display text-lg font-extrabold"
                    style={{ backgroundColor: badge.bg, color: badge.ink }}
                  >
                    {rank}
                  </span>
                  {item !== null ? (
                    <>
                      <EntityBadge
                        name={item.name}
                        packId={activePack.slug}
                        tags={item.tags}
                        accentColor={item.sabotage === true ? "#EF4444" : badge.bg}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-display text-base font-extrabold text-[var(--ink-primary)]">
                          {item.name}
                        </div>
                        {item.subtitle !== undefined && (
                          <div className="truncate font-sans text-xs text-[var(--ink-secondary)]">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                      {item.sabotage === true && (
                        <span className="shrink-0 rounded bg-[var(--accent-cut)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-white">
                          TRAP
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="font-mono text-xs text-[var(--ink-muted)]">Empty</span>
                  )}
                </div>
              );
            })}
          </main>
        )}

        {shareOpen && (
          <ModeShareCardModal
            data={{
              modeLabel: modeDef.label,
              packTitle: activePack.title,
              basis: view.summary.basis,
              seed: activeSeed,
              shareUrl,
              headline:
                view.summary.chaosScore !== null
                  ? `Chaos Score: ${view.summary.chaosScore}%`
                  : view.summary.topTrapBadge
                    ? `Trap at ${isTierMode ? "S" : "#1"}: ${view.summary.topTrapItemName}`
                    : `${view.summary.deckSize} cards ranked blind`,
              sections: view.summary.slots.map((slot) => ({
                heading: slot.label,
                accent: slot.items.some((i) => i.sabotage === true) ? "crimson" : "emerald",
                lines: slot.items.map((i) => i.name),
              })),
            }}
            onClose={() => setShareOpen(false)}
          />
        )}
      </div>
    );
  }

  // >>> ACTIVE BOARD-FIRST DECISION SCREEN
  return (
    <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
      <GameTopBar
        modeLabel={modeDef.label}
        modeColor={modeMeta.accent}
        packTitle={activePack.title}
        currentIndex={view.currentIndex + 1}
        totalCount={view.totalItems}
        exitLabel="EXIT"
        confirmExit
        onExit={() => setState(null)}
      />

      {versionMismatch && (
        <div className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold text-[var(--accent-gold)]">
          Pack version differs from link; deck may differ.
        </div>
      )}

      {isTierMode ? (
        <TierListBoard
          packId={activePack.slug}
          currentItem={view.currentItem}
          currentIndex={view.currentIndex}
          totalItems={view.totalItems}
          slots={view.slots}
          isCapped={isCapped}
          onPlace={handlePlace}
          errorMessage={error}
        />
      ) : (
        <BlindRankingBoard
          packId={activePack.slug}
          isTop10={isTop10}
          currentItem={view.currentItem}
          currentIndex={view.currentIndex}
          totalItems={view.totalItems}
          slots={view.slots}
          onPlace={handlePlace}
          errorMessage={error}
        />
      )}
    </div>
  );
}
