import { useEffect, useRef, useState, type ReactNode } from "react";
import { getPackManifest } from "../../data/packs/registry.ts";
import type { ImageFitMode } from "../../types/pack.ts";
import { getCardFrameStyle } from "../../utils/cardFrameStyle.ts";
import { sanitizeTags } from "../../utils/sanitizePlayCard.ts";
import { hasImageFailed, markImageFailed } from "./EntityBadge.tsx";

// >>> TYPES
export type HeroGameCardVariant = "hero" | "compact";

export interface HeroGameCardProps {
  cardId: string;
  name: string;
  subtitle?: string | undefined;
  tags?: readonly string[] | undefined;
  packId?: string | undefined;
  image?: string | undefined;
  imageFit?: ImageFitMode | undefined;
  variant?: HeroGameCardVariant | undefined;
  topLeftSlot?: ReactNode;
  topRightSlot?: ReactNode;
  footerSlot?: ReactNode;
  className?: string | undefined;
}

// >>> HELPERS
function getInitials(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length === 0) {
    return "?";
  }
  if (words.length === 1) {
    return (words[0] ?? "?").slice(0, 2).toUpperCase();
  }
  return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
}

function getImageFitClass(fit: ImageFitMode): string {
  if (fit === "portrait") {
    return "object-cover object-top";
  }
  if (fit === "contain") {
    return "object-contain p-4";
  }
  return "object-cover object-center";
}

function useCardImage(
  image: string | undefined,
): { src: string | undefined; show: boolean; loaded: boolean; onLoad: () => void; onError: () => void } {
  const normalized = image !== undefined && image.trim().length > 0 ? image.trim() : undefined;
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(() =>
    normalized !== undefined ? hasImageFailed(normalized) : true,
  );

  useEffect(() => {
    if (normalized === undefined || hasImageFailed(normalized)) {
      setLoaded(false);
      setFailed(true);
      return;
    }
    setFailed(false);
    const el = imgRef.current;
    if (el !== null && el.complete) {
      if (el.naturalWidth > 0) {
        setLoaded(true);
      } else {
        markImageFailed(normalized);
        setFailed(true);
      }
      return;
    }
    setLoaded(false);
  }, [normalized]);

  return {
    src: normalized,
    show: normalized !== undefined && !failed,
    loaded,
    onLoad: () => setLoaded(true),
    onError: () => {
      if (normalized !== undefined) {
        markImageFailed(normalized);
      }
      setFailed(true);
      setLoaded(false);
    },
  };
}

// >>> COMPONENT
export function HeroGameCard({
  cardId,
  name,
  subtitle,
  tags = [],
  packId,
  image,
  imageFit,
  variant = "hero",
  topLeftSlot,
  topRightSlot,
  footerSlot,
  className = "",
}: HeroGameCardProps) {
  const frame = getCardFrameStyle(cardId);
  const safeTags = sanitizeTags(tags);
  const initials = getInitials(name);
  const resolvedFit: ImageFitMode =
    imageFit ?? (packId !== undefined ? getPackManifest(packId)?.imageFit : undefined) ?? "center";
  const imgState = useCardImage(image);
  const imgElRef = useRef<HTMLImageElement | null>(null);

  // Check cached complete state on mount / src change.
  useEffect(() => {
    const el = imgElRef.current;
    if (el !== null && el.complete && el.naturalWidth > 0 && imgState.show && !imgState.loaded) {
      imgState.onLoad();
    }
  }, [imgState]);

  const cornerTickClass = "pointer-events-none absolute h-3 w-3";

  // >>> COMPACT VARIANT (MOBILE < 768PX BOARD-FIRST DOCK)
  if (variant === "compact") {
    return (
      <article
        data-card-frame={frame.id}
        className={`card-deal-in relative flex w-full items-stretch gap-3 overflow-hidden rounded-2xl p-2 shadow-[0_4px_0_rgba(9,8,7,0.72)] ${className}`}
        style={{
          backgroundColor: frame.surface,
          color: frame.inkPrimary,
          border: `1.5px solid ${frame.outerBorder}`,
        }}
      >
        {frame.accentBar !== null && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
              style={{ backgroundColor: frame.accentBar }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px]"
              style={{ backgroundColor: frame.accentBar }}
            />
          </>
        )}

        {/* Generous crisp artwork thumbnail */}
        <div
          className="relative h-[88px] w-[88px] shrink-0 overflow-hidden rounded-xl"
          style={{ backgroundColor: frame.artFallbackBg }}
        >
          <span
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center font-display text-3xl font-extrabold tracking-[-0.04em]"
            style={{ color: frame.artFallbackInk }}
          >
            {initials}
          </span>
          {imgState.show && (
            <img
              ref={imgElRef}
              src={imgState.src}
              alt={name}
              decoding="async"
              crossOrigin="anonymous"
              onLoad={imgState.onLoad}
              onError={imgState.onError}
              className={`absolute inset-0 h-full w-full transition-opacity duration-200 ${getImageFitClass(resolvedFit)} ${
                imgState.loaded ? "opacity-100" : "opacity-0"
              }`}
            />
          )}
        </div>

        {/* Unwrapped 2-line title + detail line */}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-0.5 pr-1">
          {(topLeftSlot !== undefined || topRightSlot !== undefined) && (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">{topLeftSlot}</div>
              <div className="shrink-0">{topRightSlot}</div>
            </div>
          )}

          <h2
            className="line-clamp-2 font-display text-[19px] font-extrabold leading-[1.12] tracking-[-0.025em]"
            style={{ color: frame.inkPrimary }}
          >
            {name}
          </h2>

          {subtitle !== undefined && subtitle.length > 0 && (
            <p
              className="line-clamp-2 font-sans text-xs font-medium leading-snug"
              style={{ color: frame.inkSecondary }}
            >
              {subtitle}
            </p>
          )}

          {safeTags.length > 0 && (
            <div className="mt-0.5 flex flex-wrap items-center gap-1">
              {safeTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider"
                  style={{ backgroundColor: frame.tagBg, color: frame.tagInk }}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </article>
    );
  }

  // >>> HERO VARIANT (COMMANDING 50%+ FULL-BLEED ARTWORK)
  return (
    <article
      data-card-frame={frame.id}
      className={`card-deal-in relative flex w-full max-w-[380px] flex-col overflow-hidden rounded-[22px] shadow-[0_10px_28px_rgba(0,0,0,0.45),0_4px_0_rgba(9,8,7,0.85)] ${className}`}
      style={{
        backgroundColor: frame.surface,
        color: frame.inkPrimary,
        border: `1.5px solid ${frame.outerBorder}`,
        boxShadow: `0 10px 28px rgba(0,0,0,0.45), 0 4px 0 rgba(9,8,7,0.85), inset 0 0 0 4px ${frame.surface}, inset 0 0 0 5px ${frame.innerBorder}`,
      }}
    >
      {/* Terracotta top & bottom edge accents */}
      {frame.accentBar !== null && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[5px]"
            style={{ backgroundColor: frame.accentBar }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[5px]"
            style={{ backgroundColor: frame.accentBar }}
          />
        </>
      )}

      {/* Brushed Slate subtle corner ticks */}
      {frame.cornerTicks && (
        <>
          <span
            aria-hidden="true"
            className={`${cornerTickClass} left-2.5 top-2.5 z-10 border-l-2 border-t-2`}
            style={{ borderColor: frame.outerBorder }}
          />
          <span
            aria-hidden="true"
            className={`${cornerTickClass} right-2.5 top-2.5 z-10 border-r-2 border-t-2`}
            style={{ borderColor: frame.outerBorder }}
          />
          <span
            aria-hidden="true"
            className={`${cornerTickClass} bottom-2.5 left-2.5 z-10 border-b-2 border-l-2`}
            style={{ borderColor: frame.outerBorder }}
          />
          <span
            aria-hidden="true"
            className={`${cornerTickClass} bottom-2.5 right-2.5 z-10 border-b-2 border-r-2`}
            style={{ borderColor: frame.outerBorder }}
          />
        </>
      )}

      {/* Optional top header meta strip */}
      {(topLeftSlot !== undefined || topRightSlot !== undefined) && (
        <div
          className="flex shrink-0 items-center justify-between gap-2 px-4 py-2"
          style={{ borderBottom: `1px solid ${frame.divider}` }}
        >
          <div className="min-w-0">{topLeftSlot}</div>
          <div className="shrink-0">{topRightSlot}</div>
        </div>
      )}

      {/* Full-bleed edge-to-edge artwork zone (>= 50% of card height) */}
      <div
        className="relative h-[235px] w-full shrink-0 overflow-hidden sm:h-[260px]"
        style={{ backgroundColor: frame.artFallbackBg }}
      >
        {/* Quiet editorial typographic fallback (no floating shield box) */}
        <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center select-none">
          <span
            aria-hidden="true"
            className="font-display text-7xl font-extrabold leading-none tracking-[-0.06em]"
            style={{ color: frame.artFallbackInk }}
          >
            {initials}
          </span>
        </div>

        {imgState.show && (
          <img
            ref={imgElRef}
            src={imgState.src}
            alt={name}
            decoding="async"
            crossOrigin="anonymous"
            onLoad={imgState.onLoad}
            onError={imgState.onError}
            className={`absolute inset-0 h-full w-full transition-opacity duration-200 ${getImageFitClass(resolvedFit)} ${
              imgState.loaded ? "opacity-100" : "opacity-0"
            }`}
          />
        )}

        {/* Subtle bottom fade connecting artwork into lower details zone */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-14"
          style={{
            background: `linear-gradient(to top, ${frame.surface} 0%, transparent 100%)`,
          }}
        />
      </div>

      {/* Lower Details Zone */}
      <div
        className="flex flex-1 flex-col justify-between gap-2.5 px-5 pb-4 pt-2"
        style={{ borderTop: `1px solid ${frame.divider}` }}
      >
        <div className="flex flex-col gap-1.5">
          <h2
            className="line-clamp-2 font-display text-[24px] font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[26px]"
            style={{ color: frame.inkPrimary }}
          >
            {name}
          </h2>

          {subtitle !== undefined && subtitle.length > 0 && (
            <p
              className="line-clamp-2 font-sans text-sm font-medium leading-snug sm:text-[15px]"
              style={{ color: frame.inkSecondary }}
            >
              {subtitle}
            </p>
          )}
        </div>

        {safeTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {safeTags.map((tag) => (
              <span
                key={tag}
                className="rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
                style={{ backgroundColor: frame.tagBg, color: frame.tagInk }}
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Optional footer slot (e.g. Auction leader banner & last-3-bids trail) */}
      {footerSlot !== undefined && (
        <div className="shrink-0">{footerSlot}</div>
      )}
    </article>
  );
}
