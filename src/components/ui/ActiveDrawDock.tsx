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
  statusLabel,
}: ActiveDrawDockProps) {
  const stableCardId = String(cardKey);
  const topLeft =
    statusLabel !== undefined && statusLabel.length > 0 ? (
      <span className="text-xs font-medium opacity-70">{statusLabel}</span>
    ) : undefined;
  const topRight = (
    <span className="font-tabular shrink-0 text-xs font-medium opacity-70">
      {currentIndex} of {totalCount}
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
