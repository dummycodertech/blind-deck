import type { GameModeKey } from "../../lib/modes.ts";
import { TIER_LIST_COLORS } from "../../styles/palette.ts";

// >>> COMPONENT
export function ModeBoardPreview({ mode }: { mode: GameModeKey }) {
  if (mode === "tier_list_classic") {
    const rows: readonly { label: string; color: string; fills: number }[] = [
      { label: "S", color: TIER_LIST_COLORS.S, fills: 2 },
      { label: "A", color: TIER_LIST_COLORS.A, fills: 3 },
      { label: "B", color: TIER_LIST_COLORS.B, fills: 4 },
      { label: "C", color: TIER_LIST_COLORS.C, fills: 2 },
    ];
    return (
      <div
        aria-hidden="true"
        className="flex h-[84px] w-full flex-col justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[#141210] p-2.5"
      >
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-1.5">
            <span
              className="flex h-[14px] w-4 shrink-0 items-center justify-center rounded-[3px] font-display text-[9px] font-extrabold text-[#161412]"
              style={{ backgroundColor: row.color }}
            >
              {row.label}
            </span>
            <div className="flex flex-1 gap-1 rounded-[3px] bg-[#1F1C19] px-1 py-[2px]">
              {Array.from({ length: row.fills }).map((_, i) => (
                <span
                  key={i}
                  className="h-[10px] w-5 rounded-[2px]"
                  style={{ backgroundColor: row.color, opacity: 0.78 - i * 0.12 }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "tier_list_capped") {
    const rows: readonly { label: string; color: string; slots: number; filled: number }[] = [
      { label: "S", color: TIER_LIST_COLORS.S, slots: 1, filled: 1 },
      { label: "A", color: TIER_LIST_COLORS.A, slots: 2, filled: 1 },
      { label: "B", color: TIER_LIST_COLORS.B, slots: 3, filled: 2 },
    ];
    return (
      <div
        aria-hidden="true"
        className="flex h-[84px] w-full flex-col justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[#141210] p-2.5"
      >
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-1.5">
            <span
              className="flex h-[18px] w-5 shrink-0 items-center justify-center rounded-[4px] font-display text-[10px] font-extrabold text-[#161412]"
              style={{ backgroundColor: row.color }}
            >
              {row.label}
            </span>
            <div className="flex flex-1 items-center gap-1">
              {Array.from({ length: row.slots }).map((_, i) => (
                <span
                  key={i}
                  className="h-[18px] flex-1 max-w-[34px] rounded-[4px] border"
                  style={
                    i < row.filled
                      ? {
                          backgroundColor: `${row.color}33`,
                          borderColor: row.color,
                        }
                      : {
                          backgroundColor: "#1B1917",
                          borderColor: "rgba(244,239,230,0.18)",
                          borderStyle: "dashed",
                        }
                  }
                />
              ))}
              {row.slots === row.filled && (
                <span className="ml-auto font-mono text-[8px] font-bold uppercase tracking-wider text-[#FF4D4D]">
                  LOCK
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "top_10") {
    const left = [
      { n: 1, c: "#F5C438" },
      { n: 2, c: "#D4CFC7" },
      { n: 3, c: "#D98A4E" },
      { n: 4, c: "#6E685F" },
      { n: 5, c: "#6E685F" },
    ];
    const right = [6, 7, 8, 9, 10];
    return (
      <div
        aria-hidden="true"
        className="grid h-[84px] w-full grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[#141210] p-2"
      >
        <div className="flex flex-col justify-between gap-[2px]">
          {left.map((item) => (
            <div key={item.n} className="flex items-center gap-1">
              <span
                className="font-tabular w-3.5 text-right font-mono text-[9px] font-bold"
                style={{ color: item.c }}
              >
                {item.n}.
              </span>
              <span
                className="h-[10px] flex-1 rounded-[2px]"
                style={{
                  backgroundColor: item.n <= 3 ? `${item.c}40` : "#24211E",
                  borderLeft: `2px solid ${item.c}`,
                }}
              />
            </div>
          ))}
        </div>
        <div className="flex flex-col justify-between gap-[2px]">
          {right.map((n) => (
            <div key={n} className="flex items-center gap-1">
              <span className="font-tabular w-3.5 text-right font-mono text-[9px] font-bold text-[#6E685F]">
                {n}.
              </span>
              <span
                className="h-[10px] flex-1 rounded-[2px] border border-dashed border-[rgba(244,239,230,0.14)] bg-[#1B1917]"
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === "top_5") {
    const rungs = [
      { rank: 1, w: "100%", color: "#F5C438" },
      { rank: 2, w: "86%", color: "#D4CFC7" },
      { rank: 3, w: "74%", color: "#D98A4E" },
      { rank: 4, w: "62%", color: "#A8A095" },
      { rank: 5, w: "52%", color: "#6E685F" },
    ];
    return (
      <div
        aria-hidden="true"
        className="flex h-[84px] w-full flex-col justify-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[#141210] px-2.5 py-2"
      >
        {rungs.map((r) => (
          <div key={r.rank} className="flex items-center gap-1.5">
            <span
              className="font-tabular flex h-3 w-4 items-center justify-center rounded-[2px] font-mono text-[8px] font-bold text-[#161412]"
              style={{ backgroundColor: r.color }}
            >
              {r.rank}
            </span>
            <div className="h-[9px] flex-1 overflow-hidden rounded-[2px] bg-[#1F1C19]">
              <div
                className="h-full rounded-[2px]"
                style={{ width: r.w, backgroundColor: r.color, opacity: 0.72 }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "keep_cut") {
    return (
      <div
        aria-hidden="true"
        className="grid h-[84px] w-full grid-cols-2 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[#141210] p-2.5"
      >
        <div className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[#22C55E]/50 bg-[#22C55E]/12">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#22C55E" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-[#22C55E]">
            KEEP 5
          </span>
        </div>
        <div className="flex flex-col items-center justify-center gap-1 rounded-lg border border-[#EF4444]/50 bg-[#EF4444]/12">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
          <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-[#EF4444]">
            CUT 5
          </span>
        </div>
      </div>
    );
  }

  if (mode === "attack_defend") {
    return (
      <div
        aria-hidden="true"
        className="flex h-[84px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[#141210] px-3 py-2"
      >
        <div className="flex flex-col items-center gap-1">
          <div className="grid grid-cols-3 gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className={`h-3.5 w-3.5 rounded-[4px] border border-[#22C55E] bg-[#22C55E]/25 ${i === 3 ? "col-start-1" : ""}`}
              />
            ))}
          </div>
          <span className="font-mono text-[8px] font-bold uppercase tracking-wider text-[#22C55E]">
            DEF 5
          </span>
        </div>

        <div className="flex flex-col items-center justify-center">
          <span className="rounded bg-[#24211E] px-1.5 py-0.5 font-display text-[11px] font-extrabold text-[#F5F0E6]">
            VS
          </span>
          <span className="mt-1 h-4 w-[1px] bg-[rgba(244,239,230,0.16)]" />
        </div>

        <div className="flex flex-col items-center gap-1">
          <div className="grid grid-cols-3 gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="h-3.5 w-3.5 rounded-[4px] border border-[#EF4444] bg-[#EF4444]/25"
              />
            ))}
          </div>
          <span className="font-mono text-[8px] font-bold uppercase tracking-wider text-[#EF4444]">
            ATK 5
          </span>
        </div>
      </div>
    );
  }

  if (mode === "auction") {
    return (
      <div
        aria-hidden="true"
        className="flex h-[84px] w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[#141210] px-3 py-2"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#F5C438] bg-[#F5C438]/15 shadow-[inset_0_0_0_2px_rgba(245,196,56,0.25)]">
          <span className="font-tabular font-mono text-sm font-bold text-[#F5C438]">
            $20
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <div className="flex items-center justify-between rounded bg-[#24211E] px-2 py-1">
            <span className="font-mono text-[8px] font-bold uppercase text-[#A8A095]">
              BID
            </span>
            <span className="font-tabular font-mono text-[11px] font-bold text-[#F5C438]">
              $07
            </span>
          </div>
          <div className="flex items-center justify-between gap-1">
            <span className="h-2 flex-1 rounded-full bg-[#24211E] overflow-hidden">
              <span className="block h-full w-3/5 rounded-full bg-[#FF5A1F]" />
            </span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#F5C438" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 13l-8.5 8.5a2 2 0 0 1-3-3L11 10" />
              <path d="M16 16l6-6" />
              <path d="M8 8l6-6" />
              <path d="M9 7l8 8" />
              <path d="M21 11l-8-8" />
            </svg>
          </div>
        </div>
      </div>
    );
  }

  if (mode === "briefcase") {
    return (
      <div
        aria-hidden="true"
        className="grid h-[84px] w-full grid-cols-3 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[#141210] p-2.5"
      >
        {[1, 2, 3, 4, 5, 6].map((num) => {
          const highlight = num === 4;
          return (
            <div
              key={num}
              className={`relative flex items-center justify-center rounded-md border font-tabular font-mono text-[11px] font-bold ${
                highlight
                  ? "border-[#38BDF8] bg-[#38BDF8]/20 text-[#38BDF8]"
                  : "border-[rgba(244,239,230,0.18)] bg-[#24211E] text-[#D4CFC7]"
              }`}
            >
              <span
                className="absolute -top-[3px] h-[3px] w-3.5 rounded-t-[2px]"
                style={{ backgroundColor: highlight ? "#38BDF8" : "#6E685F" }}
              />
              {num}
            </div>
          );
        })}
      </div>
    );
  }

  // budget
  const shelves = [
    { cost: "$5", width: "100%", color: "#A855F7" },
    { cost: "$4", width: "80%", color: "#C084FC" },
    { cost: "$3", width: "62%", color: "#F5C438" },
    { cost: "$2", width: "44%", color: "#22C55E" },
  ];
  return (
    <div
      aria-hidden="true"
      className="flex h-[84px] w-full items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[#141210] px-2.5 py-2"
    >
      <div className="flex flex-1 flex-col justify-center gap-1">
        {shelves.map((shelf) => (
          <div key={shelf.cost} className="flex items-center gap-1.5">
            <span className="font-tabular w-4 font-mono text-[9px] font-bold text-[#A8A095]">
              {shelf.cost}
            </span>
            <div className="h-[10px] flex-1 overflow-hidden rounded-[2px] bg-[#24211E]">
              <div
                className="h-full rounded-[2px]"
                style={{ width: shelf.width, backgroundColor: shelf.color, opacity: 0.85 }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-col items-center justify-center rounded-lg border border-[#A855F7]/50 bg-[#A855F7]/15 px-2 py-2">
        <span className="font-mono text-[8px] font-bold uppercase text-[#C084FC]">
          WAL
        </span>
        <span className="font-tabular font-mono text-xs font-bold text-[#F5F0E6]">
          $15
        </span>
      </div>
    </div>
  );
}
