import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { GameModeKey } from "../../lib/modes.ts";
import { FlagshipPosterArt } from "./FlagshipPosterArt.tsx";
import "./GameSelectDemos.css";

// >>> VERIFIED REAL CARD IMAGES (INDIAN STREET FOOD, UNIQUE ON DISK)
interface DemoCardAsset {
  readonly name: string;
  readonly image: string;
}

const DEMO_CARDS: readonly DemoCardAsset[] = [
  { name: "Pani Puri", image: "/cards/indian-street-food/pani-puri.webp" },
  { name: "Vada Pav", image: "/cards/indian-street-food/vada-pav.webp" },
  { name: "Pav Bhaji", image: "/cards/indian-street-food/pav-bhaji.webp" },
  { name: "Samosa Chaat", image: "/cards/indian-street-food/samosa-chaat.webp" },
  { name: "Dabeli", image: "/cards/indian-street-food/dabeli.webp" },
  { name: "Chole Kulche", image: "/cards/indian-street-food/chole-kulche.webp" },
  { name: "Kulhad Chai", image: "/cards/indian-street-food/kulhad-chai.webp" },
  { name: "Mysore Dosa", image: "/cards/indian-street-food/mysore-masala-dosa.webp" },
  { name: "Jhalmuri", image: "/cards/indian-street-food/jhalmuri.webp" },
  { name: "Litti Chokha", image: "/cards/indian-street-food/litti-chokha.webp" },
  { name: "Dahi Bhalla", image: "/cards/indian-street-food/dahi-bhalla.webp" },
  { name: "Misal Pav", image: "/cards/indian-street-food/misal-pav.webp" },
] as const;

// >>> TYPES
type BoxKind = "s" | "l" | "o" | "t" | "k";

interface DemoBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly text: string;
  readonly kind: BoxKind;
  readonly bg?: string;
}

interface DemoMove {
  readonly x: number;
  readonly y: number;
  readonly update?: readonly [boxIndex: number, nextText: string];
}

interface DemoGameDef {
  readonly key: GameModeKey;
  readonly name: string;
  readonly family: 0 | 1 | 2;
  readonly color: string;
  readonly iconPath: string;
  readonly hook: string;
  readonly fact: string;
  readonly rules: readonly [string, string, string];
  readonly cardWidth: number;
  readonly cardHeight: number;
  readonly boxes: readonly DemoBox[];
  readonly moves: readonly DemoMove[];
}

interface ActiveCardState {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly flipped: boolean;
  readonly name: string;
  readonly image: string;
}

interface BurstDot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  c: string;
}

// >>> CONSTANTS
interface FamilyMeta {
  readonly name: string;
  readonly hint: string;
  readonly accent: string;
  readonly count: number;
}

const FAMILIES: readonly FamilyMeta[] = [
  { name: "Rank them", hint: "Order blind draws", accent: "#f2c230", count: 4 },
  { name: "Pick a side", hint: "Split 10 cards 5 / 5", accent: "#5ccf5c", count: 2 },
  { name: "Spend or gamble", hint: "Budget, bid, or swap", accent: "#a855f7", count: 3 },
] as const;
const DECK_X = 460;
const DECK_Y = 294;
const DECK_W = 118;
const DECK_H = 86;
const REVEAL_Y = 152;
const TIER_COLORS = ["#ff5d5d", "#ff9a3d", "#ffd23d", "#5fd66b", "#43c5e0", "#8b7bff"] as const;
const TIER_LABELS = ["S", "A", "B", "C", "D", "F"] as const;
const CAPPED_SEATS_12 = [1, 2, 3, 3, 2, 1] as const;

function makeRows(
  count: number,
  x: number,
  y: number,
  dy: number,
  w: number,
  h: number,
  labelFn: (i: number) => string,
  kind: BoxKind = "s",
  colorFn?: (i: number) => string,
): DemoBox[] {
  return Array.from({ length: count }, (_, i) => ({
    x,
    y: y + i * dy,
    w,
    h,
    text: labelFn(i),
    kind,
    ...(colorFn !== undefined ? { bg: colorFn(i) } : {}),
  }));
}

// >>> ALL 9 GAMES (VERIFIED AGAINST docs/SPEC.md AND src/engine/*)
const DEMO_GAMES: readonly DemoGameDef[] = [
  {
    key: "top_5",
    name: "Blind Top 5",
    family: 0,
    color: "#f2c230",
    iconPath: "M6 22h15v16H6zM23 8h15v30H23zM40 27h15v11H40z",
    hook: "Five flips, one podium.",
    fact: "5 cards, the quickest game",
    rules: [
      "Flip one card. The rest stay hidden.",
      "Give it a place from 1st to 5th. It cannot move.",
      "On the last card, tap the only open spot left.",
    ],
    cardWidth: 116,
    cardHeight: 38,
    boxes: [
      { x: 36, y: 192, w: 120, h: 120, text: "2", kind: "l" },
      { x: 164, y: 142, w: 120, h: 170, text: "1", kind: "l" },
      { x: 292, y: 242, w: 120, h: 70, text: "3", kind: "l" },
      { x: 36, y: 342, w: 182, h: 46, text: "4", kind: "s" },
      { x: 228, y: 342, w: 182, h: 46, text: "5", kind: "s" },
    ],
    moves: [
      { x: 294, y: 196 },
      { x: 166, y: 96 },
      { x: 74, y: 346 },
      { x: 38, y: 146 },
      { x: 266, y: 346 },
    ],
  },
  {
    key: "top_10",
    name: "Blind Top 10",
    family: 0,
    color: "#35c5b5",
    iconPath: "M4 2h52v3H4zM4 9h46v3H4zM4 16h40v3H4zM4 23h34v3H4zM4 30h28v3H4z",
    hook: "Call your #1 before you see #10.",
    fact: "10 cards, a ladder from 1 to 10",
    rules: [
      "Flip one card.",
      "Pick its rank. That rung is taken for good.",
      "On the last card, only one open rank is left.",
    ],
    cardWidth: 126,
    cardHeight: 30,
    boxes: makeRows(10, 36, 10, 40, 396, 36, (i) => `#${i + 1}`, "s"),
    moves: [
      { x: 164, y: 133 },
      { x: 164, y: 13 },
      { x: 164, y: 293 },
      { x: 164, y: 213 },
    ],
  },
  {
    key: "tier_list_classic",
    name: "Blind Tier List",
    family: 0,
    color: "#e5484d",
    iconPath: "M2 4h10v8H2zM15 4h42v8H15zM2 16h10v8H2zM15 16h30v8H15zM2 28h10v8H2zM15 28h16v8H15z",
    hook: "Grade everything from S to F.",
    fact: "12 or 15 cards, tiers hold any number",
    rules: [
      "Flip one card.",
      "Drop it into a tier from S to F. It locks there.",
      "When the deck ends, compare tier lists and argue.",
    ],
    cardWidth: 118,
    cardHeight: 38,
    boxes: makeRows(
      6,
      24,
      20,
      64,
      54,
      54,
      (i) => TIER_LABELS[i] ?? "F",
      "l",
      (i) => TIER_COLORS[i] ?? "#8b7bff",
    ),
    moves: [
      { x: 92, y: 28 },
      { x: 92, y: 156 },
      { x: 92, y: 92 },
      { x: 218, y: 28 },
      { x: 92, y: 284 },
    ],
  },
  {
    key: "tier_list_capped",
    name: "Capped Tier List",
    family: 0,
    color: "#f29a3c",
    iconPath:
      "M2 4h10v8H2zM15 4h9v8h-9zM2 16h10v8H2zM15 16h9v8h-9zM27 16h9v8h-9zM2 28h10v8H2zM15 28h9v8h-9zM27 28h9v8h-9zM39 28h9v8h-9z",
    hook: "A tier list where seats run out.",
    fact: "12 or 15 cards, fixed seats per tier",
    rules: [
      "Flip one card.",
      "Seat it. A full tier shows FULL and is closed.",
      "A great late card may be forced down.",
    ],
    cardWidth: 108,
    cardHeight: 38,
    boxes: (() => {
      const out: DemoBox[] = makeRows(
        6,
        20,
        20,
        64,
        52,
        54,
        (i) => TIER_LABELS[i] ?? "F",
        "l",
        (i) => TIER_COLORS[i] ?? "#8b7bff",
      );
      CAPPED_SEATS_12.forEach((seatCount, rowIdx) => {
        for (let s = 0; s < seatCount; s += 1) {
          out.push({
            x: 84 + s * 120,
            y: 25 + rowIdx * 64,
            w: 114,
            h: 44,
            text: "",
            kind: "s",
          });
        }
      });
      return out;
    })(),
    moves: [
      { x: 87, y: 28 },
      { x: 87, y: 92 },
      { x: 87, y: 156 },
      { x: 207, y: 92 },
      { x: 87, y: 220 },
    ],
  },
  {
    key: "keep_cut",
    name: "Keep 5 / Cut 5",
    family: 1,
    color: "#5ccf5c",
    iconPath: "M8 4h18v30H8zM36 8h18v30H36z",
    hook: "Five stay forever. Five are gone.",
    fact: "10 cards, 2 piles",
    rules: [
      "Flip one card.",
      "Keep it or cut it. No swapping later.",
      "Once one pile hits five, every card left is forced into the other.",
    ],
    cardWidth: 136,
    cardHeight: 38,
    boxes: [
      { x: 28, y: 16, w: 184, h: 44, text: "KEEP", kind: "l" },
      { x: 236, y: 16, w: 184, h: 44, text: "CUT", kind: "l" },
      ...makeRows(5, 42, 74, 66, 156, 48, () => "", "s"),
      ...makeRows(5, 250, 74, 66, 156, 48, () => "", "s"),
    ],
    moves: [
      { x: 52, y: 79 },
      { x: 260, y: 79 },
      { x: 260, y: 145 },
      { x: 52, y: 145 },
      { x: 260, y: 211 },
    ],
  },
  {
    key: "attack_defend",
    name: "Attack vs. Defend",
    family: 1,
    color: "#5b9cf5",
    iconPath: "M3 6l18 5v14l-9 10-9-10zM40 4h6l12 26-5 4z",
    hook: "Who guards you, and who comes for you?",
    fact: "10 cards, 5 defend vs 5 attack",
    rules: [
      "Flip one card.",
      "Make it your defender or your attacker.",
      "Five defend you, five attack you. Once one side fills, the rest are forced.",
    ],
    cardWidth: 136,
    cardHeight: 38,
    boxes: [
      { x: 24, y: 16, w: 158, h: 36, text: "DEFEND", kind: "l", bg: "#22c55e" },
      { x: 274, y: 16, w: 158, h: 36, text: "ATTACK", kind: "l", bg: "#e5484d" },
      { x: 194, y: 178, w: 68, h: 68, text: "YOU", kind: "o" },
      ...makeRows(5, 24, 66, 66, 158, 46, () => "", "s"),
      ...makeRows(5, 274, 66, 66, 158, 46, () => "", "s"),
    ],
    moves: [
      { x: 35, y: 70 },
      { x: 285, y: 70 },
      { x: 35, y: 202 },
      { x: 285, y: 268 },
      { x: 35, y: 136 },
    ],
  },
  {
    key: "auction",
    name: "Blind $20 Auction",
    family: 2,
    color: "#ec4f8b",
    iconPath:
      "M30 2a18 18 0 100 36 18 18 0 100-36zm0 9a9 9 0 110 18 9 9 0 110-18z",
    hook: "Bid on a card without knowing what is next.",
    fact: "$20 each, 2 bidders, open or sealed",
    rules: [
      "A card goes up for sale. Opener starts at $1 or more.",
      "Raise or fold in open bids (or submit secret bids). Highest wins.",
      "Always keep $1 per open slot. Once one roster fills, the rest cost $1 each.",
    ],
    cardWidth: 132,
    cardHeight: 38,
    boxes: [
      { x: 148, y: 28, w: 152, h: 152, text: "$20", kind: "o" },
      { x: 24, y: 208, w: 188, h: 44, text: "You: $20", kind: "t" },
      { x: 240, y: 208, w: 188, h: 44, text: "Rival: $20", kind: "t" },
    ],
    moves: [
      { x: 52, y: 266, update: [1, "You: $13"] },
      { x: 268, y: 266, update: [2, "Rival: $11"] },
      { x: 52, y: 318, update: [1, "You: $8"] },
    ],
  },
  {
    key: "budget",
    name: "Budget Builder",
    family: 2,
    color: "#a855f7",
    iconPath: "M4 4h11v34H4zM18 13h11v25H18zM32 21h11v17H32zM46 28h11v10H46z",
    hook: "Build your best set on $15.",
    fact: "4 levels, 5 options ($1 to $5), $15 wallet",
    rules: [
      "Each level hides five options priced from $1 to $5.",
      "Buy one per level. Always keep $1 for each level left.",
      "Four picks lock your build. Total spend stays within your wallet.",
    ],
    cardWidth: 126,
    cardHeight: 38,
    boxes: [
      ...makeRows(5, 24, 24, 72, 62, 54, (i) => `$${5 - i}`, "l"),
      ...makeRows(5, 98, 28, 72, 136, 46, () => "", "s"),
      { x: 258, y: 170, w: 176, h: 54, text: "Wallet: $15", kind: "t" },
    ],
    moves: [
      { x: 103, y: 32, update: [10, "Wallet: $10"] },
      { x: 103, y: 176, update: [10, "Wallet: $7"] },
      { x: 103, y: 248, update: [10, "Wallet: $5"] },
      { x: 103, y: 104, update: [10, "Wallet: $1"] },
    ],
  },
  {
    key: "briefcase",
    name: "Pick A Case",
    family: 2,
    color: "#c9d1de",
    iconPath: "M22 5h16v8h-4V9h-8v4h-4zM8 13h44v25H8z",
    hook: "Trust your case, or swap it?",
    fact: "6 cases per round, 1 swap",
    rules: [
      "Six closed cases each hide a card.",
      "Open one. Lock it, or swap into another closed case once.",
      "A swap opens and locks the new case immediately.",
    ],
    cardWidth: 112,
    cardHeight: 38,
    boxes: [
      ...Array.from({ length: 6 }, (_, i) => ({
        x: 28 + (i % 3) * 136,
        y: 52 + (i > 2 ? 148 : 0),
        w: 120,
        h: 96,
        text: String(i + 1),
        kind: "k" as const,
      })),
      { x: 68, y: 344, w: 300, h: 44, text: "One swap left", kind: "t" },
    ],
    moves: [
      { x: 32, y: 80, update: [6, "One swap left"] },
      { x: 168, y: 80, update: [6, "Swapped & locked: case 2"] },
      { x: 304, y: 228, update: [6, "Others revealed"] },
    ],
  },
];

// >>> HELPERS
function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getBoxClass(kind: BoxKind): string {
  if (kind === "s") return "gsd-box gsd-box--slot";
  if (kind === "l") return "gsd-box gsd-box--label";
  if (kind === "o") return "gsd-box gsd-box--orb";
  if (kind === "t") return "gsd-box gsd-box--text";
  return "gsd-box gsd-box--case";
}

function buildFinalState(game: DemoGameDef): {
  cards: ActiveCardState[];
  boxTextOverrides: Record<number, string>;
} {
  const overrides: Record<number, string> = {};
  const cards: ActiveCardState[] = game.moves.map((move, idx) => {
    const asset = DEMO_CARDS[idx % DEMO_CARDS.length] ?? DEMO_CARDS[0]!; // DEMO_CARDS non-empty
    if (move.update !== undefined) {
      overrides[move.update[0]] = move.update[1];
    }
    return {
      id: idx,
      x: move.x,
      y: move.y,
      flipped: true,
      name: asset.name,
      image: asset.image,
    };
  });
  return { cards, boxTextOverrides: overrides };
}

// >>> SCALED POSTER (FITS 320x126 ART EDGE-TO-EDGE AT ANY TILE WIDTH)
function ScaledPoster({ mode }: { mode: GameModeKey }) {
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const [scale, setScale] = useState<number>(0.72);

  useEffect(() => {
    const el = wrapRef.current;
    if (el === null) {
      return;
    }
    const update = () => {
      if (el.clientWidth > 0) {
        setScale(el.clientWidth / 320);
      }
    };
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <span ref={wrapRef} className="gsd-tile-art" aria-hidden="true">
      <span
        className="gsd-tile-art-inner"
        style={{ transform: `scale(${scale})` }}
      >
        <FlagshipPosterArt mode={mode} />
      </span>
    </span>
  );
}

// >>> COMPONENT
export interface GameSelectDemosProps {
  onPlayMode: (mode: GameModeKey) => void;
}

export function GameSelectDemos({ onPlayMode }: GameSelectDemosProps) {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [activeRule, setActiveRule] = useState<number>(0);
  const [cards, setCards] = useState<ActiveCardState[]>([]);
  const [boxOverrides, setBoxOverrides] = useState<Record<number, string>>({});
  const [inView, setInView] = useState<boolean>(false);
  const [tabVisible, setTabVisible] = useState<boolean>(
    typeof document === "undefined" ? true : document.visibilityState === "visible",
  );
  const [reduced, setReduced] = useState<boolean>(() => readReducedMotion());

  const sectionRef = useRef<HTMLElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dotsRef = useRef<BurstDot[]>([]);
  const burstTriggerRef = useRef<(color: string) => void>(() => {});
  const runIdRef = useRef<number>(0);

  const game = DEMO_GAMES[selectedIndex] ?? DEMO_GAMES[0]!; // DEMO_GAMES non-empty

  // Observe section visibility and tab visibility to pause demos off screen.
  useEffect(() => {
    const el = sectionRef.current;
    if (el === null || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry !== undefined) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      setTabVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Scale the 600x420 logical demo stage to fit the responsive board.
  useEffect(() => {
    const board = boardRef.current;
    const stage = stageRef.current;
    if (board === null || stage === null) {
      return;
    }
    const applyScale = () => {
      const s = board.clientWidth / 600;
      stage.style.transform = `scale(${s})`;
    };
    applyScale();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", applyScale);
      return () => window.removeEventListener("resize", applyScale);
    }
    const ro = new ResizeObserver(applyScale);
    ro.observe(board);
    return () => ro.disconnect();
  }, []);

  // Particle burst canvas behind demo stage — pauses completely when off screen or reduced motion.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (ctx === null) {
      return;
    }

    let rafId: number | null = null;
    const isActive = !reduced && inView && tabVisible;

    burstTriggerRef.current = (color: string) => {
      if (reduced) {
        dotsRef.current = [];
        return;
      }
      const dotCount = window.innerWidth < 800 ? 110 : 220;
      dotsRef.current = Array.from({ length: dotCount }, () => {
        const angle = Math.random() * Math.PI * 2;
        const speed = 2 + Math.random() * 7;
        return {
          x: 300,
          y: 210,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          c: color,
        };
      });
    };

    const drawFrame = () => {
      rafId = null;
      if (!isActive) {
        return;
      }
      ctx.clearRect(0, 0, 600, 420);
      const dots = dotsRef.current;
      for (const d of dots) {
        d.x += d.vx;
        d.y += d.vy;
        d.vx *= 0.96;
        d.vy *= 0.96;
        if (Math.abs(d.vx) < 0.5) {
          d.vx = (Math.random() - 0.5) * 0.4;
          d.vy = (Math.random() - 0.5) * 0.4;
        }
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = d.c;
        ctx.fillRect((d.x + 600) % 600, (d.y + 420) % 420, 3, 3);
      }
      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(drawFrame);
    };

    if (isActive) {
      if (dotsRef.current.length === 0) {
        burstTriggerRef.current(game.color);
      }
      rafId = window.requestAnimationFrame(drawFrame);
    } else {
      ctx.clearRect(0, 0, 600, 420);
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [inView, tabVisible, reduced, game.color]);

  // Run the looping live card demo for the selected game; pause off screen & respect reduced motion.
  useEffect(() => {
    const myRun = ++runIdRef.current;

    if (reduced) {
      const settled = buildFinalState(game);
      setCards(settled.cards);
      setBoxOverrides(settled.boxTextOverrides);
      setActiveRule(2);
      return;
    }

    if (!inView || !tabVisible) {
      const settled = buildFinalState(game);
      setCards(settled.cards);
      setBoxOverrides(settled.boxTextOverrides);
      setActiveRule(2);
      return;
    }

    burstTriggerRef.current(game.color);

    const timers: number[] = [];
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(() => resolve(), ms);
        timers.push(id);
      });

    void (async () => {
      while (runIdRef.current === myRun) {
        setCards([]);
        setBoxOverrides({});
        const offset = (selectedIndex * 3) % DEMO_CARDS.length;

        for (let n = 0; n < game.moves.length; n += 1) {
          if (runIdRef.current !== myRun) return;
          const move = game.moves[n];
          if (move === undefined) continue;
          const asset =
            DEMO_CARDS[(offset + n) % DEMO_CARDS.length] ?? DEMO_CARDS[0]!; // non-empty

          setActiveRule(0);
          const cardId = n;
          setCards((prev) => [
            ...prev,
            {
              id: cardId,
              x: DECK_X,
              y: DECK_Y + 12,
              flipped: false,
              name: asset.name,
              image: asset.image,
            },
          ]);

          await wait(90);
          if (runIdRef.current !== myRun) return;

          setCards((prev) =>
            prev.map((c) =>
              c.id === cardId ? { ...c, y: REVEAL_Y, flipped: true } : c,
            ),
          );

          await wait(1100);
          if (runIdRef.current !== myRun) return;

          setActiveRule(1);
          setCards((prev) =>
            prev.map((c) =>
              c.id === cardId ? { ...c, x: move.x, y: move.y } : c,
            ),
          );
          if (move.update !== undefined) {
            const [boxIdx, nextText] = move.update;
            setBoxOverrides((prev) => ({ ...prev, [boxIdx]: nextText }));
          }

          await wait(1050);
          if (runIdRef.current !== myRun) return;
        }

        setActiveRule(2);
        await wait(2800);
      }
    })();

    return () => {
      if (runIdRef.current === myRun) {
        runIdRef.current += 1;
      }
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [game, selectedIndex, inView, tabVisible, reduced]);

  const handleSelectGame = useCallback((idx: number) => {
    setSelectedIndex(idx);
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-label="Choose a game"
      className="gsd-section"
      style={{ "--gsd-c": game.color } as CSSProperties}
    >
      <div className="gsd-inner">
        <h2 className="gsd-heading">Choose a game</h2>

        {/* Three groups, nine tiles */}
        <div className="gsd-families">
          {FAMILIES.map((family, familyIdx) => (
            <div
              key={family.name}
              className="gsd-family"
              style={{ "--gsd-fam-c": family.accent } as CSSProperties}
            >
              <div className="gsd-family-head">
                <div className="gsd-family-meta">
                  <h4 className="gsd-family-title">{family.name}</h4>
                  <span className="gsd-family-hint">{family.hint}</span>
                </div>
                <span className="gsd-family-count" aria-label={`${family.count} games`}>
                  {family.count}
                </span>
              </div>
              <div className="gsd-row">
                {DEMO_GAMES.map((item, idx) => {
                  if (item.family !== familyIdx) {
                    return null;
                  }
                  const active = idx === selectedIndex;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectGame(idx)}
                      style={{ "--gsd-tile-c": item.color } as CSSProperties}
                      className={active ? "gsd-tile gsd-tile--active" : "gsd-tile"}
                    >
                      <ScaledPoster mode={item.key} />
                      <span className="gsd-tile-label">{item.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Selected game: live demo + three rules + Play button */}
        <div className="gsd-view">
          <div ref={boardRef} className="gsd-board" aria-label={`${game.name} live demo`}>
            <canvas
              ref={canvasRef}
              width={600}
              height={420}
              aria-hidden="true"
              className="gsd-canvas"
            />
            <div ref={stageRef} className="gsd-stage">
              {game.boxes.map((box, idx) => (
                <div
                  key={`${game.key}-box-${idx}`}
                  className={getBoxClass(box.kind)}
                  style={{
                    left: `${box.x}px`,
                    top: `${box.y}px`,
                    width: `${box.w}px`,
                    height: `${box.h}px`,
                    ...(box.bg !== undefined ? { backgroundColor: box.bg } : {}),
                  }}
                >
                  {boxOverrides[idx] ?? box.text}
                </div>
              ))}

              {/* Deck */}
              <div
                className="gsd-box gsd-box--deck"
                style={{
                  left: `${DECK_X}px`,
                  top: `${DECK_Y}px`,
                  width: `${DECK_W}px`,
                  height: `${DECK_H}px`,
                }}
              >
                Deck
              </div>

              {/* Animated cards with real card photos */}
              {cards.map((card) => (
                <div
                  key={`${game.key}-card-${card.id}`}
                  className={card.flipped ? "gsd-card gsd-card--face" : "gsd-card"}
                  style={{
                    left: `${card.x}px`,
                    top: `${card.y}px`,
                    width: `${game.cardWidth}px`,
                    height: `${game.cardHeight}px`,
                  }}
                >
                  {card.flipped ? (
                    <>
                      <img
                        src={card.image}
                        alt=""
                        decoding="async"
                        className="gsd-card-thumb"
                      />
                      <span className="gsd-card-name">{card.name}</span>
                    </>
                  ) : (
                    <span className="gsd-card-back-q">?</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="gsd-info">
            <h3 className="gsd-game-title">{game.name}</h3>
            <p className="gsd-hook">{game.hook}</p>
            <p className="gsd-fact">{game.fact}</p>

            <ol className="gsd-rules">
              {game.rules.map((rule, idx) => (
                <li
                  key={`${game.key}-rule-${idx}`}
                  className={activeRule === idx ? "gsd-rule gsd-rule--active" : "gsd-rule"}
                >
                  {rule}
                </li>
              ))}
            </ol>

            <button
              type="button"
              onClick={() => onPlayMode(game.key)}
              className="gsd-play-btn"
            >
              Play {game.name}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
