import { useEffect, useMemo, useState } from "react";
import {
  BUDGET_SCENARIO_MANIFESTS,
  budgetScenarioToSearchManifest,
} from "../data/packs/budgetRegistry.ts";
import {
  CASES_SCENARIO_MANIFESTS,
  caseScenarioToSearchManifest,
} from "../data/packs/casesRegistry.ts";
import { getAllSearchableManifests } from "../data/packs/loader.ts";
import {
  getModeDef,
  isPackCompatibleWithMode,
  MODE_REGISTRY,
  type GameModeKey,
} from "../lib/modes.ts";
import {
  buildAuctionUrl,
  buildKeepCutUrl,
  buildModeUrl,
  generateSeed,
} from "../lib/seed.ts";
import type { PackIndexEntry } from "../schemas/pack.ts";
import { MODE_VISUAL_META, MODE_VISUAL_ORDER } from "../styles/palette.ts";
import type { PackManifest } from "../types/pack.ts";
import {
  InlinePackSearchInput,
  MatchReasonPill,
  useHybridPackSearch,
} from "./search/GlobalPackSearch.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES
export interface QuickLaunchModalProps {
  packs: readonly PackIndexEntry[];
  manifests?: ReadonlyMap<string, PackManifest> | undefined;
  initialMode: GameModeKey | null;
  initialPackSlug: string | null;
  roomsEnabled: boolean;
  creatingRoom: boolean;
  onClose: () => void;
  onLaunchSoloUrl: (url: string) => void;
  onCreateRoom: () => void;
}

// >>> COMPONENT
export function QuickLaunchModal({
  packs,
  manifests,
  initialMode,
  initialPackSlug,
  roomsEnabled,
  creatingRoom,
  onClose,
  onLaunchSoloUrl,
  onCreateRoom,
}: QuickLaunchModalProps) {
  const isPackFirst = initialMode === null && initialPackSlug !== null;

  const initialPack = useMemo(
    () =>
      initialPackSlug !== null
        ? (packs.find((p) => p.slug === initialPackSlug) ?? null)
        : null,
    [packs, initialPackSlug],
  );

  const compatibleModesForInitialPack = useMemo(() => {
    if (initialPack === null) {
      return MODE_VISUAL_ORDER;
    }
    return MODE_VISUAL_ORDER.filter((key) => isPackCompatibleWithMode(initialPack, key));
  }, [initialPack]);

  const [selectedMode, setSelectedMode] = useState<GameModeKey>(() => {
    if (initialMode !== null) {
      return initialMode;
    }
    return compatibleModesForInitialPack[0] ?? "keep_cut";
  });

  const isScenarioMode = selectedMode === "budget" || selectedMode === "briefcase";
  const [packSourceTab, setPackSourceTab] = useState<"scenario" | "classic">(() => {
    if (initialPackSlug !== null) {
      if (
        BUDGET_SCENARIO_MANIFESTS.some((s) => s.id === initialPackSlug) ||
        CASES_SCENARIO_MANIFESTS.some((s) => s.id === initialPackSlug)
      ) {
        return "scenario";
      }
      if (packs.some((p) => p.slug === initialPackSlug && p.modeType === "entity_pool")) {
        return "classic";
      }
    }
    return "scenario";
  });

  const scenarioManifests = useMemo<PackManifest[]>(() => {
    if (selectedMode === "budget") {
      return BUDGET_SCENARIO_MANIFESTS.map(budgetScenarioToSearchManifest);
    }
    if (selectedMode === "briefcase") {
      return CASES_SCENARIO_MANIFESTS.map(caseScenarioToSearchManifest);
    }
    return [];
  }, [selectedMode]);

  const classicEntityPacks = useMemo(
    () => packs.filter((p) => p.modeType === "entity_pool"),
    [packs],
  );

  const compatiblePacks = useMemo(() => {
    if (selectedMode === "budget" || selectedMode === "briefcase") {
      if (packSourceTab === "scenario") {
        return scenarioManifests.map(
          (m): PackIndexEntry => ({
            id: m.id,
            slug: m.id,
            title: m.name,
            description: m.shortHook,
            modeType: "slot_blueprint",
            compatibleModes: [selectedMode],
            basis: selectedMode === "budget" ? "objective" : "taste",
            itemCount: 4,
            version: 1,
          }),
        );
      }
      // Classic 28 entity_pool packs auto-adapted into Budget / Pick A Case.
      return classicEntityPacks;
    }
    return packs.filter((p) => isPackCompatibleWithMode(p, selectedMode));
  }, [packs, selectedMode, packSourceTab, scenarioManifests, classicEntityPacks]);

  const [selectedPackSlug, setSelectedPackSlug] = useState<string>(() => {
    if (initialPackSlug !== null) {
      return initialPackSlug;
    }
    return compatiblePacks[0]?.slug ?? "";
  });

  const [bidding, setBidding] = useState<"open" | "sealed">("open");
  const [tierDeckSize, setTierDeckSize] = useState<12 | 15>(12);
  const [budgetLimit, setBudgetLimit] = useState<12 | 15 | 18>(15);
  const [launchTarget, setLaunchTarget] = useState<"solo" | "room">("solo");
  const [packQuery, setPackQuery] = useState("");

  const fallbackManifests = useMemo(
    () => (manifests === undefined ? getAllSearchableManifests() : null),
    [manifests],
  );
  const compatibleManifests = useMemo<PackManifest[]>(() => {
    if (isScenarioMode && packSourceTab === "scenario") {
      return scenarioManifests;
    }
    const out: PackManifest[] = [];
    for (const pack of compatiblePacks) {
      const m =
        manifests !== undefined
          ? manifests.get(pack.slug)
          : fallbackManifests?.find((entry) => entry.id === pack.slug);
      if (m !== undefined) {
        out.push(m);
      }
    }
    return out;
  }, [isScenarioMode, packSourceTab, scenarioManifests, compatiblePacks, manifests, fallbackManifests]);

  const { results: launcherSearchResults, warmSemantic } = useHybridPackSearch(
    compatibleManifests,
    packQuery,
  );

  const visibleCompatiblePacks = useMemo(() => {
    const trimmed = packQuery.trim();
    if (trimmed.length === 0) {
      return compatiblePacks.map((pack) => ({
        pack,
        manifest: compatibleManifests.find((m) => m.id === pack.slug),
        matchReason: "EXACT" as const,
        matchedCards: [] as string[],
      }));
    }
    const packBySlug = new Map(compatiblePacks.map((p) => [p.slug, p]));
    return launcherSearchResults
      .map((hit) => {
        const pack = packBySlug.get(hit.packId);
        if (pack === undefined) return null;
        return {
          pack,
          manifest: hit.manifest,
          matchReason: hit.matchReason,
          matchedCards: hit.matchedCards,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [packQuery, compatiblePacks, compatibleManifests, launcherSearchResults]);

  // Keep selectedPackSlug valid when switching modes.
  useEffect(() => {
    if (compatiblePacks.length === 0) {
      return;
    }
    if (!compatiblePacks.some((p) => p.slug === selectedPackSlug)) {
      setSelectedPackSlug(compatiblePacks[0]?.slug ?? "");
    }
  }, [compatiblePacks, selectedPackSlug]);

  // Escape key dismissal and scroll lock.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const modeDef = getModeDef(selectedMode);
  const modeMeta = MODE_VISUAL_META[selectedMode];
  const activePack = compatiblePacks.find((p) => p.slug === selectedPackSlug) ?? null;

  function handleDeal() {
    if (launchTarget === "room" && roomsEnabled) {
      onCreateRoom();
      return;
    }
    if (activePack === null) {
      return;
    }
    const seed = generateSeed();
    if (selectedMode === "keep_cut") {
      onLaunchSoloUrl(buildKeepCutUrl(activePack.slug, activePack.version, seed));
      return;
    }
    if (selectedMode === "auction") {
      onLaunchSoloUrl(
        buildAuctionUrl(activePack.slug, activePack.version, seed, {
          bidding,
        }),
      );
      return;
    }
    const options: { size?: 12 | 15; budget?: number } = {};
    if (
      selectedMode === "tier_list_classic" ||
      selectedMode === "tier_list_capped"
    ) {
      options.size = tierDeckSize;
    } else if (selectedMode === "budget") {
      options.budget = budgetLimit;
    }
    onLaunchSoloUrl(
      buildModeUrl(
        modeDef.slug,
        activePack.slug,
        activePack.version,
        seed,
        options,
      ),
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#090807]/80 p-0 backdrop-blur-[3px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-launch-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-sheet-in flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl sm:rounded-3xl">
        {/* Top accent strip */}
        <div
          aria-hidden="true"
          className="h-1 w-full shrink-0"
          style={{ backgroundColor: modeMeta.accent }}
        />

        {/* Header */}
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            {isPackFirst && initialPack !== null && (
              <EntityBadge
                name={initialPack.title}
                packId={initialPack.slug}
                accentColor={modeMeta.accent}
                size="sm"
              />
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#161412]"
                  style={{ backgroundColor: modeMeta.accent }}
                >
                  {isPackFirst && initialPack !== null
                    ? `${initialPack.itemCount} ${initialPack.modeType === "slot_blueprint" ? "SLOTS" : "CARDS"}`
                    : modeMeta.badge}
                </span>
                {isPackFirst && initialPack !== null && (
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                    Pick a mode
                  </span>
                )}
              </div>
              <h2
                id="quick-launch-title"
                className="mt-1 truncate font-display text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink-primary)]"
              >
                {isPackFirst && initialPack !== null
                  ? initialPack.title
                  : modeDef.label}
              </h2>
              <p className="mt-0.5 font-sans text-sm text-[var(--ink-secondary)]">
                {modeMeta.rulesLine}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close launcher"
            className="btn-tactile-sm flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-2)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </header>

        {/* Scrollable body */}
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          {/* Pack-first: pick compatible mode */}
          {isPackFirst && initialPack !== null && (
            <div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                Compatible Modes
              </span>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {compatibleModesForInitialPack.map((modeKey) => {
                  const def = MODE_REGISTRY.find((m) => m.key === modeKey);
                  if (def === undefined) return null;
                  const meta = MODE_VISUAL_META[modeKey];
                  const active = selectedMode === modeKey;
                  return (
                    <button
                      key={modeKey}
                      type="button"
                      onClick={() => setSelectedMode(modeKey)}
                      className={`btn-tactile-sm relative flex min-h-14 flex-col items-start justify-center rounded-xl px-3 py-2 text-left ${
                        active
                          ? "bg-[var(--bg-surface-2)] text-[var(--ink-primary)]"
                          : "bg-[#161412] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                      style={
                        active
                          ? { borderColor: meta.accent, boxShadow: `0 3px 0 #090807, inset 0 0 0 1px ${meta.accent}` }
                          : undefined
                      }
                    >
                      <span className="font-display text-sm font-extrabold leading-tight">
                        {def.shortLabel}
                      </span>
                      <span className="mt-0.5 font-mono text-[9px] uppercase tracking-wider text-[var(--ink-muted)]">
                        {meta.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Mode-first: visual collectible pack grid with live hybrid search */}
          {!isPackFirst && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Choose a Pack
                </span>
                <span className="font-tabular font-mono text-[10px] text-[var(--ink-muted)]">
                  {visibleCompatiblePacks.length} of {compatiblePacks.length} compatible
                </span>
              </div>

              {isScenarioMode && (
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#141210] p-1">
                  <button
                    type="button"
                    onClick={() => setPackSourceTab("scenario")}
                    className={`rounded-lg px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                      packSourceTab === "scenario"
                        ? "text-[#161412]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                    style={
                      packSourceTab === "scenario"
                        ? { backgroundColor: modeMeta.accent }
                        : undefined
                    }
                  >
                    Scenario Packs ({scenarioManifests.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPackSourceTab("classic")}
                    className={`rounded-lg px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                      packSourceTab === "classic"
                        ? "bg-[#F5F0E6] text-[#161412]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    Classic Packs ({classicEntityPacks.length})
                  </button>
                </div>
              )}

              <InlinePackSearchInput
                value={packQuery}
                onChange={setPackQuery}
                onFocus={() => warmSemantic(false)}
                placeholder='Search packs, cards, or vibes... (e.g. "Virat", "spicy")'
              />

              {visibleCompatiblePacks.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] p-4 text-center font-sans text-sm text-[var(--ink-secondary)]">
                  {packQuery.trim().length > 0
                    ? `No compatible packs match "${packQuery.trim()}".`
                    : "No packs loaded yet for this mode."}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {visibleCompatiblePacks.map(({ pack, manifest, matchReason, matchedCards }) => {
                    const active = pack.slug === selectedPackSlug;
                    return (
                      <button
                        key={pack.slug}
                        type="button"
                        onClick={() => setSelectedPackSlug(pack.slug)}
                        aria-pressed={active}
                        className={`relative flex flex-col gap-2.5 rounded-2xl border p-3 text-left transition-all ${
                          active
                            ? "border-[var(--ink-primary)] bg-[var(--bg-surface-2)] shadow-[0_4px_0_#090807]"
                            : "border-[var(--border-subtle)] bg-[#161412] hover:border-[var(--border-strong)]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <EntityBadge
                            name={pack.title}
                            packId={pack.slug}
                            image={manifest?.coverImage}
                            imageFit={manifest?.imageFit}
                            accentColor={active ? modeMeta.accent : manifest?.accentColor}
                            size="sm"
                          />
                          {active ? (
                            <span
                              className="flex h-6 w-6 items-center justify-center rounded-full text-[#161412]"
                              style={{ backgroundColor: modeMeta.accent }}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="20 6 9 17 4 12" />
                              </svg>
                            </span>
                          ) : (
                            <span className="font-tabular rounded-md bg-[var(--bg-surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--ink-secondary)]">
                              {pack.itemCount}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="line-clamp-2 font-display text-sm font-extrabold leading-tight text-[var(--ink-primary)]">
                            {pack.title}
                          </div>
                          <div className="font-tabular mt-1 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                            {pack.itemCount} {pack.modeType === "slot_blueprint" ? "slots" : "cards"}
                          </div>
                          {packQuery.trim().length > 0 && (
                            <div className="mt-1.5">
                              <MatchReasonPill reason={matchReason} matchedCards={matchedCards} />
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Mode-specific quick options */}
          <div className="flex flex-col gap-3">
            {selectedMode === "auction" && (
              <div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Bidding Format
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(["open", "sealed"] as const).map((fmt) => {
                    const active = bidding === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setBidding(fmt)}
                        className={`btn-tactile-sm min-h-11 rounded-xl font-mono text-xs font-bold uppercase tracking-wider ${
                          active
                            ? "bg-[var(--accent-gold)] text-[#161412]"
                            : "bg-[#161412] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {fmt === "open" ? "Open Raising" : "Sealed Secret"}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(selectedMode === "tier_list_classic" ||
              selectedMode === "tier_list_capped") && (
              <div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Deck Size
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {([12, 15] as const).map((size) => {
                    const active = tierDeckSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setTierDeckSize(size)}
                        className={`btn-tactile-sm font-tabular min-h-11 rounded-xl font-mono text-xs font-bold uppercase tracking-wider ${
                          active
                            ? "text-[#161412]"
                            : "bg-[#161412] text-[var(--ink-secondary)]"
                        }`}
                        style={active ? { backgroundColor: modeMeta.accent } : undefined}
                      >
                        {size} Cards
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedMode === "budget" && (
              <div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Starting Wallet
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {([12, 15, 18] as const).map((amt) => {
                    const active = budgetLimit === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setBudgetLimit(amt)}
                        className={`btn-tactile-sm font-tabular min-h-11 rounded-xl font-mono text-xs font-bold ${
                          active
                            ? "bg-[var(--accent-budget)] text-[var(--ink-primary)]"
                            : "bg-[#161412] text-[var(--ink-secondary)]"
                        }`}
                      >
                        ${amt}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {roomsEnabled && (
              <div>
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Play Format
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setLaunchTarget("solo")}
                    className={`btn-tactile-sm min-h-11 rounded-xl font-mono text-xs font-bold uppercase tracking-wider ${
                      launchTarget === "solo"
                        ? "bg-[var(--bg-card-paper)] text-[#161412]"
                        : "bg-[#161412] text-[var(--ink-secondary)]"
                    }`}
                  >
                    Solo Run
                  </button>
                  <button
                    type="button"
                    onClick={() => setLaunchTarget("room")}
                    className={`btn-tactile-sm min-h-11 rounded-xl font-mono text-xs font-bold uppercase tracking-wider ${
                      launchTarget === "room"
                        ? "bg-[var(--accent-case)] text-[#161412]"
                        : "bg-[#161412] text-[var(--ink-secondary)]"
                    }`}
                  >
                    Private Room
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky footer CTA */}
        <footer className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5">
          <button
            type="button"
            disabled={launchTarget === "room" ? creatingRoom : activePack === null}
            onClick={handleDeal}
            className="btn-tactile flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent-brand)] px-6 font-display text-base font-extrabold uppercase tracking-wide text-[#161412] disabled:opacity-45"
          >
            <span>
              {launchTarget === "room"
                ? creatingRoom
                  ? "Opening Room..."
                  : "Create Private Room"
                : "Deal Cards"}
            </span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
              <line x1="5" y1="12" x2="19" y2="12" />
              <polyline points="12 5 19 12 12 19" />
            </svg>
          </button>
        </footer>
      </div>
    </div>
  );
}
