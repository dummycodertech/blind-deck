import { useEffect, useId, useRef, useState } from "react";
import { getPackManifest } from "../../data/packs/registry.ts";
import {
  hashString,
  pickBadgeColors,
  resolveBadgeMotif,
  type BadgeMotif,
} from "../../styles/palette.ts";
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

// >>> MOTIF BACKGROUNDS
function MotifArtwork({
  motif,
  fg,
  bg,
  secondary,
  seed,
}: {
  motif: BadgeMotif;
  fg: string;
  bg: string;
  secondary: string;
  seed: number;
}) {
  const angleOffset = (seed % 3) * 8 - 8;

  if (motif === "sports") {
    return (
      <>
        <rect x="0" y="0" width="64" height="64" fill={bg} />
        <g transform={`rotate(${-24 + angleOffset} 32 32)`}>
          <rect x="-12" y="10" width="14" height="80" fill={fg} opacity="0.28" />
          <rect x="26" y="-12" width="10" height="88" fill={secondary} opacity="0.22" />
          <rect x="46" y="-12" width="16" height="88" fill={fg} opacity="0.16" />
        </g>
        <path
          d="M8 10 H56 V34 C56 46 44 54 32 58 C20 54 8 46 8 34 Z"
          fill="none"
          stroke={fg}
          strokeWidth="2.5"
          opacity="0.88"
        />
        <path
          d="M14 14 H50 V33 C50 42 41 48 32 52 C23 48 14 42 14 33 Z"
          fill="none"
          stroke="#F5F0E6"
          strokeWidth="1"
          opacity="0.22"
        />
        <path d="M22 10 L32 18 L42 10" fill={fg} opacity="0.65" />
      </>
    );
  }

  if (motif === "anime") {
    return (
      <>
        <rect x="0" y="0" width="64" height="64" fill={bg} />
        {/* Manga speed lines */}
        <line x1="0" y1="6" x2="64" y2="26" stroke={fg} strokeWidth="2.5" opacity="0.28" />
        <line x1="0" y1="18" x2="64" y2="38" stroke="#F5F0E6" strokeWidth="1.2" opacity="0.18" />
        <line x1="0" y1="42" x2="64" y2="62" stroke={fg} strokeWidth="3" opacity="0.22" />
        <line x1="10" y1="0" x2="64" y2="16" stroke={secondary} strokeWidth="2" opacity="0.24" />
        {/* Halftone corner dots */}
        <circle cx="9" cy="49" r="1.8" fill={fg} opacity="0.55" />
        <circle cx="16" cy="49" r="1.8" fill={fg} opacity="0.45" />
        <circle cx="9" cy="56" r="1.8" fill={fg} opacity="0.4" />
        <circle cx="16" cy="56" r="1.4" fill={fg} opacity="0.3" />
        <circle cx="23" cy="56" r="1.2" fill={fg} opacity="0.22" />
        {/* Slanted accent slash bar */}
        <polygon points="44,0 56,0 38,64 26,64" fill={fg} opacity="0.24" />
        <rect x="4" y="4" width="56" height="56" rx="8" fill="none" stroke={fg} strokeWidth="2" opacity="0.7" />
        <polygon points="4,4 22,4 4,22" fill={fg} opacity="0.75" />
      </>
    );
  }

  if (motif === "diner") {
    const rays = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
    return (
      <>
        <rect x="0" y="0" width="64" height="64" fill={bg} />
        {/* Retro diner sunburst */}
        {rays.map((deg) => (
          <polygon
            key={deg}
            points="32,32 27,-8 37,-8"
            fill={deg % 60 === 0 ? fg : secondary}
            opacity={deg % 60 === 0 ? "0.24" : "0.1"}
            transform={`rotate(${deg + angleOffset} 32 32)`}
          />
        ))}
        {/* Checkered micro-border top & bottom */}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <rect
            key={`t-${i}`}
            x={i * 8}
            y="0"
            width="8"
            height="5"
            fill={i % 2 === 0 ? fg : "#F5F0E6"}
            opacity={i % 2 === 0 ? "0.75" : "0.22"}
          />
        ))}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <rect
            key={`b-${i}`}
            x={i * 8}
            y="59"
            width="8"
            height="5"
            fill={i % 2 === 1 ? fg : "#F5F0E6"}
            opacity={i % 2 === 1 ? "0.75" : "0.22"}
          />
        ))}
        <circle cx="32" cy="32" r="21" fill="none" stroke={fg} strokeWidth="2" opacity="0.65" />
      </>
    );
  }

  if (motif === "comic") {
    return (
      <>
        <rect x="0" y="0" width="64" height="64" fill={bg} />
        {/* Comic starburst rays */}
        <polygon
          points="32,2 39,18 56,12 46,27 62,34 45,40 52,58 36,48 26,62 24,45 6,50 18,35 2,26 20,22 14,6 28,17"
          fill={fg}
          opacity="0.28"
          transform={`rotate(${angleOffset} 32 32)`}
        />
        <polygon
          points="32,8 56,16 56,48 32,56 8,48 8,16"
          fill="none"
          stroke={fg}
          strokeWidth="2.5"
          opacity="0.88"
        />
        <polygon
          points="32,12 51,19 51,45 32,52 13,45 13,19"
          fill="none"
          stroke="#F5F0E6"
          strokeWidth="1"
          opacity="0.26"
        />
        <circle cx="52" cy="12" r="2.2" fill={secondary} opacity="0.85" />
        <circle cx="12" cy="52" r="2" fill={secondary} opacity="0.7" />
      </>
    );
  }

  if (motif === "cinema") {
    return (
      <>
        <rect x="0" y="0" width="64" height="64" fill={bg} />
        {/* Film-frame border strips */}
        <rect x="0" y="0" width="10" height="64" fill={fg} opacity="0.22" />
        <rect x="54" y="0" width="10" height="64" fill={fg} opacity="0.22" />
        {[6, 18, 30, 42, 54].map((y) => (
          <g key={y}>
            <rect x="2.5" y={y} width="5" height="6" rx="1" fill={bg} />
            <rect x="56.5" y={y} width="5" height="6" rx="1" fill={bg} />
          </g>
        ))}
        {/* Ticket inner perforations */}
        <rect
          x="12"
          y="7"
          width="40"
          height="50"
          rx="4"
          fill="none"
          stroke={fg}
          strokeWidth="2"
          opacity="0.78"
        />
        <line
          x1="12"
          y1="15"
          x2="52"
          y2="15"
          stroke={secondary}
          strokeWidth="1.2"
          strokeDasharray="3 2"
          opacity="0.6"
        />
        <line
          x1="12"
          y1="49"
          x2="52"
          y2="49"
          stroke={secondary}
          strokeWidth="1.2"
          strokeDasharray="3 2"
          opacity="0.6"
        />
      </>
    );
  }

  // Default geometric emblem with organic contour arcs.
  return (
    <>
      <rect x="0" y="0" width="64" height="64" fill={bg} />
      <circle cx="14" cy="54" r="30" fill="none" stroke={fg} strokeWidth="1.6" opacity="0.22" />
      <circle cx="14" cy="54" r="42" fill="none" stroke={secondary} strokeWidth="1.2" opacity="0.18" />
      <circle cx="52" cy="10" r="24" fill="none" stroke={fg} strokeWidth="1.5" opacity="0.22" />
      <polygon
        points="20,6 44,6 58,20 58,44 44,58 20,58 6,44 6,20"
        fill="none"
        stroke={fg}
        strokeWidth="2.2"
        opacity="0.82"
      />
      <rect x="30" y="3" width="4" height="4" transform="rotate(45 32 5)" fill={fg} opacity="0.9" />
      <rect x="30" y="57" width="4" height="4" transform="rotate(45 32 59)" fill={fg} opacity="0.9" />
    </>
  );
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
  tags = [],
  accentColor,
  image,
  imageFit,
  size = "md",
  className = "",
}: EntityBadgeProps) {
  const reactId = useId();
  const clipId = `badge-clip-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const imgRef = useRef<HTMLImageElement | null>(null);
  const px = SIZE_PX[size];
  const motif = resolveBadgeMotif(packId ?? category, tags);
  const seedKey = `${packId ?? category ?? "core"}:${name}`;
  const seed = hashString(seedKey);
  const { fg, bg, secondary } = pickBadgeColors(seedKey, accentColor);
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
  const radius = size === "xs" ? 7 : size === "sm" ? 9 : size === "md" ? 13 : 16;
  const fontSize = monogram.length >= 2 ? 21 : 24;

  return (
    <div
      aria-hidden={!showImage}
      className={`relative shrink-0 select-none overflow-hidden ring-1 ring-inset ring-white/15 ${className}`}
      style={{
        width: px,
        height: px,
        borderRadius: radius,
        backgroundColor: bg,
        boxShadow: "0 3px 0 #090807, inset 0 1px 0 rgba(255,255,255,0.16)",
      }}
    >
      {/* Deterministic SVG Emblem Crest renders immediately as zero-shift placeholder/fallback */}
      <svg
        width={px}
        height={px}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="block h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width="64" height="64" rx="12" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <MotifArtwork
            motif={motif}
            fg={fg}
            bg={bg}
            secondary={secondary}
            seed={seed}
          />
          {/* Subtle top sheen for physical enamel/foil card look */}
          <rect
            x="0"
            y="0"
            width="64"
            height="30"
            fill="#FFFFFF"
            opacity="0.06"
          />
          {/* Dark halo backing so monogram stays ultra-legible */}
          <text
            x="32"
            y="34"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#090807"
            fillOpacity="0.65"
            fontFamily="'Bricolage Grotesque', sans-serif"
            fontWeight="800"
            fontSize={fontSize}
            letterSpacing="-0.04em"
            transform="translate(0, 1.5)"
          >
            {monogram}
          </text>
          <text
            x="32"
            y="34"
            textAnchor="middle"
            dominantBaseline="central"
            fill="#F5F0E6"
            fontFamily="'Bricolage Grotesque', sans-serif"
            fontWeight="800"
            fontSize={fontSize}
            letterSpacing="-0.04em"
          >
            {monogram}
          </text>
        </g>
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="11"
          fill="none"
          stroke={fg}
          strokeOpacity="0.45"
          strokeWidth="2"
        />
      </svg>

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
          className={`absolute inset-0 h-full w-full transition-opacity duration-200 ${resolveFitClasses(resolvedFit)} ${
            imgLoaded ? "opacity-100" : "opacity-0"
          }`}
          style={{ borderRadius: radius }}
        />
      )}

      {showImage && imgLoaded && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/15"
          style={{ borderRadius: radius }}
        />
      )}
    </div>
  );
}
