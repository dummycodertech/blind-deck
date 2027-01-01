import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getAllSearchableManifests } from "../data/packs/loader.ts";
import { loadSavedCustomPacks } from "../lib/customPackStorage.ts";
import { getModeDef, type GameModeKey } from "../lib/modes.ts";
import type { ServerWarmupStatus } from "../lib/serverWarmup.ts";
import type { Pack, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { MODE_VISUAL_META } from "../styles/palette.ts";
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

// >>> EDITORIAL HUB CONSTANTS
const FLAGSHIP_MODES: readonly {
  key: GameModeKey;
  meta: string;
}[] = [
  { key: "tier_list_classic", meta: "12–15 cards" },
  { key: "top_10", meta: "1–10 ladder" },
  { key: "keep_cut", meta: "5 keep · 5 cut" },
];

const SECONDARY_MODES: readonly {
  key: GameModeKey;
  meta: string;
  accent: string;
  tint: string;
}[] = [
  {
    key: "tier_list_capped",
    meta: "Fixed S–F slots",
    accent: "#FF6B6B",
    tint: "rgba(255, 107, 107, 0.12)",
  },
  {
    key: "top_5",
    meta: "5 blind flips",
    accent: "#F5C438",
    tint: "rgba(245, 196, 56, 0.12)",
  },
  {
    key: "attack_defend",
    meta: "5 defending · 5 attacking",
    accent: "#EF4444",
    tint: "rgba(239, 68, 68, 0.12)",
  },
  {
    key: "auction",
    meta: "$20 open or sealed",
    accent: "#F59E0B",
    tint: "rgba(245, 158, 11, 0.12)",
  },
  {
    key: "briefcase",
    meta: "6 cases · 1 swap",
    accent: "#38BDF8",
    tint: "rgba(56, 189, 248, 0.12)",
  },
  {
    key: "budget",
    meta: "4 tiers · $15 wallet",
    accent: "#A78BFA",
    tint: "rgba(167, 139, 250, 0.12)",
  },
];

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

// >>> FLAGSHIP MODE POSTERS
function FlagshipPosterArt({ mode }: { mode: GameModeKey }) {
  if (mode === "tier_list_classic") {
    const tiers = [
      { letter: "S", color: "#FF5D5D" },
      { letter: "A", color: "#FF9A3D" },
      { letter: "B", color: "#FFD23D" },
      { letter: "C", color: "#5FD66B" },
    ];
    return (
      <div className="flex h-full w-full flex-col bg-[#141210]">
        {tiers.map((tier, idx) => (
          <div
            key={tier.letter}
            className={`flex flex-1 items-center ${idx > 0 ? "border-t border-white/[0.06]" : ""}`}
          >
            <div
              className="flex h-full w-11 shrink-0 items-center justify-center font-display text-[13px] font-extrabold text-[#141210]"
              style={{ backgroundColor: tier.color }}
            >
              {tier.letter}
            </div>
            <div className="flex flex-1 items-center px-3">
              <div className="h-px w-full bg-white/[0.04]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "top_10") {
    return (
      <div className="relative flex h-full w-full items-stretch bg-[#141210] px-5 pt-3">
        <div className="flex flex-1 flex-col justify-between overflow-hidden">
          <div className="flex items-baseline gap-4 border-b border-white/[0.07] pb-0.5">
            <span className="font-display text-[40px] font-extrabold leading-[0.86] tracking-[-0.04em] text-[#F5C438]">
              1
            </span>
            <span className="h-px flex-1 self-center bg-[#F5C438]/25" />
          </div>
          <div className="flex items-baseline gap-4 border-b border-white/[0.06] pb-0.5">
            <span className="font-display text-[32px] font-extrabold leading-[0.9] tracking-[-0.04em] text-[#CBD5E1]">
              2
            </span>
            <span className="h-px flex-1 self-center bg-white/[0.12]" />
          </div>
          <div className="-mb-2 flex items-baseline gap-4">
            <span className="font-display text-[28px] font-extrabold leading-[0.9] tracking-[-0.04em] text-[#D97706]">
              3
            </span>
            <span className="h-px flex-1 self-center bg-[#D97706]/25" />
          </div>
        </div>
      </div>
    );
  }

  // keep_cut
  return (
    <div className="grid h-full w-full grid-cols-2">
      <div className="flex items-center justify-center border-r border-white/[0.08] bg-[#16221A]">
        <svg
          width="34"
          height="34"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#4ADE80"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="transition-transform duration-150 group-hover:scale-105"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </div>
      <div className="flex items-center justify-center bg-[#231515]">
        <svg
          width="30"
          height="30"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#F87171"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="transition-transform duration-150 group-hover:scale-105"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </div>
    </div>
  );
}

// >>> SECONDARY MODE GEOMETRIC EMBLEMS
function SecondaryModeEmblem({ mode }: { mode: GameModeKey }) {
  if (mode === "tier_list_capped") {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="4" width="6" height="4" rx="1" fill="currentColor" />
        <rect x="11" y="4" width="4" height="4" rx="1" fill="currentColor" fillOpacity="0.4" />
        <rect x="17" y="4" width="4" height="4" rx="1" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.5" />
        <rect x="3" y="10" width="6" height="4" rx="1" fill="currentColor" />
        <rect x="11" y="10" width="4" height="4" rx="1" fill="currentColor" fillOpacity="0.4" />
        <rect x="3" y="16" width="6" height="4" rx="1" fill="currentColor" />
        <rect x="11" y="16" width="4" height="4" rx="1" fill="currentColor" fillOpacity="0.4" />
        <rect x="17" y="16" width="4" height="4" rx="1" fill="currentColor" fillOpacity="0.4" />
      </svg>
    );
  }
  if (mode === "top_5") {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="13" width="5" height="7" rx="1.2" fill="currentColor" fillOpacity="0.45" />
        <rect x="9.5" y="6" width="5" height="14" rx="1.2" fill="currentColor" />
        <rect x="16" y="10" width="5" height="10" rx="1.2" fill="currentColor" fillOpacity="0.7" />
      </svg>
    );
  }
  if (mode === "attack_defend") {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 3L5 6v5.5c0 4.2 3 7.9 7 9.5 4-1.6 7-5.3 7-9.5V6l-7-3z"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <line x1="9" y1="15" x2="15.5" y2="8.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M12.5 8.5h3v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (mode === "auction") {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.9" />
        <circle cx="12" cy="12" r="5.5" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.35" />
        <text
          x="12"
          y="15.6"
          textAnchor="middle"
          fill="currentColor"
          fontSize="10"
          fontWeight="800"
          fontFamily="var(--font-mono-stack)"
        >
          $
        </text>
      </svg>
    );
  }
  if (mode === "briefcase") {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <rect x="3.5" y="7" width="17" height="12.5" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
        <line x1="3.5" y1="12.5" x2="20.5" y2="12.5" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.45" />
        <rect x="10.2" y="11.2" width="3.6" height="2.6" rx="0.8" fill="currentColor" />
      </svg>
    );
  }
  // budget
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="16.5" width="18" height="3.5" rx="1" fill="currentColor" />
      <rect x="3" y="12" width="13.5" height="3.5" rx="1" fill="currentColor" fillOpacity="0.72" />
      <rect x="3" y="7.5" width="9" height="3.5" rx="1" fill="currentColor" fillOpacity="0.5" />
      <rect x="3" y="3.5" width="4.5" height="3" rx="1" fill="currentColor" fillOpacity="0.32" />
    </svg>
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

  const shortToday = useMemo(() => formatShortToday(), []);
  const shortcutLabel = useMemo(() => getSearchShortcutLabel(), []);
  const totalBuiltInPacks = packs.length > 0 ? packs.length : searchableManifests.length;

  return (
    <div className="min-h-dvh w-full">
      {/* >>> QUIET EDITORIAL NAVBAR */}
      <header className="sticky top-0 z-30 h-[60px] w-full border-b border-[rgba(244,239,230,0.07)] bg-[var(--bg-canvas)]/92 backdrop-blur-md">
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

      <div className="mx-auto flex w-full max-w-5xl flex-col px-4 pb-12 sm:px-6">
        {/* >>> EDITORIAL HERO + QUIET PLAY STRIP */}
        <section
          aria-label="Quick start"
          className={`grid grid-cols-1 items-end gap-8 border-b border-white/[0.07] pb-8 pt-10 sm:pb-10 sm:pt-12 ${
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
                className="inline-flex items-center gap-2 rounded-xl bg-[#F5F0E6] px-4 py-2.5 text-sm font-semibold text-[#141210] transition-all hover:bg-white active:translate-y-[1px]"
              >
                <span>Play Daily Deck</span>
                <span aria-hidden="true" className="h-3.5 w-px bg-[#141210]/20" />
                <span className="font-mono text-xs font-medium text-[#57524A]">
                  {shortToday}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenPassAndPlay}
                className="inline-flex items-center gap-2 rounded-xl bg-white/[0.05] px-4 py-2.5 text-sm font-medium text-[#E6DFD3] transition-colors hover:bg-white/[0.09]"
              >
                <span>Pass &amp; Play</span>
                <span className="text-xs text-[#78716C]">(2–4)</span>
              </button>
            </div>
          </div>

          {/* Right Column — Understated Play With Friends Dock */}
          {roomsEnabled && (
            <div className="rounded-2xl border border-white/[0.08] bg-[#191715] p-4">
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
                  className="shrink-0 whitespace-nowrap rounded-xl bg-[#FF5A1F] px-4 py-2 text-sm font-semibold text-[#121110] transition-colors hover:bg-[#FF6A33] disabled:opacity-45"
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

        {/* >>> CHOOSE A GAME: 2-TIER EDITORIAL HIERARCHY */}
        <section aria-label="Choose a game" className="py-8 sm:py-10">
          <div className="mb-5 flex items-baseline justify-between gap-2">
            <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
              Choose a game
            </h2>
            <p className="hidden text-xs text-[#6E685F] sm:block sm:text-sm">
              Commit first, argue later.
            </p>
          </div>

          {/* Tier 1 — 3 Flagship Signature Poster Cards */}
          <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {FLAGSHIP_MODES.map(({ key, meta }) => {
              const def = getModeDef(key);
              const visual = MODE_VISUAL_META[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLaunchState({ mode: key, packSlug: null })}
                  className="group overflow-hidden rounded-2xl border border-white/[0.07] bg-[#191715] text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-white/[0.16] hover:bg-[#1E1C19]"
                >
                  <div className="relative h-[112px] w-full overflow-hidden border-b border-white/[0.06]">
                    <FlagshipPosterArt mode={key} />
                  </div>
                  <div className="p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-[17px] font-bold leading-tight text-[var(--ink-primary)] group-hover:text-white">
                        {def.label}
                      </h3>
                      <span className="shrink-0 font-mono text-[11px] text-[#6E685F]">
                        {meta}
                      </span>
                    </div>
                    <p className="mt-1 font-sans text-[13px] leading-snug text-[#A8A095]">
                      {visual.hook}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Tier 2 — Remaining 6 Modes as Clean Horizontal Game Tiles */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SECONDARY_MODES.map(({ key, meta, accent, tint }) => {
              const def = getModeDef(key);
              const visual = MODE_VISUAL_META[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLaunchState({ mode: key, packSlug: null })}
                  className="group flex items-start gap-3.5 rounded-2xl border border-white/[0.06] bg-[#171513] p-4 text-left transition-all duration-150 hover:border-white/[0.15] hover:bg-[#1D1A17]"
                >
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                    style={{ backgroundColor: tint, color: accent }}
                  >
                    <SecondaryModeEmblem mode={key} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-[15.5px] font-bold leading-tight text-[var(--ink-primary)] group-hover:text-white">
                      {def.label}
                    </h3>
                    <p className="mt-0.5 font-sans text-[12.5px] leading-snug text-[#9C9489]">
                      {visual.hook}
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-[#666058]">
                      {meta}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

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
