import { useEffect, useRef, type RefObject } from "react";

// >>> TYPES
interface DriftParticle {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  color: string;
  phase: number;
  speedX: number;
  speedY: number;
}

export interface HeroParticleFieldProps {
  containerRef: RefObject<HTMLElement | null>;
}

// >>> CONSTANTS
const PALETTE = [
  "#f4f0e6",
  "#f4f0e6",
  "#f4f0e6",
  "#f4f0e6",
  "#a8a095",
  "#f2c230",
  "#ec5926",
] as const;

const DESKTOP_COUNT = 150;
const MOBILE_COUNT = 55;
const MOBILE_BREAKPOINT_PX = 800;
const CURSOR_RADIUS_PX = 120;

// >>> HELPERS
function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function buildParticles(width: number, height: number): DriftParticle[] {
  const count = width < MOBILE_BREAKPOINT_PX ? MOBILE_COUNT : DESKTOP_COUNT;
  const out: DriftParticle[] = [];
  for (let i = 0; i < count; i += 1) {
    // Deterministic pseudo-random distribution using golden-angle hashing so resizing feels calm.
    const seedA = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    const seedB = Math.sin(i * 93.9898 + 19.133) * 28341.2137;
    const seedC = Math.sin(i * 45.164 + 63.726) * 19421.7711;
    const u = seedA - Math.floor(seedA);
    const v = seedB - Math.floor(seedB);
    const w = seedC - Math.floor(seedC);
    const homeX = u * width;
    const homeY = v * height;
    const color = PALETTE[i % PALETTE.length] ?? "#f4f0e6";
    const isAccent = color !== "#f4f0e6" && color !== "#a8a095";
    out.push({
      homeX,
      homeY,
      x: homeX,
      y: homeY,
      vx: 0,
      vy: 0,
      size: 1.8 + w * 1.9,
      alpha: isAccent ? 0.22 + w * 0.16 : 0.1 + w * 0.18,
      color,
      phase: w * Math.PI * 2,
      speedX: 600 + (i % 7) * 140,
      speedY: 750 + (i % 5) * 180,
    });
  }
  return out;
}

// >>> COMPONENT
export function HeroParticleField({ containerRef }: HeroParticleFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (canvas === null || container === null) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return;
    }

    const mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let reduced = prefersReducedMotion();
    let inView = true;
    let tabVisible = document.visibilityState === "visible";
    let width = Math.max(1, container.clientWidth);
    let height = Math.max(1, container.clientHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let particles = buildParticles(width, height);
    let pointerX = -9999;
    let pointerY = -9999;
    let rafId: number | null = null;

    const syncSize = () => {
      width = Math.max(1, container.clientWidth);
      height = Math.max(1, container.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
      particles = buildParticles(width, height);
    };

    const drawStatic = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.fillRect(p.homeX, p.homeY, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    };

    const stepFrame = (timestamp: number) => {
      rafId = null;
      if (reduced || !inView || !tabVisible) {
        return;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        const targetX = p.homeX + Math.sin(timestamp / p.speedX + p.phase) * 14;
        const targetY = p.homeY + Math.cos(timestamp / p.speedY + p.phase) * 12;

        p.vx = (p.vx + (targetX - p.x) * 0.012) * 0.88;
        p.vy = (p.vy + (targetY - p.y) * 0.012) * 0.88;

        const dx = p.x - pointerX;
        const dy = p.y - pointerY;
        const dist = Math.hypot(dx, dy);
        if (dist < CURSOR_RADIUS_PX && dist > 0) {
          const force = ((CURSOR_RADIUS_PX - dist) / dist) * 0.11;
          p.vx += dx * force;
          p.vy += dy * force;
        }

        p.x += p.vx;
        p.y += p.vy;

        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(stepFrame);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const syncLoop = () => {
      if (reduced) {
        stopLoop();
        drawStatic();
        return;
      }
      if (inView && tabVisible) {
        if (rafId === null) {
          rafId = window.requestAnimationFrame(stepFrame);
        }
      } else {
        stopLoop();
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      pointerX = event.clientX - rect.left;
      pointerY = event.clientY - rect.top;
    };

    const handlePointerLeave = () => {
      pointerX = -9999;
      pointerY = -9999;
    };

    const handleVisibility = () => {
      tabVisible = document.visibilityState === "visible";
      syncLoop();
    };

    const handleMotionChange = (event: MediaQueryListEvent) => {
      reduced = event.matches;
      syncLoop();
    };

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            syncSize();
            if (reduced) {
              drawStatic();
            }
          })
        : null;

    const intersectionObserver =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (entry !== undefined) {
                inView = entry.isIntersecting;
                syncLoop();
              }
            },
            { threshold: 0 },
          )
        : null;

    syncSize();
    syncLoop();

    container.addEventListener("pointermove", handlePointerMove, { passive: true });
    container.addEventListener("pointerleave", handlePointerLeave);
    document.addEventListener("visibilitychange", handleVisibility);
    mediaQuery?.addEventListener("change", handleMotionChange);
    resizeObserver?.observe(container);
    intersectionObserver?.observe(container);

    return () => {
      stopLoop();
      container.removeEventListener("pointermove", handlePointerMove);
      container.removeEventListener("pointerleave", handlePointerLeave);
      document.removeEventListener("visibilitychange", handleVisibility);
      mediaQuery?.removeEventListener("change", handleMotionChange);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
    };
  }, [containerRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
