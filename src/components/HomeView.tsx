import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { BlackDeckHero } from "./BlackDeckHero.tsx";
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
const HUB_MODES: readonly {
  key: GameModeKey;
  meta: string;
}[] = [
  { key: "tier_list_classic", meta: "12–15 cards" },
  { key: "top_10", meta: "1–10 ladder" },
  { key: "keep_cut", meta: "5 keep · 5 cut" },
  { key: "tier_list_capped", meta: "Fixed S–F slots" },
  { key: "top_5", meta: "5 blind flips" },
  { key: "attack_defend", meta: "5v5 clash" },
  { key: "auction", meta: "$20 · open or sealed" },
  { key: "briefcase", meta: "6 cases · 1 swap" },
  { key: "budget", meta: "4 tiers · $15 wallet" },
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
    return (
      <div className="relative flex h-full w-full flex-col bg-[#141210]">
        {/* Row S */}
        <div className="flex flex-1 items-center">
          <div className="flex h-full w-10 shrink-0 items-center justify-center bg-[#FF5D5D] font-display text-[13px] font-extrabold text-[#141210]">
            S
          </div>
          <div className="flex flex-1 items-center gap-1.5 px-2.5">
            <div className="flex h-[22px] w-[58px] items-center gap-1.5 rounded bg-[#F4EFE6] px-1.5 shadow-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#FF5D5D]" />
              <span className="h-1 flex-1 rounded-full bg-[#161412]/35" />
            </div>
            <div className="flex h-[22px] w-[50px] items-center gap-1.5 rounded bg-[#2A2622] px-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#F5C438]" />
              <span className="h-1 flex-1 rounded-full bg-[#F4EFE6]/30" />
            </div>
            <div className="h-[22px] w-[36px] rounded border border-dashed border-[#FF5D5D]/60 bg-[#FF5D5D]/10" />
          </div>
        </div>

        {/* Row A */}
        <div className="flex flex-1 items-center border-t border-white/[0.06]">
          <div className="flex h-full w-10 shrink-0 items-center justify-center bg-[#FF9A3D] font-display text-[13px] font-extrabold text-[#141210]">
            A
          </div>
          <div className="flex flex-1 items-center gap-1.5 px-2.5">
            <div className="flex h-[22px] w-[46px] items-center gap-1.5 rounded bg-[#2A2622] px-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#FF9A3D]" />
              <span className="h-1 flex-1 rounded-full bg-[#F4EFE6]/25" />
            </div>
            <div className="flex h-[22px] w-[56px] items-center gap-1.5 rounded bg-[#F4EFE6] px-1.5 shadow-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#38BDF8]" />
              <span className="h-1 flex-1 rounded-full bg-[#161412]/30" />
            </div>
            <div className="flex h-[22px] w-[40px] items-center gap-1.5 rounded bg-[#2A2622] px-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#A855F7]" />
              <span className="h-1 flex-1 rounded-full bg-[#F4EFE6]/25" />
            </div>
          </div>
        </div>

        {/* Row B */}
        <div className="flex flex-1 items-center border-t border-white/[0.06]">
          <div className="flex h-full w-10 shrink-0 items-center justify-center bg-[#FFD23D] font-display text-[13px] font-extrabold text-[#141210]">
            B
          </div>
          <div className="flex flex-1 items-center gap-1.5 px-2.5">
            <div className="flex h-[22px] w-[54px] items-center gap-1.5 rounded bg-[#2A2622] px-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#22C55E]" />
              <span className="h-1 flex-1 rounded-full bg-[#F4EFE6]/25" />
            </div>
            <div className="flex h-[22px] w-[44px] items-center gap-1.5 rounded bg-[#2A2622] px-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#F59E0B]" />
              <span className="h-1 flex-1 rounded-full bg-[#F4EFE6]/25" />
            </div>
          </div>
        </div>

        {/* Row C */}
        <div className="flex flex-1 items-center border-t border-white/[0.06]">
          <div className="flex h-full w-10 shrink-0 items-center justify-center bg-[#5FD66B] font-display text-[13px] font-extrabold text-[#141210]">
            C
          </div>
          <div className="flex flex-1 items-center gap-1.5 px-2.5">
            <div className="flex h-[22px] w-[48px] items-center gap-1.5 rounded bg-[#2A2622] px-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-[#5FD66B]" />
              <span className="h-1 flex-1 rounded-full bg-[#F4EFE6]/25" />
            </div>
          </div>
        </div>

        {/* Floating Blind ? Card */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2.5 right-3 flex h-[48px] w-[38px] rotate-[4deg] flex-col items-center justify-center rounded-lg bg-[#F4EFE6] text-[#161412] shadow-xl transition-transform duration-200 group-hover:translate-y-[-3px] group-hover:rotate-[6deg]"
        >
          <span className="font-display text-lg font-extrabold leading-none">?</span>
          <span className="mt-0.5 h-0.5 w-4 rounded-full bg-[#FF5A1F]" />
        </div>
      </div>
    );
  }

  if (mode === "top_10") {
    return (
      <div className="relative flex h-full w-full items-stretch overflow-hidden bg-[#141210] px-5 py-3.5">
        <div className="flex w-[76%] flex-col justify-between">
          {/* #1 Gold */}
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#F5C438] font-display text-xs font-extrabold text-[#161412] shadow-sm">
              #1
            </span>
            <div className="flex h-7 flex-1 items-center gap-2 rounded-md border-l-2 border-[#F5C438] bg-[#2A2622] px-2.5">
              <span className="h-2 w-2 rounded-full bg-[#F5C438]" />
              <span className="h-1.5 w-14 rounded-full bg-[#F4EFE6]/45" />
            </div>
          </div>

          {/* #2 Silver */}
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#CBD5E1] font-display text-xs font-extrabold text-[#161412]">
              #2
            </span>
            <div className="flex h-7 flex-1 items-center justify-center rounded-md border border-dashed border-[#F5C438]/45 bg-[#F5C438]/[0.06]">
              <span className="font-mono text-[11px] font-bold text-[#F5C438]/80">?</span>
            </div>
          </div>

          {/* #3 Bronze */}
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#D97706] font-display text-xs font-extrabold text-[#161412]">
              #3
            </span>
            <div className="flex h-7 flex-1 items-center gap-2 rounded-md bg-[#24211E] px-2.5">
              <span className="h-2 w-2 rounded-full bg-[#D97706]/80" />
              <span className="h-1.5 w-10 rounded-full bg-[#F4EFE6]/30" />
            </div>
          </div>
        </div>

        {/* Bottom gradient mask hinting at #4+ */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#141210] to-transparent"
        />

        {/* Floating Blind Draw Card */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-3.5 top-5 flex h-[86px] w-[62px] rotate-[-4deg] flex-col items-center justify-between rounded-xl border border-white/40 bg-[#F4EFE6] p-2 text-[#161412] shadow-2xl transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:rotate-[-2deg]"
        >
          <span className="h-1.5 w-full rounded-full bg-[#F5C438]" />
          <span className="font-display text-2xl font-extrabold leading-none text-[#161412]">
            ?
          </span>
          <span className="font-mono text-[8px] font-bold uppercase tracking-widest text-[#57524A]">
            Draw
          </span>
        </div>
      </div>
    );
  }

  // keep_cut — sculptural card-desk scene with KEPT vs CUT ink stamps
  if (mode === "keep_cut") {
    return (
      <div
        className="relative flex h-full w-full items-center justify-center overflow-hidden"
        style={{
          background:
            "radial-gradient(circle at 28% 50%, rgba(34, 197, 94, 0.14), transparent 55%), radial-gradient(circle at 74% 50%, rgba(239, 68, 68, 0.14), transparent 55%), linear-gradient(90deg, #131A15 0%, #1B1313 100%)",
        }}
      >
        {/* Left Card: KEPT */}
        <div
          aria-hidden="true"
          className="relative z-10 -translate-x-2 flex h-[92px] w-[74px] rotate-[-7deg] flex-col justify-between overflow-hidden rounded-xl border border-white/40 bg-[#F4EFE6] p-2 shadow-xl transition-transform duration-200 ease-out group-hover:-translate-x-3.5 group-hover:rotate-[-10deg]"
        >
          <div className="h-1.5 w-full rounded-full bg-emerald-500" />
          <div className="flex flex-col gap-1">
            <div className="h-5 w-5 rounded-md bg-[#161412]/90" />
            <div className="h-1.5 w-full rounded-full bg-[#161412]/25" />
            <div className="h-1.5 w-9 rounded-full bg-[#161412]/15" />
          </div>
          <span className="inline-block w-fit rotate-[-8deg] rounded border-2 border-emerald-600 px-1.5 py-0.5 font-mono text-[9px] font-extrabold leading-none tracking-wider text-emerald-700">
            KEPT
          </span>
        </div>

        {/* Right Card: CUT */}
        <div
          aria-hidden="true"
          className="relative translate-x-2.5 flex h-[92px] w-[74px] translate-y-1.5 rotate-[8deg] flex-col justify-between overflow-hidden rounded-xl border border-red-500/30 bg-[#282421] p-2 opacity-90 shadow-lg transition-transform duration-200 ease-out group-hover:translate-x-4 group-hover:rotate-[11deg]"
        >
          <div className="h-1.5 w-full rounded-full bg-red-500/60" />
          <div className="flex flex-col gap-1 opacity-55">
            <div className="h-5 w-5 rounded-md bg-white/15" />
            <div className="h-1.5 w-full rounded-full bg-white/20" />
            <div className="h-1.5 w-8 rounded-full bg-white/12" />
          </div>
          <span className="ml-auto inline-block w-fit rotate-[10deg] rounded border-2 border-red-500 px-1.5 py-0.5 font-mono text-[9px] font-extrabold leading-none tracking-wider text-red-400">
            CUT
          </span>
        </div>
      </div>
    );
  }

  // Banner 4: Capped Tier List — hard slot limits & lockouts
  if (mode === "tier_list_capped") {
    return (
      <div
        className="relative flex h-full w-full flex-col justify-center gap-1.5 overflow-hidden bg-[#141210] px-4 py-2.5"
        style={{
          backgroundImage:
            "radial-gradient(circle at 92% 20%, rgba(255, 93, 93, 0.08), transparent 55%)",
        }}
      >
        {/* Row S — LOCKED FULL */}
        <div className="flex h-[28px] items-center overflow-hidden rounded-md bg-[#1D1A18]">
          <div className="flex h-full w-8 shrink-0 items-center justify-center bg-[#FF5D5D]/60 font-display text-xs font-extrabold text-[#141210]">
            S
          </div>
          <div className="flex flex-1 items-center gap-1.5 px-2">
            <span className="h-[18px] w-[42px] rounded bg-[#F4EFE6]/85 shadow-sm" />
            <span className="ml-auto inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#FF7A7A]">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              1/1 FULL
            </span>
          </div>
        </div>

        {/* Row A — 1 OPEN */}
        <div className="flex h-[28px] items-center overflow-hidden rounded-md bg-[#1D1A18]">
          <div className="flex h-full w-8 shrink-0 items-center justify-center bg-[#FF9A3D] font-display text-xs font-extrabold text-[#141210]">
            A
          </div>
          <div className="flex flex-1 items-center gap-1.5 px-2">
            <span className="h-[18px] w-[42px] rounded bg-[#2A2622]" />
            <span className="h-[18px] w-[26px] rounded border border-dashed border-amber-400/50 bg-amber-400/[0.06] transition-colors duration-200 group-hover:border-amber-400/80" />
            <span className="ml-auto font-mono text-[10px] font-semibold text-[#A8A095]">
              1/2
            </span>
          </div>
        </div>

        {/* Row B — 2 OPEN */}
        <div className="flex h-[28px] items-center overflow-hidden rounded-md bg-[#1D1A18]">
          <div className="flex h-full w-8 shrink-0 items-center justify-center bg-[#FFD23D] font-display text-xs font-extrabold text-[#141210]">
            B
          </div>
          <div className="flex flex-1 items-center gap-1.5 px-2">
            <span className="h-[18px] w-[42px] rounded bg-[#2A2622]" />
            <span className="h-[18px] w-[26px] rounded border border-dashed border-amber-400/50 bg-amber-400/[0.06] transition-colors duration-200 group-hover:border-amber-400/80" />
            <span className="h-[18px] w-[26px] rounded border border-dashed border-amber-400/50 bg-amber-400/[0.06] transition-colors duration-200 group-hover:border-amber-400/80" />
            <span className="ml-auto font-mono text-[10px] font-semibold text-[#A8A095]">
              1/3
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Banner 5: Blind Top 5 — Trophy Podium stage
  if (mode === "top_5") {
    return (
      <div
        className="relative flex h-full w-full items-end justify-center gap-2.5 overflow-hidden bg-[#141210] px-6 pt-6"
        style={{
          backgroundImage:
            "radial-gradient(circle at 50% 0%, rgba(245, 196, 56, 0.14), transparent 70%)",
        }}
      >
        {/* #4 low step */}
        <div className="flex h-[24px] w-9 items-center justify-center rounded-t-md bg-[#2A2622] font-display text-[11px] font-bold text-[#A8A095] opacity-45">
          4
        </div>
        {/* #2 Silver */}
        <div className="flex h-[50px] w-14 items-start justify-center rounded-t-lg bg-gradient-to-b from-[#CBD5E1] to-[#94A3B8] pt-2 font-display text-lg font-extrabold leading-none text-[#141210] shadow-md">
          2
        </div>
        {/* #1 Gold + Floating ? card */}
        <div className="relative flex flex-col items-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-[42px] flex h-[40px] w-[34px] rotate-[-5deg] flex-col items-center justify-between rounded-lg bg-[#F4EFE6] p-1 text-[#161412] shadow-xl transition-transform duration-200 group-hover:-translate-y-1 group-hover:rotate-[-2deg]"
          >
            <span className="h-1 w-full rounded-full bg-[#F5C438]" />
            <span className="font-display text-base font-extrabold leading-none">?</span>
            <span className="h-0.5 w-3 rounded-full bg-[#161412]/20" />
          </div>
          <div className="flex h-[64px] w-16 items-start justify-center rounded-t-lg bg-gradient-to-b from-[#F5C438] to-[#D99B16] pt-2.5 font-display text-2xl font-extrabold leading-none text-[#141210] shadow-lg">
            1
          </div>
        </div>
        {/* #3 Bronze */}
        <div className="flex h-[40px] w-14 items-start justify-center rounded-t-lg bg-gradient-to-b from-[#D97706] to-[#A15505] pt-1.5 font-display text-base font-extrabold leading-none text-[#141210] shadow-md">
          3
        </div>
        {/* #5 low step */}
        <div className="flex h-[20px] w-9 items-center justify-center rounded-t-md bg-[#2A2622] font-display text-[11px] font-bold text-[#A8A095] opacity-45">
          5
        </div>
      </div>
    );
  }

  // Banner 6: Attack vs. Defend — split studio arena
  if (mode === "attack_defend") {
    return (
      <div
        className="relative grid h-full w-full grid-cols-[1fr_auto_1fr] items-center gap-3 overflow-hidden bg-[#141210] px-4"
        style={{
          backgroundImage:
            "radial-gradient(circle at 12% 50%, rgba(34, 197, 94, 0.12), transparent 52%), radial-gradient(circle at 88% 50%, rgba(239, 68, 68, 0.12), transparent 52%)",
        }}
      >
        {/* Left Wing: Defend Squad */}
        <div className="flex flex-col gap-1.5 transition-transform duration-200 group-hover:translate-x-[2px]">
          {[0, 1, 2].map((i) => (
            <div
              key={`def-f-${i}`}
              className="flex h-3.5 items-center gap-1.5 rounded-sm border-l-2 border-emerald-400 bg-emerald-950/65 px-1.5"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F4EFE6]/90" />
              <span className="h-1 flex-1 rounded-full bg-emerald-200/30" />
            </div>
          ))}
          {[0, 1].map((i) => (
            <div
              key={`def-e-${i}`}
              className="h-3.5 rounded-sm border border-dashed border-emerald-500/25 bg-emerald-500/[0.03]"
            />
          ))}
        </div>

        {/* Center VS Crest */}
        <div className="relative flex h-full flex-col items-center justify-center">
          <span aria-hidden="true" className="absolute inset-y-2 w-px bg-white/[0.08]" />
          <span className="relative z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-[#191715] font-display text-[11px] font-extrabold tracking-wider text-[#F5F0E6] shadow-lg transition-transform duration-200 group-hover:scale-105">
            VS
          </span>
        </div>

        {/* Right Wing: Attack Squad */}
        <div className="flex flex-col gap-1.5 transition-transform duration-200 group-hover:-translate-x-[2px]">
          {[0, 1].map((i) => (
            <div
              key={`atk-f-${i}`}
              className="flex h-3.5 flex-row-reverse items-center gap-1.5 rounded-sm border-r-2 border-red-400 bg-red-950/65 px-1.5"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#F4EFE6]/90" />
              <span className="h-1 flex-1 rounded-full bg-red-200/30" />
            </div>
          ))}
          {[0, 1, 2].map((i) => (
            <div
              key={`atk-e-${i}`}
              className="h-3.5 rounded-sm border border-dashed border-red-500/25 bg-red-500/[0.03]"
            />
          ))}
        </div>
      </div>
    );
  }

  // Banner 7: Blind $20 Auction — lot card & embossed brass chip
  if (mode === "auction") {
    return (
      <div
        className="relative flex h-full w-full items-center justify-between overflow-hidden bg-[#141210] px-5"
        style={{
          backgroundImage:
            "radial-gradient(circle at 82% 75%, rgba(245, 158, 11, 0.14), transparent 58%)",
        }}
      >
        {/* Left: Auction Lot Card */}
        <div
          aria-hidden="true"
          className="flex h-[94px] w-[86px] rotate-[-4deg] flex-col justify-between overflow-hidden rounded-xl bg-[#F4EFE6] p-2 text-[#161412] shadow-xl transition-transform duration-200 group-hover:rotate-[-7deg]"
        >
          <div className="flex items-center justify-between">
            <span className="h-4 w-4 rounded bg-[#161412]" />
            <span className="font-mono text-[8px] font-bold text-[#57524A]">LOT #04</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="h-1.5 w-full rounded-full bg-[#161412]/25" />
            <span className="h-1.5 w-10 rounded-full bg-[#161412]/15" />
          </div>
          <div className="-mx-2 -mb-2 flex items-center justify-between bg-[#F5C438] px-2 py-1">
            <span className="font-mono text-[8px] font-bold uppercase text-[#161412]/70">
              Bid
            </span>
            <span className="font-mono text-[11px] font-extrabold text-[#161412]">
              $07
            </span>
          </div>
        </div>

        {/* Right: Embossed $20 Chip & Bid Stack */}
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-2">
            <div className="flex flex-col gap-1">
              <span className="rounded bg-[#2A2212] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F5C438]/85">
                +$5
              </span>
              <span className="rounded bg-[#241E12] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[#F5C438]/65">
                +$1
              </span>
            </div>
            <div
              aria-hidden="true"
              className="flex h-[68px] w-[68px] rotate-[8deg] items-center justify-center rounded-full border-2 border-dashed border-[#F5C438]/75 bg-gradient-to-br from-[#3D2E10] to-[#1D1608] font-mono text-xl font-extrabold text-[#F5C438] shadow-xl transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:rotate-[14deg]"
            >
              $20
            </div>
          </div>
          <span className="font-mono text-[9px] font-semibold tracking-wider text-[#F5C438]/70">
            WALLET $13
          </span>
        </div>
      </div>
    );
  }

  // Banner 8: Pick A Case — 3 hero metallic briefcases with center open
  if (mode === "briefcase") {
    return (
      <div
        className="relative flex h-full w-full flex-col justify-center overflow-hidden bg-[#141210] px-4 py-3"
        style={{
          backgroundImage:
            "radial-gradient(circle at 50% 45%, rgba(56, 189, 248, 0.13), transparent 70%)",
        }}
      >
        <span className="absolute right-3.5 top-2.5 font-mono text-[10px] font-bold text-[#F5C438]/90">
          &#8644; 1 SWAP
        </span>

        <div className="mt-3 flex items-end justify-center gap-2.5">
          {/* Case 01 */}
          <div className="relative flex h-[54px] w-[72px] flex-col items-center justify-center rounded-lg border border-white/15 bg-gradient-to-b from-[#2B3137] to-[#1B1F23] shadow-md">
            <span className="absolute -top-2 h-2 w-6 rounded-t border-x-2 border-t-2 border-white/25" />
            <span className="inset-x-2 top-3 h-px w-10 bg-white/10" />
            <span className="mt-1 font-mono text-xs font-extrabold tracking-widest text-sky-300/80">
              01
            </span>
          </div>

          {/* Case 02 — OPEN with peeking ? card */}
          <div className="relative flex h-[54px] w-[76px] flex-col items-center justify-center rounded-lg border border-sky-400/70 bg-gradient-to-b from-[#1A3344] to-[#12202B] shadow-[0_0_20px_rgba(56,189,248,0.2)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-7 flex h-[38px] w-[36px] flex-col items-center justify-center rounded-t-md border border-white/40 bg-[#F4EFE6] text-[#161412] shadow-lg transition-transform duration-200 group-hover:-translate-y-1.5"
            >
              <span className="font-display text-lg font-extrabold leading-none">?</span>
            </div>
            <span className="relative z-10 mt-1 font-mono text-xs font-extrabold tracking-widest text-sky-300">
              02
            </span>
          </div>

          {/* Case 03 */}
          <div className="relative flex h-[54px] w-[72px] flex-col items-center justify-center rounded-lg border border-white/15 bg-gradient-to-b from-[#2B3137] to-[#1B1F23] shadow-md">
            <span className="absolute -top-2 h-2 w-6 rounded-t border-x-2 border-t-2 border-white/25" />
            <span className="inset-x-2 top-3 h-px w-10 bg-white/10" />
            <span className="mt-1 font-mono text-xs font-extrabold tracking-widest text-sky-300/80">
              03
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Banner 9: Budget Builder — 4 fanned price-tiered cards on a shelf
  return (
    <div
      className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-[#141210] px-4 pb-2 pt-3"
      style={{
        backgroundImage:
          "radial-gradient(circle at 70% 25%, rgba(168, 85, 247, 0.13), transparent 60%)",
      }}
    >
      {/* Top Mini Wallet Strip */}
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] font-bold text-[#F5C438]">$15</span>
        <div className="flex items-center gap-1">
          <span className="h-1.5 w-3 rounded-full bg-[#F5C438]" />
          <span className="h-1.5 w-3 rounded-full bg-[#A855F7]" />
          <span className="h-1.5 w-3 rounded-full bg-[#A855F7]" />
          <span className="h-1.5 w-3 rounded-full bg-white/15" />
          <span className="h-1.5 w-3 rounded-full bg-white/15" />
        </div>
      </div>

      {/* Main Shelf — 4 Fanned Price-Tiered Cards */}
      <div className="relative flex items-end justify-center gap-2 border-b border-white/[0.12] pb-1.5">
        {/* $5 Gold */}
        <div className="flex h-[68px] w-[52px] rotate-[-4deg] flex-col overflow-hidden rounded-lg border border-white/25 bg-[#F4EFE6] text-[#161412] shadow-md transition-transform duration-200 group-hover:-translate-y-1.5">
          <span className="bg-[#F5C438] py-0.5 text-center font-mono text-[10px] font-extrabold text-[#161412]">
            $5
          </span>
          <div className="flex flex-1 flex-col items-center justify-center gap-1 px-2">
            <span className="h-3.5 w-3.5 rounded bg-[#161412]/80" />
            <span className="h-1 w-full rounded-full bg-[#161412]/25" />
          </div>
        </div>

        {/* $4 Violet */}
        <div className="flex h-[68px] w-[52px] rotate-[-1deg] flex-col overflow-hidden rounded-lg border border-white/12 bg-[#231D2B] shadow-md transition-transform duration-200 group-hover:-translate-y-1.5">
          <span className="bg-[#A855F7] py-0.5 text-center font-mono text-[10px] font-extrabold text-[#F5F0E6]">
            $4
          </span>
          <div className="flex flex-1 flex-col items-center justify-center gap-1 px-2">
            <span className="h-3.5 w-3.5 rounded bg-[#A855F7]/40" />
            <span className="h-1 w-full rounded-full bg-white/20" />
          </div>
        </div>

        {/* $3 Cyan */}
        <div className="flex h-[68px] w-[52px] rotate-[1deg] flex-col overflow-hidden rounded-lg border border-white/12 bg-[#1A252C] shadow-md">
          <span className="bg-[#38BDF8] py-0.5 text-center font-mono text-[10px] font-extrabold text-[#141210]">
            $3
          </span>
          <div className="flex flex-1 flex-col items-center justify-center gap-1 px-2">
            <span className="h-3.5 w-3.5 rounded bg-[#38BDF8]/40" />
            <span className="h-1 w-full rounded-full bg-white/20" />
          </div>
        </div>

        {/* $2 Emerald */}
        <div className="flex h-[68px] w-[52px] rotate-[4deg] flex-col overflow-hidden rounded-lg border border-white/12 bg-[#19261F] shadow-md">
          <span className="bg-[#22C55E] py-0.5 text-center font-mono text-[10px] font-extrabold text-[#141210]">
            $2
          </span>
          <div className="flex flex-1 flex-col items-center justify-center gap-1 px-2">
            <span className="h-3.5 w-3.5 rounded bg-[#22C55E]/40" />
            <span className="h-1 w-full rounded-full bg-white/20" />
          </div>
        </div>
      </div>
    </div>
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

        {/* >>> CHOOSE A GAME: UNIFIED 3x3 EDITORIAL BANNER GRID */}
        <section aria-label="Choose a game" className="relative py-8 sm:py-10">
          <div className="mb-5 flex items-baseline justify-between gap-2">
            <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
              Choose a game
            </h2>
            <p className="hidden text-xs text-[#6E685F] sm:block sm:text-sm">
              Commit first, argue later.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {HUB_MODES.map(({ key, meta }) => {
              const def = getModeDef(key);
              const visual = MODE_VISUAL_META[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLaunchState({ mode: key, packSlug: null })}
                  className="group overflow-hidden rounded-2xl border border-white/[0.09] bg-[#1B1917] text-left shadow-[0_4px_0_#0B0A09] transition-all duration-150 hover:-translate-y-0.5 hover:border-white/[0.22] hover:bg-[#1F1D1A] active:translate-y-[2px] active:shadow-[0_1px_0_#0B0A09]"
                >
                  <div className="relative h-[126px] w-full overflow-hidden border-b border-white/[0.06] bg-[#141210]">
                    <FlagshipPosterArt mode={key} />
                  </div>
                  <div className="p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-display text-[17px] font-bold leading-tight text-[#F5F0E6] group-hover:text-white">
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
