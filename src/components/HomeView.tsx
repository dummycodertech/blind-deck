import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getAllSearchableManifests } from "../data/packs/loader.ts";
import { loadSavedCustomPacks } from "../lib/customPackStorage.ts";
import { getModeDef, type GameModeKey } from "../lib/modes.ts";
import type { ServerWarmupStatus } from "../lib/serverWarmup.ts";
import type { Pack, PackIndexEntry } from "../schemas/pack.ts";
import { MODE_VISUAL_META, MODE_VISUAL_ORDER } from "../styles/palette.ts";
import type { PackCategory, PackManifest } from "../types/pack.ts";
import { QuickLaunchModal } from "./QuickLaunchModal.tsx";
import {
  HubPackSearchBar,
  MatchReasonPill,
  PackSearchCommandModal,
  useHybridPackSearch,
} from "./search/GlobalPackSearch.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";
import { ModeBoardPreview } from "./ui/ModeBoardPreview.tsx";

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

// >>> BRAND MARK
function BlindDeckLogo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width="30"
        height="30"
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
          strokeWidth="1.8"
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
          strokeWidth="1.8"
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
        <circle cx="19" cy="18.5" r="2.2" fill="#161412" />
      </svg>
      <span className="font-display text-xl font-extrabold leading-none tracking-[-0.03em] text-[var(--ink-primary)] sm:text-2xl">
        BLIND DECK
      </span>
      <span className="hidden rounded-md border border-[var(--accent-brand)]/40 bg-[var(--accent-brand)]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--accent-brand)] sm:inline-block">
        NO UNDO
      </span>
    </span>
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
    // Built-in packs render if present in fetched index (or all manifests before fetch resolves).
    if (packs.length === 0) {
      return byCategory;
    }
    const indexSlugs = new Set(packs.map((p) => p.slug));
    return byCategory.filter(
      (hit) => hit.manifest.category === "custom" || indexSlugs.has(hit.packId),
    );
  }, [searchResults, packFilter, packs]);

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

  const serverStatusDot =
    serverWakeStatus === "ready"
      ? { color: "#22C55E", label: "Live", pulse: true }
      : serverWakeStatus === "waking"
        ? { color: "#F5C438", label: "Waking", pulse: true }
        : serverWakeStatus === "error"
          ? { color: "#6E685F", label: "Offline", pulse: false }
          : null;

  return (
    <div className="min-h-dvh w-full">
      {/* >>> STICKY BRAND HEADER */}
      <header className="sticky top-0 z-30 h-[60px] w-full border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/92 backdrop-blur-md">
        <div className="mx-auto flex h-full w-full max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
          <BlindDeckLogo />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              aria-label="Search packs (Cmd+K)"
              className="btn-tactile-sm flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-surface)] px-2.5 font-mono text-[11px] font-bold uppercase text-[var(--ink-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--ink-primary)]"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <span className="hidden md:inline">Search</span>
            </button>
            <SoundToggle />
            <button
              type="button"
              onClick={onOpenCreate}
              className="btn-tactile-sm flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-primary)] hover:border-[var(--accent-gold)]"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span className="hidden sm:inline">Create Pack</span>
              <span className="sm:hidden">Create</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-5xl flex-col gap-7 px-4 pb-12 pt-5 sm:px-6">
        {/* >>> COMPACT ACTION STRIP */}
        <section
          aria-label="Quick start actions"
          className={`grid grid-cols-1 gap-3 ${
            roomsEnabled ? "sm:grid-cols-2 lg:grid-cols-12" : "sm:grid-cols-2"
          }`}
        >
          {/* Daily Deck */}
          <button
            type="button"
            onClick={onOpenDaily}
            className={`btn-tactile group flex min-h-[88px] items-center justify-between gap-3 rounded-2xl bg-[var(--bg-surface)] p-4 text-left ${
              roomsEnabled ? "lg:col-span-3" : ""
            }`}
            style={{
              backgroundImage:
                "linear-gradient(135deg, rgba(245, 196, 56, 0.14) 0%, rgba(27, 25, 23, 0.96) 62%)",
            }}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </span>
              <div className="min-w-0">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent-gold)]">
                  Daily Deck
                </div>
                <div className="truncate font-display text-lg font-extrabold leading-tight tracking-[-0.02em] text-[var(--ink-primary)]">
                  Global Seed
                </div>
                <div className="truncate font-sans text-xs text-[var(--ink-secondary)]">
                  One deck per day
                </div>
              </div>
            </div>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0 text-[var(--accent-gold)] transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>

          {/* Private Room (env-gated) */}
          {roomsEnabled && (
            <div className="order-last flex min-h-[88px] flex-col justify-between gap-2.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 shadow-[0_4px_0_#090807] sm:col-span-2 lg:order-none lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--ink-primary)]">
                  Private Room
                  <span className="text-[var(--ink-muted)]">Up to 8</span>
                </span>
                {serverStatusDot !== null && (
                  <span
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${serverStatusDot.pulse ? "pulse-dot" : ""}`}
                      style={{ backgroundColor: serverStatusDot.color }}
                    />
                    {serverStatusDot.label}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={creatingRoom}
                  onClick={onCreateRoom}
                  className="btn-tactile-sm flex h-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-brand)] px-4 font-display text-sm font-extrabold uppercase tracking-wide text-[#161412] disabled:opacity-50"
                >
                  {creatingRoom ? "Creating..." : "Create Room"}
                </button>
                <form onSubmit={handleJoinSubmit} className="flex min-w-0 flex-1 gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    aria-label="Room code"
                    placeholder="CODE"
                    value={joinCode}
                    onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                    className="font-tabular h-11 min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono text-sm font-bold uppercase tracking-[0.2em] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
                  />
                  <button
                    type="submit"
                    disabled={joinCode.trim().length < 4}
                    className="btn-tactile-sm h-11 shrink-0 rounded-xl bg-[var(--bg-surface-2)] px-4 font-display text-sm font-extrabold uppercase tracking-wide text-[var(--accent-case)] disabled:opacity-40"
                  >
                    Join
                  </button>
                </form>
              </div>

              {roomError !== null && (
                <p role="alert" className="font-mono text-[11px] text-[var(--accent-cut)]">
                  {roomError}
                </p>
              )}
              {serverWakeStatus === "waking" && (
                <p aria-live="polite" className="font-mono text-[10px] text-[var(--accent-gold)]">
                  Waking server... free hosting can take up to 50 s on first load.
                </p>
              )}
              {serverWakeStatus === "error" && (
                <p aria-live="polite" className="font-mono text-[10px] text-[var(--ink-muted)]">
                  Room server unreachable right now. Solo play still works.
                </p>
              )}
            </div>
          )}

          {/* Pass & Play */}
          <button
            type="button"
            onClick={onOpenPassAndPlay}
            className={`btn-tactile group flex min-h-[88px] items-center justify-between gap-3 rounded-2xl bg-[var(--bg-surface)] p-4 text-left ${
              roomsEnabled ? "lg:col-span-3" : ""
            }`}
            style={{
              backgroundImage:
                "linear-gradient(135deg, rgba(34, 197, 94, 0.12) 0%, rgba(27, 25, 23, 0.96) 62%)",
            }}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-keep)]/50 bg-[var(--accent-keep)]/15 text-[var(--accent-keep)]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="7" y="2" width="10" height="20" rx="2" />
                  <line x1="12" y1="18" x2="12.01" y2="18" />
                </svg>
              </span>
              <div className="min-w-0">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--accent-keep)]">
                  Pass &amp; Play
                </div>
                <div className="truncate font-display text-lg font-extrabold leading-tight tracking-[-0.02em] text-[var(--ink-primary)]">
                  1 Phone (2-4)
                </div>
                <div className="truncate font-sans text-xs text-[var(--ink-secondary)]">
                  Couch play handoff
                </div>
              </div>
            </div>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0 text-[var(--accent-keep)] transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </section>

        {/* >>> MAIN STAGE: VISUAL MODE GALLERY */}
        <section aria-label="Choose your game" className="flex flex-col gap-3.5">
          <div className="flex items-end justify-between gap-2">
            <div>
              <h1 className="font-display text-2xl font-extrabold leading-none tracking-[-0.03em] text-[var(--ink-primary)] sm:text-3xl">
                Choose Your Game
              </h1>
              <p className="mt-1 font-sans text-sm text-[var(--ink-secondary)]">
                Every card lands blind. Commit first, argue later.
              </p>
            </div>
            <span className="font-tabular hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)] sm:inline-block">
              {MODE_VISUAL_ORDER.length} Modes
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {MODE_VISUAL_ORDER.map((modeKey) => {
              const def = getModeDef(modeKey);
              const meta = MODE_VISUAL_META[modeKey];
              return (
                <button
                  key={modeKey}
                  type="button"
                  onClick={() => setLaunchState({ mode: modeKey, packSlug: null })}
                  className="btn-tactile group flex flex-col gap-3 rounded-2xl bg-[var(--bg-surface)] p-3.5 text-left hover:bg-[var(--bg-surface-2)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-md px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-[#161412]"
                      style={{ backgroundColor: meta.accent }}
                    >
                      {meta.badge}
                    </span>
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--bg-surface-2)] text-[var(--ink-muted)] transition-colors group-hover:text-[var(--ink-primary)]">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <polyline points="12 5 19 12 12 19" />
                      </svg>
                    </span>
                  </div>

                  <ModeBoardPreview mode={modeKey} />

                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-extrabold leading-tight tracking-[-0.025em] text-[var(--ink-primary)] group-hover:text-[var(--accent-gold)]">
                      {def.label}
                    </h2>
                    <p className="mt-1 font-sans text-xs font-medium text-[var(--ink-secondary)]">
                      {meta.hook}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* >>> BOTTOM SHELF: PACK GALLERY + HYBRID SEARCH */}
        <section aria-label="Featured packs" className="flex flex-col gap-3.5">
          <div className="flex items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-extrabold leading-none tracking-[-0.03em] text-[var(--ink-primary)] sm:text-2xl">
                Featured Packs
              </h2>
              <p className="mt-1 font-sans text-xs text-[var(--ink-secondary)]">
                Pick a deck first, or search by card name, vibe, or category.
              </p>
            </div>
            <span className="font-tabular hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-secondary)] sm:inline-block">
              {visibleSearchResults.length} shown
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

        <footer className="border-t border-[var(--border-subtle)] pt-4 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          Blind Deck — Commit blind. No undo.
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
