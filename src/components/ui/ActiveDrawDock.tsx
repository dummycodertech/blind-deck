import type { ImageFitMode } from "../../types/pack.ts";
import { HeroGameCard } from "./HeroGameCard.tsx";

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
  image,
  imageFit,
  currentIndex,
  totalCount,
  statusLabel = "NOW DRAWING",
}: ActiveDrawDockProps) {
  const stableCardId = String(cardKey);
  const topLeft = (
    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] opacity-70">
      {statusLabel}
    </span>
  );
  const topRight = (
    <span className="font-tabular shrink-0 rounded-md bg-[#161412] px-2 py-0.5 font-mono text-[11px] font-bold text-[#F5F0E6]">
      {pad2(currentIndex)} / {pad2(totalCount)}
    </span>
  );

  return (
    <>
      {/* Mobile (< 768px): compact board-first dock so playable slots stay visible */}
      <div className="w-full md:hidden">
        <HeroGameCard
          key={`compact-${stableCardId}`}
          cardId={stableCardId}
          name={name}
          subtitle={subtitle}
          tags={tags}
          packId={packId}
          image={image}
          imageFit={imageFit}
          variant="compact"
          topLeftSlot={topLeft}
          topRightSlot={topRight}
        />
      </div>

      {/* Desktop (>= 768px): commanding centerpiece hero card */}
      <div className="hidden w-full justify-center md:flex">
        <HeroGameCard
          key={`hero-${stableCardId}`}
          cardId={stableCardId}
          name={name}
          subtitle={subtitle}
          tags={tags}
          packId={packId}
          image={image}
          imageFit={imageFit}
          variant="hero"
          topLeftSlot={topLeft}
          topRightSlot={topRight}
          className="max-w-[360px]"
        />
      </div>
    </>
  );
}
