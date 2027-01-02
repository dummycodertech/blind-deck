import type { ReactNode } from "react";

// >>> TYPES
export interface MetallicBriefcaseProps {
  caseNumber: number;
  isOpen: boolean;
  isSwapTarget?: boolean | undefined;
  swapArmed?: boolean | undefined;
  accent?: "default" | "locked" | "rejected" | "unpicked" | undefined;
  children?: ReactNode;
}

// >>> COMPONENT
export function MetallicBriefcase({
  caseNumber,
  isOpen,
  isSwapTarget = false,
  swapArmed = false,
  accent = "default",
  children,
}: MetallicBriefcaseProps) {
  const borderColor =
    accent === "locked"
      ? "rgba(34, 197, 94, 0.85)"
      : accent === "rejected"
        ? "rgba(245, 196, 56, 0.72)"
        : isSwapTarget && swapArmed
          ? "rgba(245, 196, 56, 0.95)"
          : isSwapTarget
            ? "rgba(245, 196, 56, 0.65)"
            : "rgba(226, 232, 240, 0.28)";

  const shellOpacity = accent === "unpicked" ? "opacity-65" : "opacity-100";

  return (
    <div
      className={`group/case relative flex h-full w-full flex-col justify-end pt-3 transition-transform duration-200 ${
        !isOpen ? "hover:-translate-y-1" : ""
      } ${shellOpacity}`}
      style={{ perspective: "900px" }}
    >
      {/* Grounded soft elliptical floor shadow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 -bottom-1.5 h-3.5 rounded-full"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0) 72%)",
        }}
      />

      {/* Dimensional contoured handle rising from two metallic bracket mounts */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative z-20 mx-auto -mb-1 flex items-end justify-center"
      >
        <span
          className="h-3.5 w-3 rounded-t-sm border border-white/25"
          style={{
            background: "linear-gradient(180deg, #94A3B8 0%, #475569 100%)",
          }}
        />
        <div
          className="-mx-0.5 flex h-5 w-16 items-start justify-center rounded-t-xl border-[3px] border-b-0 pt-[2px]"
          style={{
            borderColor: "#CBD5E1",
            boxShadow: "inset 0 2px 3px rgba(0,0,0,0.5), 0 -1px 2px rgba(255,255,255,0.22)",
          }}
        >
          {/* Dark cushioned grip inset */}
          <span className="h-1.5 w-9 rounded-full bg-[#181A1F] shadow-inner" />
        </div>
        <span
          className="h-3.5 w-3 rounded-t-sm border border-white/25"
          style={{
            background: "linear-gradient(180deg, #94A3B8 0%, #475569 100%)",
          }}
        />
      </div>

      {/* Main Briefcase Body (recessed dark velvet/foam interior when opened) */}
      <div
        className="relative flex min-h-[126px] flex-1 flex-col overflow-hidden rounded-[14px] border sm:min-h-[148px]"
        style={{
          borderColor,
          background: isOpen
            ? "radial-gradient(ellipse at 50% 35%, #23262C 0%, #121418 75%)"
            : "linear-gradient(155deg, #525965 0%, #343942 28%, #252930 62%, #3A404B 100%)",
          boxShadow: isOpen
            ? "inset 0 8px 18px rgba(0,0,0,0.72), 0 8px 16px rgba(0,0,0,0.45)"
            : "0 8px 0 #111317, 0 12px 22px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.34), inset 0 -2px 0 rgba(0,0,0,0.45)",
        }}
      >
        {/* Interior content (shown when lid swings open) */}
        {isOpen && (
          <div className="relative z-10 flex h-full w-full flex-1 flex-col p-1.5">
            {children}
          </div>
        )}

        {/* Hinged Brushed-Aluminum Lid Layer */}
        <div
          aria-hidden={isOpen}
          className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between overflow-hidden rounded-[13px] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            transformOrigin: "top center",
            transform: isOpen ? "rotateX(92deg)" : "rotateX(0deg)",
            opacity: isOpen ? 0 : 1,
            background:
              "linear-gradient(138deg, #6A7382 0%, #434A56 26%, #2C313A 54%, #4B5361 82%, #353B45 100%)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.42), inset 0 -1px 0 rgba(0,0,0,0.45)",
          }}
        >
          {/* Specular sheen sweep on hover */}
          <div
            className="absolute inset-0 opacity-0 transition-opacity duration-300 group-hover/case:opacity-100"
            style={{
              background:
                "linear-gradient(115deg, transparent 22%, rgba(255,255,255,0.16) 46%, transparent 66%)",
            }}
          />

          {/* Top Lid Seam + Hardware: 2 combination dials + 2 chrome/brass flip latches */}
          <div className="relative flex h-7 shrink-0 items-center justify-between border-b border-black/55 bg-black/15 px-3 shadow-[0_1px_0_rgba(255,255,255,0.16)]">
            <div className="flex items-center gap-1.5">
              {/* Flip latch */}
              <span
                className="h-3.5 w-4 rounded-[3px] border border-black/50 shadow-sm"
                style={{
                  background: "linear-gradient(180deg, #E2E8F0 0%, #94A3B8 55%, #475569 100%)",
                }}
              />
              {/* Combination dial */}
              <span
                className="flex h-3 w-5 items-center justify-evenly rounded-[2px] border border-black/60 bg-[#1B1E24]"
                title="Combination lock"
              >
                <span className="h-2 w-[2px] rounded-full bg-[#CBD5E1]/70" />
                <span className="h-2 w-[2px] rounded-full bg-[#CBD5E1]/70" />
                <span className="h-2 w-[2px] rounded-full bg-[#CBD5E1]/70" />
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {/* Combination dial */}
              <span
                className="flex h-3 w-5 items-center justify-evenly rounded-[2px] border border-black/60 bg-[#1B1E24]"
                title="Combination lock"
              >
                <span className="h-2 w-[2px] rounded-full bg-[#CBD5E1]/70" />
                <span className="h-2 w-[2px] rounded-full bg-[#CBD5E1]/70" />
                <span className="h-2 w-[2px] rounded-full bg-[#CBD5E1]/70" />
              </span>
              {/* Flip latch */}
              <span
                className="h-3.5 w-4 rounded-[3px] border border-black/50 shadow-sm"
                style={{
                  background: "linear-gradient(180deg, #E2E8F0 0%, #94A3B8 55%, #475569 100%)",
                }}
              />
            </div>
          </div>

          {/* Molded Structural Aluminum Ribs (vertical + horizontal highlight/shadow grooves) */}
          <div className="pointer-events-none absolute inset-x-4 bottom-3 top-9 flex flex-col justify-between">
            {[0, 1, 2, 3].map((rib) => (
              <span
                key={rib}
                className="h-[2px] w-full rounded-full"
                style={{
                  background:
                    "linear-gradient(90deg, rgba(0,0,0,0.28) 0%, rgba(255,255,255,0.14) 50%, rgba(0,0,0,0.28) 100%)",
                  boxShadow: "0 1px 0 rgba(255,255,255,0.08)",
                }}
              />
            ))}
          </div>

          {/* Subtle vertical structural rib columns */}
          <div className="pointer-events-none absolute inset-y-8 left-7 w-[2px] bg-white/[0.06] shadow-[1px_0_0_rgba(0,0,0,0.3)]" />
          <div className="pointer-events-none absolute inset-y-8 right-7 w-[2px] bg-white/[0.06] shadow-[1px_0_0_rgba(0,0,0,0.3)]" />

          {/* Reinforced chamfered corner bumper plates with tiny rivet details */}
          {[
            "left-0 top-0 rounded-br-lg",
            "right-0 top-0 rounded-bl-lg",
            "bottom-0 left-0 rounded-tr-lg",
            "bottom-0 right-0 rounded-tl-lg",
          ].map((pos, idx) => (
            <span
              key={idx}
              className={`absolute flex h-4 w-4 items-center justify-center border border-black/45 bg-[#20242B]/85 ${pos}`}
            >
              <span className="h-1 w-1 rounded-full bg-[#CBD5E1]/70" />
            </span>
          ))}

          {/* Stamped centered case number (no noisy OPEN CASE pill) */}
          <div className="relative z-10 flex flex-1 items-center justify-center">
            <span
              className="font-tabular font-display text-[44px] font-extrabold leading-none tracking-[-0.04em] sm:text-[54px]"
              style={{
                color: isSwapTarget ? "#FDE68A" : "#E2E8F0",
                textShadow:
                  "0 2px 4px rgba(0,0,0,0.65), 0 -1px 0 rgba(255,255,255,0.25)",
              }}
            >
              {caseNumber}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
