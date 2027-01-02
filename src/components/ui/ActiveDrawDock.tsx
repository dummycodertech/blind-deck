import type { ImageFitMode } from "../../types/pack.ts";
import { sanitizeTags } from "../../utils/sanitizePlayCard.ts";
import { EntityBadge } from "./EntityBadge.tsx";

// >>> TYPES
export interface ActiveDrawDockProps {
  cardKey: string | number;
  name: string;
  subtitle?: string | undefined;
  tags?: readonly string[] | undefined;
  packId?: string | undefined;
  accentColor?: string | undefined;
  image?: string | undefined;
  imageFit?: ImageFitMode | undefined;
  currentIndex: number; // 1-based display index
  totalCount: number;
  statusLabel?: string | undefined;
}

function pad2(n: number): string {
  return String(Math.max(0, n)).padStart(2, "0");
}

// >>> COMPONENT
export function ActiveDrawDock({
  cardKey,
  name,
  subtitle,
  tags = [],
  packId,
  accentColor,
  image,
  imageFit,
  currentIndex,
  totalCount,
  statusLabel = "NOW DRAWING",
}: ActiveDrawDockProps) {
  const safeTags = sanitizeTags(tags);

  return (
    <div
      key={cardKey}
      className="card-paper card-deal-in relative flex min-h-[96px] max-h-[116px] w-full items-center gap-3 overflow-hidden rounded-2xl px-3.5 py-2.5"
    >
      {/* Top archival foil strip */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[3px]"
        style={{ backgroundColor: accentColor ?? "var(--accent-brand)" }}
      />

      <EntityBadge
        name={name}
        packId={packId}
        tags={safeTags}
        accentColor={accentColor}
        image={image}
        imageFit={imageFit}
        size="md"
      />

      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#6E685F]">
            {statusLabel}
          </span>
          <span className="font-tabular shrink-0 rounded-md bg-[#161412] px-2 py-0.5 font-mono text-[11px] font-bold text-[#F5F0E6]">
            {pad2(currentIndex)} / {pad2(totalCount)}
          </span>
        </div>

        <h2
          className="truncate font-display text-[21px] font-extrabold leading-tight tracking-[-0.03em] text-[#161412] sm:text-[23px]"
          title={name}
        >
          {name}
        </h2>

        <div className="flex min-w-0 items-center gap-2">
          {subtitle !== undefined && subtitle.length > 0 && (
            <p className="truncate font-sans text-xs font-medium text-[#5A544C]">
              {subtitle}
            </p>
          )}
          {safeTags.length > 0 && (
            <div className="ml-auto flex shrink-0 items-center gap-1">
              {safeTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded bg-[#161412]/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#161412]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
