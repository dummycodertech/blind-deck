import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { BlackDeckHero } from "./BlackDeckHero.tsx";
import { GameSelectDemos } from "./games/GameSelectDemos.tsx";
import { getAllSearchableManifests } from "../data/packs/loader.ts";
import { loadSavedCustomPacks } from "../lib/customPackStorage.ts";
import type { GameModeKey } from "../lib/modes.ts";
import type { ServerWarmupStatus } from "../lib/serverWarmup.ts";
import type { Pack, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import type { PackCategory, PackManifest } from "../types/pack.ts";
import { QuickLaunchModal } from "./QuickLaunchModal.tsx";
import {
  HubPackSearchBar,
  MatchReasonPill,
  PackSearchCommandModal,
  useHybridPackSearch,
} from "./search/GlobalPackSearch.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES
interface HomeViewProps {
  packs: readonly PackIndexEntry[];
  loading: boolean;
  error: string | null;
  roomsEnabled: boolean;
  creatingRoom: boolean;
  roomError: string | null;
  serverWakeStatus: ServerWarmupStatus;
  onRetry: () => void;
  onSelectPack: (slug: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onOpenDaily: () => void;
  onOpenPassAndPlay: () => void;
  onOpenAuction: () => void;
  onOpenMode: (routePath: string) => void;
  onOpenCreate: () => void;
  onLaunchSoloUrl?: (url: string) => void;
  onPlayCustomPack?: (pack: Pack) => void;
}

interface LaunchState {
  mode: GameModeKey | null;
  packSlug: string | null;
}

function formatShortToday(): string {
  return new Date().toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function getSearchShortcutLabel(): string {
  if (typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform)) {
    return "⌘K";
  }
  return "Ctrl K";
}

// >>> BRAND MARK
function BlindDeckLogo() {
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        width="24"
        height="24"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="3"
          y="5"
          width="17"
          height="22"
          rx="4"
          transform="rotate(-11 3 5)"
          fill="#24211E"
          stroke="#F5C438"
          strokeWidth="2"
        />
        <rect
          x="12"
          y="4"
          width="17"
          height="22"
          rx="4"
          transform="rotate(9 12 4)"
          fill="#F4EFE6"
          stroke="#161412"
          strokeWidth="2"
        />
        <rect
          x="15.5"
          y="9.5"
          width="9"
          height="3"
          rx="1.5"
          transform="rotate(9 15.5 9.5)"
          fill="#FF5A1F"
        />
        <circle cx="19" cy="18.5" r="2.1" fill="#161412" />
      </svg>
      <span className="font-display text-[17px] font-extrabold leading-none tracking-[-0.02em] text-[var(--ink-primary)]">
        BLIND DECK
      </span>
    </span>
  );
}

// >>> QUIET NAVBAR SOUND BUTTON
function HeaderSoundButton() {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const label = soundEnabled ? "Mute sound effects" : "Unmute sound effects";

  return (
    <button
      type="button"
      onClick={toggleSound}
      aria-pressed={soundEnabled}
      aria-label={label}
      title={label}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#A8A095] transition-colors hover:bg-white/5 hover:text-[#F5F0E6]"
    >
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        {soundEnabled ? (
          <>
            <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            <path d="M19 5a10 10 0 0 1 0 14" />
          </>
        ) : (
          <>
            <line x1="23" y1="9" x2="17" y2="15" />
            <line x1="17" y1="9" x2="23" y2="15" />
          </>
        )}
      </svg>
    </button>
  );
}

// >>> COMPONENT
export function HomeView({
  packs,
  loading,
  error,
  roomsEnabled,
  creatingRoom,
  roomError,
  serverWakeStatus,
  onRetry,
  onSelectPack,
  onCreateRoom,
  onJoinRoom,
  onOpenDaily,
  onOpenPassAndPlay,
  onOpenAuction,
  onOpenMode,
  onOpenCreate,
  onLaunchSoloUrl,
  onPlayCustomPack,
}: HomeViewProps) {
  const [joinCode, setJoinCode] = useState("");
  const [packFilter, setPackFilter] = useState<PackCategory | "all">("all");
  const [packSearchQuery, setPackSearchQuery] = useState("");
  const [commandOpen, setCommandOpen] = useState(false);
  const [launchState, setLaunchState] = useState<LaunchState | null>(null);
  const [introFinished, setIntroFinished] = useState(false);
  const handleIntroComplete = useCallback(() => {
    setIntroFinished(true);
  }, []);

  const savedCustomPacks = useMemo(() => loadSavedCustomPacks(), []);
  const searchableManifests = useMemo(() => getAllSearchableManifests(), []);
  const manifestById = useMemo(() => {
    const map = new Map<string, PackManifest>();
    for (const m of searchableManifests) {
      map.set(m.id, m);
    }
    return map;
  }, [searchableManifests]);
  const customPackBySlug = useMemo(() => {
    const map = new Map<string, Pack>();
    for (const p of savedCustomPacks) {
      map.set(p.slug, p);
    }
    return map;
  }, [savedCustomPacks]);

  const {
    results: searchResults,
    semanticStatus,
    warmSemantic,
  } = useHybridPackSearch(searchableManifests, packSearchQuery);

  const visibleSearchResults = useMemo(() => {
    const byCategory =
      packFilter === "all"
        ? searchResults
        : searchResults.filter((hit) => hit.manifest.category === packFilter);
    // Built-in entity_pool packs render in the main Featured Packs shelf; scenario
    // packs surface cleanly when actively searching.
    if (packs.length === 0) {
      return byCategory;
    }
    const indexSlugs = new Set(packs.map((p) => p.slug));
    const isActivelySearching = packSearchQuery.trim().length > 0;
    return byCategory.filter(
      (hit) =>
        hit.manifest.category === "custom" ||
        indexSlugs.has(hit.packId) ||
        (isActivelySearching &&
          (hit.manifest.packKind === "budget_scenario" ||
            hit.manifest.packKind === "case_scenario")),
    );
  }, [searchResults, packFilter, packs, packSearchQuery]);

  // Global Cmd+K / Ctrl+K / / shortcut for the command palette search.
  useEffect(() => {
    function handleGlobalKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
        return;
      }
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const target = event.target as HTMLElement | null;
        if (
          target !== null &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
        ) {
          return;
        }
        if (launchState !== null) return;
        event.preventDefault();
        setCommandOpen(true);
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [launchState]);

  function handleSelectSearchManifest(manifest: PackManifest) {
    setCommandOpen(false);
    if (manifest.category === "custom") {
      const customPack = customPackBySlug.get(manifest.id);
      if (customPack !== undefined && onPlayCustomPack !== undefined) {
        onPlayCustomPack(customPack);
      } else {
        onOpenCreate();
      }
      return;
    }
    if (manifest.packKind === "budget_scenario") {
      setLaunchState({ mode: "budget", packSlug: manifest.id });
      return;
    }
    if (manifest.packKind === "case_scenario") {
      setLaunchState({ mode: "briefcase", packSlug: manifest.id });
      return;
    }
    setLaunchState({ mode: null, packSlug: manifest.id });
  }

  function handleJoinSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length >= 4 && cleaned.length <= 6) {
      onJoinRoom(cleaned);
    }
  }

  function handleLaunchSoloUrl(url: string) {
    setLaunchState(null);
    if (onLaunchSoloUrl !== undefined) {
      onLaunchSoloUrl(url);
      return;
    }
    // Fallback to existing handlers if host did not supply generic URL launcher.
    if (url.startsWith("/play/auction")) {
      onOpenAuction();
      return;
    }
    if (url.startsWith("/play/keep-cut")) {
      const slug = new URLSearchParams(url.split("?")[1] ?? "").get("pack");
      if (slug !== null) {
        onSelectPack(slug);
        return;
      }
    }
    onOpenMode(url);
  }

  const shortToday = useMemo(() => formatShortToday(), []);
  const shortcutLabel = useMemo(() => getSearchShortcutLabel(), []);
  const totalBuiltInPacks = packs.length > 0 ? packs.length : searchableManifests.length;

  return (
    <div className="min-h-dvh w-full bg-[#040606]">
      {/* >>> FULL-BLEED VIDEO HERO */}
      <BlackDeckHero onIntroComplete={handleIntroComplete} />

      {/* >>> QUIET EDITORIAL NAVBAR */}
      <header
        aria-hidden={!introFinished}
        className={`fixed top-0 left-0 right-0 z-30 h-[60px] w-full border-b border-[rgba(244,239,230,0.07)] bg-[var(--bg-canvas)]/92 backdrop-blur-md transition-opacity duration-[600ms] ease-out ${
          introFinished ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div className="mx-auto flex h-full w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <BlindDeckLogo />
          <nav aria-label="Primary" className="flex items-center gap-4 sm:gap-5">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label={`Search packs (${shortcutLabel})`}
              className="inline-flex items-center gap-1.5 text-sm text-[#A8A095] transition-colors hover:text-[#F5F0E6]"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <span className="hidden sm:inline">Search</span>
              <span className="hidden font-mono text-[11px] opacity-50 md:inline">
                {shortcutLabel}
              </span>
            </button>

            <a
              href="/create"
              onClick={(event) => {
                event.preventDefault();
                onOpenCreate();
              }}
              className="text-sm font-medium text-[#A8A095] transition-colors hover:text-[#F5F0E6]"
            >
              Create Pack
            </a>

            <HeaderSoundButton />
          </nav>
        </div>
      </header>

      <div className="relative mx-auto flex w-full max-w-5xl flex-col px-4 pb-12 sm:px-6">
        {/* >>> STUDIO TABLE SPOTLIGHT */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-6 -top-4 h-[340px]"
          style={{
            background:
              "radial-gradient(ellipse 65% 55% at 25% 15%, rgba(255, 90, 31, 0.11), transparent 70%), radial-gradient(ellipse 50% 45% at 85% 25%, rgba(245, 196, 56, 0.05), transparent 70%)",
          }}
        />

        {/* >>> EDITORIAL HERO + QUIET PLAY STRIP */}
        <section
          aria-label="Quick start"
          className={`relative grid grid-cols-1 items-end gap-8 border-b border-white/[0.07] pb-8 pt-10 sm:pb-10 sm:pt-12 ${
            roomsEnabled ? "lg:grid-cols-[1.25fr_0.95fr]" : ""
          }`}
        >
          {/* Left Column — Typographic Hero & Instant Play Actions */}
          <div className="min-w-0">
            <h1 className="font-display text-[32px] font-extrabold leading-[1.05] tracking-[-0.035em] text-[var(--ink-primary)] sm:text-[42px]">
              Draft blind. Live with it.
            </h1>
            <p className="mt-2.5 max-w-md font-sans text-[15px] leading-relaxed text-[#A8A095]">
              Nine blind-pick party games across {totalBuiltInPacks} packs. Lock every card before seeing what comes next.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenDaily}
                className="inline-flex items-center gap-2 rounded-xl bg-[#F5F0E6] px-4 py-2.5 text-sm font-semibold text-[#141210] shadow-[0_3px_0_#A69D8F] transition-all hover:bg-white active:translate-y-[2px] active:shadow-[0_1px_0_#A69D8F]"
              >
                <span>Play Daily Deck</span>
                <span aria-hidden="true" className="h-3.5 w-px bg-[#141210]/20" />
                <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[#57524A]">
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="#D97706"
                    aria-hidden="true"
                  >
                    <path d="M12 2l2.6 6.2L21 9l-4.8 4.4L17.5 20 12 16.6 6.5 20l1.3-6.6L3 9l6.4-.8L12 2z" />
                  </svg>
                  {shortToday}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenPassAndPlay}
                className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-[#221F1C] px-4 py-2.5 text-sm font-medium text-[#E6DFD3] shadow-[0_3px_0_#0A0908] transition-all hover:border-white/25 hover:bg-[#282420] active:translate-y-[2px] active:shadow-[0_1px_0_#0A0908]"
              >
                <span>Pass &amp; Play</span>
                <span className="text-xs text-[#78716C]">(2–4)</span>
              </button>
            </div>
          </div>

          {/* Right Column — Understated Play With Friends Dock */}
          {roomsEnabled && (
            <div
              className="rounded-2xl border border-white/[0.08] bg-[#191715] p-4"
              style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.06)" }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#F5F0E6]">
                  Play with friends
                </span>
                {serverWakeStatus === "ready" ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#6E685F]">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Up to 8 players
                  </span>
                ) : serverWakeStatus === "error" ? (
                  <span
                    title="Room server unreachable right now. Solo and local play are ready."
                    className="inline-flex items-center gap-1.5 text-xs text-[#78716C]"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-stone-500" />
                    Solo &amp; local ready
                  </span>
                ) : serverWakeStatus === "waking" ? (
                  <span
                    title="Waking free room server"
                    className="inline-flex items-center gap-1.5 text-xs text-[#6E685F]"
                  >
                    <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-amber-400/80" />
                    Up to 8 players
                  </span>
                ) : (
                  <span className="text-xs text-[#6E685F]">
                    Up to 8 players
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <form onSubmit={handleJoinSubmit} className="flex min-w-0 flex-1 items-center gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    aria-label="Room code"
                    placeholder="Room code"
                    value={joinCode}
                    onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                    className="min-w-0 flex-1 rounded-xl border border-white/[0.09] bg-[#121110] px-3 py-2 font-mono text-sm uppercase tracking-widest text-[#F5F0E6] outline-none transition-colors placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-[#5E5850] focus:border-white/25"
                  />
                  <button
                    type="submit"
                    disabled={joinCode.trim().length < 4}
                    className="shrink-0 whitespace-nowrap rounded-xl bg-white/[0.06] px-3.5 py-2 text-sm font-medium text-[#E6DFD3] transition-colors hover:bg-white/[0.11] disabled:opacity-40"
                  >
                    Join
                  </button>
                </form>

                <button
                  type="button"
                  disabled={creatingRoom}
                  onClick={onCreateRoom}
                  className="shrink-0 whitespace-nowrap rounded-xl bg-[#FF5A1F] px-4 py-2 text-sm font-semibold text-[#121110] shadow-[0_3px_0_#9E2F0A] transition-all hover:bg-[#FF6A33] active:translate-y-[2px] active:shadow-[0_1px_0_#9E2F0A] disabled:opacity-45"
                >
                  {creatingRoom ? "Creating..." : "Create"}
                </button>
              </div>

              {roomError !== null && (
                <p role="alert" className="mt-2.5 text-xs text-[#A8A095]">
                  {roomError}
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* >>> CHOOSE A GAME: INTERACTIVE THREE-GROUP DEMOS */}
      <GameSelectDemos
        onPlayMode={(mode) => setLaunchState({ mode, packSlug: null })}
      />

      <div className="relative mx-auto flex w-full max-w-5xl flex-col px-4 pb-12 pt-10 sm:px-6">
        {/* >>> BOTTOM SHELF: PACK GALLERY + HYBRID SEARCH */}
        <section aria-label="Featured packs" className="flex flex-col gap-3.5 pt-2">
          <div className="flex items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-extrabold leading-none tracking-[-0.03em] text-[var(--ink-primary)] sm:text-2xl">
                Featured Packs
              </h2>
              <p className="mt-1 font-sans text-xs text-[var(--ink-secondary)]">
                Pick a deck first, or search by card name, vibe, or category.
              </p>
            </div>
            <span className="hidden font-mono text-xs text-[#6E685F] sm:inline">
              {visibleSearchResults.length} packs
            </span>
          </div>

          <HubPackSearchBar
            query={packSearchQuery}
            onQueryChange={setPackSearchQuery}
            activeCategory={packFilter}
            onCategoryChange={setPackFilter}
            semanticStatus={semanticStatus}
            onWarmSemantic={warmSemantic}
            onOpenCommandPalette={() => setCommandOpen(true)}
            totalPackCount={searchableManifests.length}
          />

          {loading && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center font-mono text-xs uppercase tracking-wider text-[var(--ink-secondary)]">
              Loading packs...
            </div>
          )}

          {error !== null && !loading && (
            <div className="rounded-2xl border border-[var(--accent-cut)]/50 bg-[var(--bg-surface)] p-5">
              <p className="font-display text-base font-bold text-[var(--ink-primary)]">
                Could not load packs
              </p>
              <p className="mt-1 font-sans text-sm text-[var(--ink-secondary)]">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="btn-tactile mt-4 h-11 rounded-xl bg-[var(--accent-brand)] px-5 font-display text-sm font-extrabold uppercase text-[#161412]"
              >
                Retry
              </button>
            </div>
          )}

          {!loading && error === null && (
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible sm:pb-0 lg:grid-cols-4">
              {visibleSearchResults.map((hit) => {
                const m = hit.manifest;
                const isCustom = m.category === "custom";
                const showReason = packSearchQuery.trim().length > 0;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectSearchManifest(m)}
                    className="btn-tactile group flex w-[212px] shrink-0 flex-col gap-3 rounded-2xl bg-[var(--bg-surface)] p-3.5 text-left hover:bg-[var(--bg-surface-2)] sm:w-auto"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <EntityBadge
                        name={m.name}
                        packId={m.id}
                        image={m.coverImage}
                        imageFit={m.imageFit}
                        accentColor={m.accentColor}
                        size="md"
                      />
                      {isCustom ? (
                        <span className="rounded-md bg-[var(--accent-gold)]/20 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-[var(--accent-gold)]">
                          Custom
                        </span>
                      ) : (
                        <span className="font-tabular rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-2)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--ink-secondary)]">
                          {m.cardCount} {m.modeType === "slot_blueprint" ? "SLOTS" : "CARDS"}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-extrabold leading-tight tracking-[-0.02em] text-[var(--ink-primary)] group-hover:text-[var(--accent-gold)]">
                        {m.name}
                      </h3>
                      <p className="mt-1 line-clamp-2 font-sans text-xs leading-snug text-[var(--ink-secondary)]">
                        {m.shortHook}
                      </p>
                      {showReason && (
                        <div className="mt-2">
                          <MatchReasonPill
                            reason={hit.matchReason}
                            matchedCards={hit.matchedCards}
                          />
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}

              {packSearchQuery.trim().length > 0 && visibleSearchResults.length === 0 && (
                <div className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center sm:col-span-2 lg:col-span-4">
                  <p className="font-display text-base font-extrabold text-[var(--ink-primary)]">
                    No packs match &quot;{packSearchQuery.trim()}&quot;
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setPackSearchQuery("");
                      setPackFilter("all");
                    }}
                    className="btn-tactile-sm mt-3 h-9 rounded-lg bg-[var(--bg-surface-2)] px-3 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--accent-gold)]"
                  >
                    Reset Filters
                  </button>
                </div>
              )}

              {packFilter === "custom" && (
                <button
                  type="button"
                  onClick={onOpenCreate}
                  className="btn-tactile flex min-h-[142px] w-[212px] shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 text-center hover:border-[var(--accent-gold)] sm:w-auto"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                  </span>
                  <span className="font-display text-sm font-extrabold text-[var(--ink-primary)]">
                    Build a Custom Pack
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                    Open /create
                  </span>
                </button>
              )}
            </div>
          )}
        </section>

        <footer className="mt-10 border-t border-[var(--border-subtle)] pt-4 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          Blind Deck — Draft blind. Live with it.
        </footer>
      </div>

      {/* >>> GLOBAL COMMAND PALETTE MODAL */}
      {commandOpen && (
        <PackSearchCommandModal
          manifests={searchableManifests}
          onClose={() => setCommandOpen(false)}
          onSelectPack={handleSelectSearchManifest}
        />
      )}

      {/* >>> UNIFIED QUICK-LAUNCH MODAL */}
      {launchState !== null && (
        <QuickLaunchModal
          packs={packs}
          manifests={manifestById}
          initialMode={launchState.mode}
          initialPackSlug={launchState.packSlug}
          roomsEnabled={roomsEnabled}
          creatingRoom={creatingRoom}
          onClose={() => setLaunchState(null)}
          onLaunchSoloUrl={handleLaunchSoloUrl}
          onCreateRoom={() => {
            setLaunchState(null);
            onCreateRoom();
          }}
        />
      )}
    </div>
  );
}
