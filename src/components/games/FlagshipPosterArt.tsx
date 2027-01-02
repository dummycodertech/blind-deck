import type { GameModeKey } from "../../lib/modes.ts";

// >>> FLAGSHIP MODE POSTERS (REUSED FROM OLD CHOOSE A GAME GRID)
export function FlagshipPosterArt({ mode }: { mode: GameModeKey }) {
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


