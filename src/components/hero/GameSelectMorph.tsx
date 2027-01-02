import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { GameModeKey } from "../../lib/modes.ts";
import "./GameSelectMorph.css";

// >>> COLORS & GAME DEFINITIONS (PORTED FROM REFERENCE HTML)
const Y = "#f2c230";
const G = "#3fbf7f";
const R = "#e5484d";
const B = "#5bb8f5";
const P = "#a855f7";
const C = "#f4f0e6";
const M = "#77716a";
const S = "#c9d1de";
const Z = "#d98a1c";
const O = "#f29a3c";

interface GameDef {
  readonly key: GameModeKey;
  readonly name: string;
  readonly description: string;
  readonly color: string;
  readonly draw: (g: CanvasRenderingContext2D) => void;
}

function drawRoundedRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, 8);
  g.fill();
}

function drawOutlineRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  g.strokeStyle = color;
  g.lineWidth = 7;
  g.strokeRect(x, y, w, h);
}

function drawCenteredText(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  g.fillStyle = color;
  g.font = `800 ${size}px "Bricolage Grotesque", sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, x, y);
}

function withTilt(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  fn: () => void,
): void {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  fn();
  g.restore();
}

const GAMES: readonly GameDef[] = [
  {
    key: "tier_list_classic",
    name: "Blind Tier List",
    description: "Sort blind draws from S to F.",
    color: R,
    draw: (g) => {
      const tiers = ["S", "A", "B", "C"] as const;
      const colors = [R, O, Y, G] as const;
      const counts = [2, 3, 4, 1] as const;
      tiers.forEach((letter, i) => {
        const y = 50 + i * 90;
        drawRoundedRect(g, 40, y, 74, 74, colors[i] ?? R);
        drawCenteredText(g, letter, 77, y + 39, 54, "#000");
        const rowCount = counts[i] ?? 0;
        for (let j = 0; j < rowCount; j += 1) {
          drawRoundedRect(g, 134 + j * 112, y + 14, 96, 46, j % 2 === 1 ? M : C);
        }
      });
    },
  },
  {
    key: "top_10",
    name: "Blind Top 10",
    description: "Call your #1 before seeing #10.",
    color: Y,
    draw: (g) => {
      const topColors = [Y, S, Z] as const;
      for (let i = 0; i < 10; i += 1) {
        const y = 20 + i * 41;
        drawCenteredText(g, String(i + 1), 120, y + 16, 34, C);
        drawRoundedRect(g, 160, y, 380 - i * 28, 30, topColors[i] ?? M);
      }
    },
  },
  {
    key: "keep_cut",
    name: "Keep 5 / Cut 5",
    description: "Five stay forever. Five are gone.",
    color: G,
    draw: (g) => {
      withTilt(g, 180, 220, -0.12, () => {
        drawRoundedRect(g, -100, -145, 200, 290, C);
        drawCenteredText(g, "KEEP", 0, 0, 68, "#14804a");
      });
      withTilt(g, 420, 230, 0.14, () => {
        drawOutlineRect(g, -100, -145, 200, 290, R);
        drawCenteredText(g, "CUT", 0, 0, 72, R);
      });
    },
  },
  {
    key: "tier_list_capped",
    name: "Capped Tier List",
    description: "Fixed slots force brutal calls.",
    color: O,
    draw: (g) => {
      const tiers = ["S", "A", "B"] as const;
      const colors = [R, O, Y] as const;
      tiers.forEach((letter, i) => {
        const y = 80 + i * 105;
        drawRoundedRect(g, 50, y, 80, 80, colors[i] ?? R);
        drawCenteredText(g, letter, 90, y + 42, 56, "#000");
        for (let j = 0; j <= i; j += 1) {
          if (j > 0) {
            drawOutlineRect(g, 160 + j * 125, y + 6, 100, 68, Z);
          } else {
            drawRoundedRect(g, 160 + j * 125, y + 3, 106, 74, C);
          }
        }
      });
    },
  },
  {
    key: "top_5",
    name: "Blind Top 5",
    description: "Rank five cards in five flips.",
    color: Y,
    draw: (g) => {
      const bars: readonly [number, number, string, string][] = [
        [70, 90, "4", M],
        [165, 180, "2", S],
        [260, 240, "1", Y],
        [355, 140, "3", Z],
        [450, 60, "5", M],
      ];
      for (const [bx, h, label, color] of bars) {
        drawRoundedRect(g, bx, 420 - h, 85, h, color);
        drawCenteredText(g, label, bx + 42, 448 - h, 44, "#000");
      }
      withTilt(g, 302, 100, -0.08, () => {
        drawRoundedRect(g, -40, -58, 80, 116, C);
        drawCenteredText(g, "?", 0, 4, 70, "#000");
      });
    },
  },
  {
    key: "attack_defend",
    name: "Attack vs. Defend",
    description: "Pick who protects you and who attacks.",
    color: B,
    draw: (g) => {
      for (let i = 0; i < 5; i += 1) {
        const shift = (i % 2) * 40;
        drawRoundedRect(g, 30, 70 + i * 68, 190 - shift, 34, G);
        drawRoundedRect(g, 380 + shift, 70 + i * 68, 190 - shift, 34, R);
      }
      drawCenteredText(g, "VS", 300, 225, 90, C);
    },
  },
  {
    key: "auction",
    name: "Blind $20 Auction",
    description: "Bid blind with twenty crisp dollars.",
    color: Y,
    draw: (g) => {
      g.strokeStyle = Y;
      g.lineWidth = 22;
      g.setLineDash([34, 16]);
      g.beginPath();
      g.arc(300, 220, 180, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      drawCenteredText(g, "$20", 300, 230, 150, C);
    },
  },
  {
    key: "briefcase",
    name: "Pick A Case",
    description: "Crack one blind vault per round.",
    color: B,
    draw: (g) => {
      for (let i = 0; i < 3; i += 1) {
        const x = 40 + i * 180;
        const y = i === 1 ? 220 : 250;
        const color = i === 1 ? B : M;
        drawOutlineRect(g, x + 50, y - 35, 60, 35, color);
        drawRoundedRect(g, x, y, 160, 130, color);
        drawCenteredText(g, `0${i + 1}`, x + 80, y + 68, 58, "#000");
      }
      withTilt(g, 300, 130, 0.07, () => {
        drawRoundedRect(g, -45, -65, 90, 130, C);
        drawCenteredText(g, "?", 0, 4, 80, "#000");
      });
    },
  },
  {
    key: "budget",
    name: "Budget Builder",
    description: "Build across tiers on fifteen dollars.",
    color: P,
    draw: (g) => {
      const cols: readonly [string, number][] = [
        [Y, 300],
        [P, 240],
        [B, 180],
        [G, 125],
      ];
      cols.forEach(([color, h], i) => {
        const x = 90 + i * 115;
        drawRoundedRect(g, x, 420 - h, 90, h, color);
        drawCenteredText(g, `$${5 - i}`, x + 45, 455 - h, 40, "#000");
      });
    },
  },
];

// >>> PARTICLE TYPES & SAMPLER
type SamplePoint = readonly [number, number, string];

interface MorphParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  c: string;
  a: number;
}

const DESKTOP_PARTICLES = 4200;
const MOBILE_PARTICLES = 1800;
const MOBILE_BREAKPOINT_PX = 800;
const AUTO_CYCLE_MS = 3600;

function sampleShape(draw: (g: CanvasRenderingContext2D) => void): SamplePoint[] {
  const offscreen = document.createElement("canvas");
  offscreen.width = 600;
  offscreen.height = 440;
  const g = offscreen.getContext("2d", { willReadFrequently: true });
  if (g === null) {
    return [];
  }
  draw(g);
  const data = g.getImageData(0, 0, 600, 440).data;
  const out: SamplePoint[] = [];
  for (let y = 2; y < 440; y += 5) {
    for (let x = 2; x < 600; x += 5) {
      const idx = (y * 600 + x) * 4;
      const r = data[idx] ?? 0;
      const gr = data[idx + 1] ?? 0;
      const b = data[idx + 2] ?? 0;
      const a = data[idx + 3] ?? 0;
      if (a > 140 && r + gr + b > 100) {
        out.push([x, y, `rgb(${r},${gr},${b})`]);
      }
    }
  }
  // Fisher-Yates shuffle for smooth spatial morphing between shapes.
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    const swap = out[j];
    if (tmp !== undefined && swap !== undefined) {
      out[i] = swap;
      out[j] = tmp;
    }
  }
  return out;
}

function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function createParticlePool(count: number): MorphParticle[] {
  return Array.from({ length: count }, () => ({
    x: Math.random() * 600,
    y: Math.random() * 440,
    vx: 0,
    vy: 0,
    tx: 300,
    ty: 220,
    c: GAMES[0]?.color ?? R,
    a: 0.25,
  }));
}

// >>> COMPONENT
export interface GameSelectMorphProps {
  onPlayMode: (mode: GameModeKey) => void;
}

export function GameSelectMorph({ onPlayMode }: GameSelectMorphProps) {
  const [activeIndex, setActiveIndex] = useState<number>(0);

  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeIndexRef = useRef<number>(0);
  const autoCycleRef = useRef<boolean>(!readReducedMotion());
  const applyShapeRef = useRef<(idx: number) => void>(() => {});
  const burstRef = useRef<() => void>(() => {});

  const selectGame = useCallback((idx: number, userTriggered: boolean) => {
    if (userTriggered) {
      autoCycleRef.current = false;
    }
    if (activeIndexRef.current !== idx || userTriggered) {
      activeIndexRef.current = idx;
      setActiveIndex(idx);
      applyShapeRef.current(idx);
    }
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    const canvas = canvasRef.current;
    if (section === null || canvas === null) {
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
    let reduced = readReducedMotion();
    let inView = false;
    let tabVisible = document.visibilityState === "visible";
    let disposed = false;
    let shapes: SamplePoint[][] | null = null;

    const targetCount = () =>
      window.innerWidth < MOBILE_BREAKPOINT_PX ? MOBILE_PARTICLES : DESKTOP_PARTICLES;
    let particles: MorphParticle[] = createParticlePool(targetCount());

    let scale = 1;
    let ox = 0;
    let oy = 0;
    let dpr = 1;
    let mx = -999;
    let my = -999;
    let rafId: number | null = null;
    let cycleTimer: number | null = null;

    const assignTargets = (idx: number) => {
      if (shapes === null) {
        return;
      }
      const shape = shapes[idx] ?? [];
      const fallbackColor = GAMES[idx]?.color ?? R;
      const step =
        particles.length < shape.length && particles.length > 0
          ? shape.length / particles.length
          : 1;

      for (let n = 0; n < particles.length; n += 1) {
        const q = particles[n];
        if (q === undefined) continue;
        const pointIndex = step > 1 ? Math.floor(n * step) : n;
        const pt = shape[pointIndex];
        if (pt !== undefined) {
          q.tx = pt[0];
          q.ty = pt[1];
          q.c = pt[2];
          q.a = 1;
        } else {
          q.tx = Math.random() * 900 - 150;
          q.ty = Math.random() * 700 - 120;
          q.c = fallbackColor;
          q.a = 0.25;
        }
      }
    };

    const drawFrame = (timestamp: number, snapOnly: boolean) => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelW = Math.round(canvas.clientWidth * dpr);
      const pixelH = Math.round(canvas.clientHeight * dpr);
      if (pixelW <= 0 || pixelH <= 0) {
        return;
      }
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
      scale = Math.min(pixelW / 640, pixelH / 590);
      ox = (pixelW - 600 * scale) / 2;
      oy = (pixelH - 560 * scale) / 2;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, pixelW, pixelH);
      ctx.setTransform(scale, 0, 0, scale, ox, oy);

      for (let n = 0; n < particles.length; n += 1) {
        const q = particles[n];
        if (q === undefined) continue;

        if (snapOnly || reduced) {
          q.x = q.tx;
          q.y = q.ty;
        } else {
          q.vx = (q.vx + (q.tx + Math.sin(timestamp / 600 + n) * 1.8 - q.x) * 0.012) * 0.87;
          q.vy = (q.vy + (q.ty + Math.cos(timestamp / 800 + n) * 1.8 - q.y) * 0.012) * 0.87;
          const dx = q.x - mx;
          const dy = q.y - my;
          const dist = Math.hypot(dx, dy);
          if (dist < 75 && dist > 0) {
            const force = ((75 - dist) / dist) * 0.09;
            q.vx += dx * force;
            q.vy += dy * force;
          }
          q.x += q.vx;
          q.y += q.vy;
        }

        ctx.fillStyle = q.c;
        ctx.globalAlpha = q.a;
        ctx.fillRect(q.x, q.y, 3.6, 3.6);

        if (q.a === 1) {
          const ry = 450 + (450 - q.y) * 0.28;
          ctx.globalAlpha = 0.14;
          const rippleX = snapOnly || reduced ? 0 : Math.sin(ry / 6 + timestamp / 350) * 6;
          ctx.fillRect(q.x + rippleX, ry, 5, 2);
        }
      }
      ctx.globalAlpha = 1;
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const stopCycle = () => {
      if (cycleTimer !== null) {
        window.clearInterval(cycleTimer);
        cycleTimer = null;
      }
    };

    const tick = (timestamp: number) => {
      rafId = null;
      if (disposed || reduced || !inView || !tabVisible || shapes === null) {
        return;
      }
      drawFrame(timestamp, false);
      rafId = window.requestAnimationFrame(tick);
    };

    const syncExecution = () => {
      if (disposed || shapes === null) {
        return;
      }
      if (reduced) {
        stopLoop();
        stopCycle();
        drawFrame(0, true);
        return;
      }
      if (inView && tabVisible) {
        if (rafId === null) {
          rafId = window.requestAnimationFrame(tick);
        }
        if (cycleTimer === null) {
          cycleTimer = window.setInterval(() => {
            if (autoCycleRef.current && inView && tabVisible && !reduced) {
              const next = (activeIndexRef.current + 1) % GAMES.length;
              activeIndexRef.current = next;
              setActiveIndex(next);
              assignTargets(next);
            }
          }, AUTO_CYCLE_MS);
        }
      } else {
        stopLoop();
        stopCycle();
      }
    };

    applyShapeRef.current = (idx: number) => {
      assignTargets(idx);
      if (reduced && shapes !== null) {
        drawFrame(0, true);
      }
    };

    burstRef.current = () => {
      if (reduced) {
        return;
      }
      for (const q of particles) {
        q.vx += (q.x - 300) * 0.09;
        q.vy += (q.y - 220) * 0.09;
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      mx = (event.offsetX * dpr - ox) / scale;
      my = (event.offsetY * dpr - oy) / scale;
    };

    const handlePointerLeave = () => {
      mx = -999;
      my = -999;
    };

    const handleVisibility = () => {
      tabVisible = document.visibilityState === "visible";
      syncExecution();
    };

    const handleMotionChange = (event: MediaQueryListEvent) => {
      reduced = event.matches;
      autoCycleRef.current = !reduced;
      syncExecution();
    };

    const handleResize = () => {
      const desired = targetCount();
      if (particles.length !== desired) {
        particles = createParticlePool(desired);
        assignTargets(activeIndexRef.current);
      }
      if (reduced && shapes !== null) {
        drawFrame(0, true);
      }
    };

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0];
              if (entry !== undefined) {
                inView = entry.isIntersecting;
                syncExecution();
              }
            },
            { threshold: 0.02 },
          )
        : null;

    if (observer !== null) {
      observer.observe(section);
    } else {
      inView = true;
    }

    canvas.addEventListener("pointermove", handlePointerMove, { passive: true });
    canvas.addEventListener("pointerleave", handlePointerLeave);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("resize", handleResize);
    mediaQuery?.addEventListener("change", handleMotionChange);

    const fontLoad =
      typeof document.fonts?.load === "function"
        ? document.fonts.load('800 50px "Bricolage Grotesque"')
        : Promise.resolve([]);

    void fontLoad
      .catch(() => [])
      .finally(() => {
        if (disposed) {
          return;
        }
        shapes = GAMES.map((game) => sampleShape(game.draw));
        assignTargets(activeIndexRef.current);
        drawFrame(0, true);
        syncExecution();
      });

    return () => {
      disposed = true;
      stopLoop();
      stopCycle();
      observer?.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerleave", handlePointerLeave);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("resize", handleResize);
      mediaQuery?.removeEventListener("change", handleMotionChange);
    };
  }, []);

  const currentGame = GAMES[activeIndex] ?? GAMES[0];

  return (
    <section
      ref={sectionRef}
      aria-label="Choose a game"
      className="gsm-section"
    >
      <div className="gsm-grid">
        <nav aria-label="Game modes" className="gsm-nav">
          <h2 className="gsm-heading">Choose a game. Commit first, argue later.</h2>
          {GAMES.map((game, i) => {
            const active = i === activeIndex;
            return (
              <button
                key={game.key}
                type="button"
                aria-pressed={active}
                onPointerEnter={() => selectGame(i, true)}
                onFocus={() => selectGame(i, true)}
                onClick={() => selectGame(i, true)}
                className={active ? "gsm-item gsm-item--active" : "gsm-item"}
              >
                {game.name}
                <small className="gsm-item-desc">{game.description}</small>
              </button>
            );
          })}
        </nav>

        <div
          className="gsm-stage"
          style={{ "--gsm-c": currentGame?.color ?? R } as CSSProperties}
        >
          <canvas ref={canvasRef} aria-hidden="true" className="gsm-canvas" />
          {currentGame !== undefined && (
            <button
              type="button"
              onClick={() => {
                burstRef.current();
                onPlayMode(currentGame.key);
              }}
              className="gsm-play-btn"
            >
              Play {currentGame.name}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
