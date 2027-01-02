import { useEffect, useRef, useState } from "react";
import { getPackManifest } from "../../data/packs/registry.ts";
import { getEditorialFallbackTone } from "../../utils/cardFrameStyle.ts";
import type { ImageFitMode } from "../../types/pack.ts";

// >>> IMAGE ERROR CACHE (SILENT FALLBACK, ZERO BROKEN ICONS)
const failedImageUrls = new Set<string>();

export function hasImageFailed(url: string): boolean {
  return failedImageUrls.has(url);
}

export function markImageFailed(url: string): void {
  failedImageUrls.add(url);
}

export function resetFailedImageUrls(): void {
  failedImageUrls.clear();
}

// >>> TYPES
export type EntityBadgeSize = "xs" | "sm" | "md" | "lg";

export interface EntityBadgeProps {
  name: string;
  packId?: string | undefined;
  category?: string | undefined;
  tags?: readonly string[] | undefined;
  accentColor?: string | undefined;
  image?: string | undefined;
  imageFit?: ImageFitMode | undefined;
  size?: EntityBadgeSize | undefined;
  className?: string | undefined;
}

const SIZE_PX: Readonly<Record<EntityBadgeSize, number>> = {
  xs: 28,
  sm: 36,
  md: 56,
  lg: 76,
};

function getMonogram(name: string): string {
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

function resolveFitClasses(fit: ImageFitMode): string {
  if (fit === "portrait") {
    return "object-cover object-top";
  }
  if (fit === "contain") {
    return "object-contain p-1";
  }
  return "object-cover object-center";
}

// >>> COMPONENT
export function EntityBadge({
  name,
  packId,
  category,
  image,
  imageFit,
  size = "md",
  className = "",
}: EntityBadgeProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const px = SIZE_PX[size];
  const seedKey = `${packId ?? category ?? "core"}:${name}`;
  const tone = getEditorialFallbackTone(seedKey);
  const monogram = getMonogram(name);

  const normalizedImage =
    image !== undefined && image.trim().length > 0 ? image.trim() : undefined;
  const resolvedFit: ImageFitMode =
    imageFit ?? (packId !== undefined ? getPackManifest(packId)?.imageFit : undefined) ?? "center";

  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(() =>
    normalizedImage !== undefined ? failedImageUrls.has(normalizedImage) : true,
  );

  useEffect(() => {
    if (normalizedImage === undefined || failedImageUrls.has(normalizedImage)) {
      setImgLoaded(false);
      setImgFailed(true);
      return;
    }
    setImgFailed(false);
    const el = imgRef.current;
    if (el !== null && el.complete) {
      if (el.naturalWidth > 0) {
        setImgLoaded(true);
      } else {
        failedImageUrls.add(normalizedImage);
        setImgFailed(true);
      }
      return;
    }
    setImgLoaded(false);
  }, [normalizedImage]);

  const showImage = normalizedImage !== undefined && !imgFailed;
  const textClass =
    size === "xs"
      ? "text-[10px]"
      : size === "sm"
        ? "text-xs"
        : size === "md"
          ? "text-base"
          : "text-xl";

  return (
    <div
      aria-hidden={!showImage}
      className={`relative flex shrink-0 select-none items-center justify-center overflow-hidden rounded-lg ring-1 ring-inset ring-white/10 ${className}`}
      style={{
        width: px,
        height: px,
        backgroundColor: tone.bg,
      }}
    >
      {/* Editorial matte initials fallback (no shield/octagon geometry) */}
      <span
        aria-hidden="true"
        className={`font-display font-bold leading-none tracking-[-0.03em] ${textClass}`}
        style={{ color: tone.fg }}
      >
        {monogram}
      </span>

      {showImage && (
        <img
          ref={imgRef}
          src={normalizedImage}
          alt={name}
          loading="lazy"
          decoding="async"
          crossOrigin="anonymous"
          onLoad={() => setImgLoaded(true)}
          onError={() => {
            failedImageUrls.add(normalizedImage);
            setImgFailed(true);
            setImgLoaded(false);
          }}
          className={`absolute inset-0 h-full w-full rounded-lg transition-opacity duration-200 ${resolveFitClasses(resolvedFit)} ${
            imgLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
