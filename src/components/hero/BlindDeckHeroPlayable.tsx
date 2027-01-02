import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { loadPackWithCards } from "../../data/packs/loader.ts";
import { generateSeed } from "../../lib/seed.ts";
import { playCue } from "../../lib/sound.ts";
import { useGameStore } from "../../store/gameStore.ts";
import type { ImageFitMode } from "../../types/pack.ts";
import { getEditorialFallbackTone } from "../../utils/cardFrameStyle.ts";
import { HeroCardBack } from "./HeroCardBack.tsx";
import { HeroParticleField } from "./HeroParticleField.tsx";
import {
  createInitialHandState,
  DEFAULT_HERO_PACK_ID,
  drawHeroHand,
  finishPlaceTransition,
  flipNextCard,
  getCardsRemaining,
  getCurrentCard,
  HERO_PACK_OPTIONS,
  placeRevealedCard,
  type HeroCardItem,
  type HeroHandState,
} from "./heroDeck.ts";
import "./BlindDeckHeroPlayable.css";

// >>> CONSTANTS
const VORTEX_STORAGE_KEY = "blind-deck:hero-vortex-seen:v1";
const VORTEX_DURATION_MS = 1500;
const FLIP_LOCK_MS = 450;
const PLACE_TRANSITION_MS = 320;
const SHAKE_MS = 280;
const RECOIL_MS = 240;

interface VortexCardSpec {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly rotate: number;
  readonly scale: number;
  readonly delay: number;
}

// Two tilted elliptical rings: 10 outer + 8 inner = 18 card backs.
const VORTEX_SPECS: readonly VortexCardSpec[] = (() => {
  const specs: VortexCardSpec[] = [];
  const outerCount = 10;
  for (let i = 0; i < outerCount; i += 1) {
    const angle = (i / outerCount) * Math.PI * 2;
    const x = Math.round(Math.cos(angle) * 235);
    const y = Math.round(Math.sin(angle) * 96 - Math.cos(angle) * 32);
    specs.push({
      id: i,
      x,
      y,
      rotate: Math.round((angle * 180) / Math.PI) % 360 - 180,
      scale: 0.72,
      delay: i * 18,
    });
  }
  const innerCount = 8;
  for (let i = 0; i < innerCount; i += 1) {
    const angle = (i / innerCount) * Math.PI * 2 + 0.38;
    const x = Math.round(Math.cos(angle) * 145);
    const y = Math.round(Math.sin(angle) * 62 + Math.cos(angle) * 22);
    specs.push({
      id: outerCount + i,
      x,
      y,
      rotate: Math.round((-angle * 180) / Math.PI) % 360,
      scale: 0.84,
      delay: 70 + i * 20,
    });
  }
  return specs;
})();

// >>> TYPES
export interface BlindDeckHeroPlayableProps {
  roomsEnabled: boolean;
  creatingRoom: boolean;
  roomError: string | null;
  keyboardSuspended: boolean;
  onOpenDaily: () => void;
  onOpenPassAndPlay: () => void;
  onJoinRoom: (code: string) => void;
  onCreateRoom: () => void;
  onPlayPackWithFriends: (packSlug: string) => void;
}

// >>> HERO-LOCAL AUDIO (SOFT LOW THUD FOR LOCK ONLY)
let heroAudioCtx: AudioContext | null = null;

function playSoftLockThud(enabled: boolean): void {
  if (!enabled || typeof window === "undefined") {
    return;
  }
  try {
    const Ctor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (Ctor === undefined) {
      return;
    }
    if (heroAudioCtx === null) {
      heroAudioCtx = new Ctor();
    }
    if (heroAudioCtx.state === "suspended") {
      void heroAudioCtx.resume().catch(() => {});
    }
    const ctx = heroAudioCtx;
    const start = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(118, start);
    osc.frequency.exponentialRampToValueAtTime(42, start + 0.11);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.16, start + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.15);
  } catch {
    // Audio errors must never interrupt gameplay.
  }
}

// >>> HELPERS
function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function shouldPlayVortex(): boolean {
  if (readReducedMotion() || typeof window === "undefined") {
    return false;
  }
  try {
    return window.sessionStorage.getItem(VORTEX_STORAGE_KEY) !== "1";
  } catch {
    return false;
  }
}

function markVortexSeen(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(VORTEX_STORAGE_KEY, "1");
  } catch {
    // Ignore storage errors in private browsing.
  }
}

function getFitClass(fit: ImageFitMode): string {
  if (fit === "portrait") {
    return "bdp-face-img bdp-face-img--portrait";
  }
  if (fit === "contain") {
    return "bdp-face-img bdp-face-img--contain";
  }
  return "bdp-face-img bdp-face-img--cover";
}

function getInitials(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return "?";
  if (words.length === 1) return (words[0] ?? "?").slice(0, 2).toUpperCase();
  return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.closest('button, a, [role="button"]') !== null;
}

function LockIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="bdp-slot-lock"
    >
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

// >>> COMPONENT
export function BlindDeckHeroPlayable({
  roomsEnabled,
  creatingRoom,
  roomError,
  keyboardSuspended,
  onOpenDaily,
  onOpenPassAndPlay,
  onJoinRoom,
  onCreateRoom,
  onPlayPackWithFriends,
}: BlindDeckHeroPlayableProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);

  const [activePackId, setActivePackId] = useState<string>(DEFAULT_HERO_PACK_ID);
  const [dealSeed, setDealSeed] = useState<string>(() => generateSeed());
  const [hand, setHand] = useState<HeroHandState>(() => createInitialHandState([]));
  const [packLoading, setPackLoading] = useState<boolean>(true);
  const [packError, setPackError] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(() => new Set());
  const [animating, setAnimating] = useState<boolean>(false);
  const [recoilSlot, setRecoilSlot] = useState<number | null>(null);
  const [shakeSlot, setShakeSlot] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState<string>("");
  const [joinCode, setJoinCode] = useState<string>("");
  const [vortexActive, setVortexActive] = useState<boolean>(() => shouldPlayVortex());
  const [heroInView, setHeroInView] = useState<boolean>(true);

  const heroRef = useRef<HTMLElement | null>(null);
  const flipTimerRef = useRef<number | null>(null);
  const placeTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const shakeRafRef = useRef<number | null>(null);
  const recoilTimerRef = useRef<number | null>(null);
  const handRef = useRef<HeroHandState>(hand);
  handRef.current = hand;
  const animatingRef = useRef<boolean>(animating);
  animatingRef.current = animating;
  const loadCounterRef = useRef<number>(0);

  const clearHandTimers = useCallback(() => {
    if (flipTimerRef.current !== null) {
      window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = null;
    }
    if (placeTimerRef.current !== null) {
      window.clearTimeout(placeTimerRef.current);
      placeTimerRef.current = null;
    }
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = null;
    }
    if (shakeRafRef.current !== null) {
      window.cancelAnimationFrame(shakeRafRef.current);
      shakeRafRef.current = null;
    }
    if (recoilTimerRef.current !== null) {
      window.clearTimeout(recoilTimerRef.current);
      recoilTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHandTimers, [clearHandTimers]);

  // Dismiss opening vortex after 1.5s and record session flag.
  const dismissVortex = useCallback(() => {
    setVortexActive((prev) => {
      if (prev) {
        markVortexSeen();
      }
      return false;
    });
  }, []);

  useEffect(() => {
    if (!vortexActive) {
      return;
    }
    markVortexSeen();
    const timer = window.setTimeout(() => {
      setVortexActive(false);
    }, VORTEX_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [vortexActive]);

  // Track whether hero is on screen so Space / 1-5 never hijack scrolled sections.
  useEffect(() => {
    const el = heroRef.current;
    if (el === null || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry !== undefined) {
          setHeroInView(entry.isIntersecting && entry.intersectionRatio >= 0.15);
        }
      },
      { threshold: [0, 0.15, 0.5] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load pack cards and draw 5 unique cards that have images. Preload only those 5.
  useEffect(() => {
    const requestId = ++loadCounterRef.current;
    clearHandTimers();
    setAnimating(false);
    setRecoilSlot(null);
    setShakeSlot(null);
    setHand(createInitialHandState([]));
    setPackLoading(true);
    setPackError(null);
    setFailedImages(new Set());

    void loadPackWithCards(activePackId)
      .then((loaded) => {
        if (requestId !== loadCounterRef.current) {
          return;
        }
        if (loaded === null) {
          setPackError("Could not load this pack.");
          setPackLoading(false);
          return;
        }
        const drawn = drawHeroHand(
          loaded.cards,
          loaded.manifest.id,
          loaded.manifest.name,
          dealSeed,
          loaded.manifest.imageFit,
        );
        if (drawn.length === 0) {
          setPackError("No cards with images available.");
          setPackLoading(false);
          return;
        }
        setHand(createInitialHandState(drawn));
        setPackLoading(false);

        // Preload strictly the five drawn images.
        for (const item of drawn) {
          const img = new Image();
          img.decoding = "async";
          img.src = item.image;
        }
      })
      .catch(() => {
        if (requestId !== loadCounterRef.current) {
          return;
        }
        setPackError("Could not load this pack.");
        setPackLoading(false);
      });
  }, [activePackId, dealSeed, clearHandTimers]);

  const markImageFailed = useCallback((url: string) => {
    setFailedImages((prev) => {
      if (prev.has(url)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const triggerShake = useCallback((slotIndex: number, name: string) => {
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    if (shakeRafRef.current !== null) {
      window.cancelAnimationFrame(shakeRafRef.current);
    }
    setShakeSlot(null);
    shakeRafRef.current = window.requestAnimationFrame(() => {
      shakeRafRef.current = null;
      setShakeSlot(slotIndex);
    });
    setAnnouncement(`${name} is locked at ${slotIndex + 1}`);
    shakeTimerRef.current = window.setTimeout(() => {
      setShakeSlot(null);
      shakeTimerRef.current = null;
    }, SHAKE_MS);
  }, []);

  const handleFlip = useCallback(() => {
    if (vortexActive) {
      dismissVortex();
    }
    const current = handRef.current;
    if (packLoading || current.deck.length === 0 || animatingRef.current) {
      return;
    }
    if (current.phase !== "idle") {
      return;
    }

    const next = flipNextCard(current);
    if (next === current) {
      return;
    }
    const card = getCurrentCard(next);
    setHand(next);
    setAnimating(true);
    playCue("flip", soundEnabled);
    if (card !== null) {
      setAnnouncement(`${card.name} flipped. Choose rank 1 to 5.`);
    }

    const lockDuration = readReducedMotion() ? 190 : FLIP_LOCK_MS;
    flipTimerRef.current = window.setTimeout(() => {
      setAnimating(false);
      flipTimerRef.current = null;
    }, lockDuration);
  }, [packLoading, soundEnabled, vortexActive, dismissVortex]);

  const handleSelectSlot = useCallback(
    (slotIndex: number) => {
      if (vortexActive) {
        dismissVortex();
      }
      if (packLoading) {
        return;
      }
      const current = handRef.current;
      const existing = current.slots[slotIndex];

      // Locked means locked: clicking an occupied slot gives a tiny shake.
      if (existing !== null && existing !== undefined) {
        triggerShake(slotIndex, existing.name);
        return;
      }

      if (animatingRef.current || current.phase !== "revealed") {
        return;
      }

      const outcome = placeRevealedCard(current, slotIndex);
      if (!outcome.ok) {
        return;
      }

      setHand(outcome.state);
      setAnimating(true);
      setRecoilSlot(slotIndex);
      playSoftLockThud(soundEnabled);
      setAnnouncement(`${outcome.card.name} locked at ${outcome.rank}`);

      if (recoilTimerRef.current !== null) {
        window.clearTimeout(recoilTimerRef.current);
      }
      recoilTimerRef.current = window.setTimeout(() => {
        setRecoilSlot(null);
        recoilTimerRef.current = null;
      }, RECOIL_MS);

      const transitionMs = readReducedMotion() ? 190 : PLACE_TRANSITION_MS;
      placeTimerRef.current = window.setTimeout(() => {
        const finished = finishPlaceTransition(handRef.current);
        setHand(finished);
        setAnimating(false);
        if (finished.phase === "done") {
          setAnnouncement("That's your list. No edits.");
        }
        placeTimerRef.current = null;
      }, transitionMs);
    },
    [packLoading, soundEnabled, triggerShake, vortexActive, dismissVortex],
  );

  const handleDealAgain = useCallback(() => {
    setDealSeed(generateSeed());
    setAnnouncement("Dealt a new five-card hand.");
  }, []);

  const handleSwitchPack = useCallback(
    (packId: string) => {
      if (packId === activePackId) {
        setDealSeed(generateSeed());
      } else {
        setActivePackId(packId);
        setDealSeed(generateSeed());
      }
      const match = HERO_PACK_OPTIONS.find((p) => p.id === packId);
      if (match !== undefined) {
        setAnnouncement(`Switched to ${match.label}.`);
      }
    },
    [activePackId],
  );

  const handleJoinSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length >= 4 && cleaned.length <= 6) {
      onJoinRoom(cleaned);
    }
  };

  // Keyboard shortcuts: Space flips, 1-5 places. Strictly gated.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!heroInView || keyboardSuspended) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (isEditableElement(event.target)) {
        return;
      }

      if (event.code === "Space" || event.key === " ") {
        if (isInteractiveControl(event.target)) {
          return;
        }
        if (handRef.current.phase === "idle" && !animatingRef.current) {
          event.preventDefault();
          handleFlip();
        }
        return;
      }

      if (/^[1-5]$/.test(event.key)) {
        const slotIndex = Number.parseInt(event.key, 10) - 1;
        if (handRef.current.phase === "revealed") {
          event.preventDefault();
          handleSelectSlot(slotIndex);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [heroInView, keyboardSuspended, handleFlip, handleSelectSlot]);

  const cardsLeft = useMemo(() => getCardsRemaining(hand), [hand]);
  const currentCard = useMemo(() => getCurrentCard(hand), [hand]);
  const activePackMeta = useMemo(
    () => HERO_PACK_OPTIONS.find((p) => p.id === activePackId) ?? HERO_PACK_OPTIONS[0],
    [activePackId],
  );

  const deckCaption = packLoading
    ? "Dealing..."
    : packError !== null
      ? "Unavailable"
      : hand.phase === "done"
        ? "0 left"
        : hand.phase === "idle" && hand.currentIndex === 0
          ? "Flip the first card"
          : `${cardsLeft} left`;

  const canFlip = !packLoading && packError === null && hand.phase === "idle" && !animating;

  // >>> RENDER CARD FACE
  const renderCardFace = (card: HeroCardItem) => {
    const imgFailed = failedImages.has(card.image);
    const tone = getEditorialFallbackTone(`${card.packId}:${card.name}`);

    return (
      <div className="bdp-flip-face bdp-flip-face--front">
        <div className="bdp-face-media" style={{ backgroundColor: tone.bg }}>
          {imgFailed ? (
            <div className="bdp-face-fallback" style={{ color: tone.fg }}>
              {card.name}
            </div>
          ) : (
            <img
              src={card.image}
              alt={card.name}
              decoding="async"
              draggable={false}
              onError={() => markImageFailed(card.image)}
              className={getFitClass(card.imageFit)}
            />
          )}
        </div>
        <div className="bdp-face-meta">
          <p className="bdp-face-name">{card.name}</p>
          <span className="bdp-face-pack">{card.packName}</span>
        </div>
      </div>
    );
  };

  return (
    <section
      ref={heroRef}
      aria-label="Blind Deck playable introduction"
      className="bdp-hero"
      onClick={() => {
        if (vortexActive) {
          dismissVortex();
        }
      }}
    >
      {/* Drifting cursor-reactive particle field behind the hero */}
      <HeroParticleField containerRef={heroRef} />

      {/* Screen-reader live status */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <div className="bdp-hero-inner">
        {/* >>> LEFT COLUMN: HEADLINE & ACTIONS */}
        <div className="bdp-copy-col">
          <div className="bdp-headline-block">
            <h1 className="bdp-headline">
              <span className="bdp-headline-line">Draft blind.</span>
              <span className="bdp-headline-line">Live with it.</span>
            </h1>
          </div>

          <div className="bdp-explanation-actions">
            <p className="bdp-explanation">
              Five cards, one at a time. Rank each before you see the next.
            </p>

            <div className="bdp-primary-actions">
              <button
                type="button"
                onClick={onOpenDaily}
                className="bdp-btn-primary"
              >
                <span aria-hidden="true" className="bdp-daily-dot" />
                <span>Play today&apos;s deck</span>
              </button>

              <button
                type="button"
                onClick={onOpenPassAndPlay}
                className="bdp-btn-secondary"
              >
                <span>Pass &amp; play</span>
              </button>
            </div>

            {roomsEnabled && (
              <div className="bdp-room-row">
                <form onSubmit={handleJoinSubmit} className="bdp-room-form">
                  <input
                    type="text"
                    maxLength={6}
                    aria-label="Room code"
                    placeholder="Room code"
                    value={joinCode}
                    onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                    className="bdp-room-input"
                  />
                  <button
                    type="submit"
                    disabled={joinCode.trim().length < 4}
                    className="bdp-btn-secondary"
                  >
                    Join
                  </button>
                </form>

                <button
                  type="button"
                  disabled={creatingRoom}
                  onClick={onCreateRoom}
                  className="bdp-btn-primary"
                >
                  {creatingRoom ? "Creating..." : "Create"}
                </button>
              </div>
            )}

            {roomsEnabled && roomError !== null && (
              <p role="alert" className="bdp-room-error">
                {roomError}
              </p>
            )}
          </div>
        </div>

        {/* >>> RIGHT COLUMN: PLAYABLE BLIND TOP 5 TABLE */}
        <div className="bdp-table-col">
          <div className="bdp-table-board">
            <div className="bdp-cards-pair">
              {/* Deck */}
              <div className="bdp-card-slot">
                <div className="bdp-card-frame">
                  {vortexActive && (
                    <div className="bdp-vortex-layer" aria-hidden="true">
                      {VORTEX_SPECS.map((spec) => (
                        <div
                          key={spec.id}
                          className="bdp-vortex-card"
                          style={
                            {
                              "--vx": `${spec.x}px`,
                              "--vy": `${spec.y}px`,
                              "--vr": `${spec.rotate}deg`,
                              "--vs": String(spec.scale),
                              "--vd": `${spec.delay}ms`,
                            } as CSSProperties
                          }
                        >
                          <HeroCardBack className="h-full w-full" />
                        </div>
                      ))}
                    </div>
                  )}
                  <span aria-hidden="true" className="bdp-contact-shadow" />
                  {cardsLeft > 0 || packLoading ? (
                    <button
                      type="button"
                      onClick={handleFlip}
                      disabled={!canFlip}
                      aria-label={
                        canFlip
                          ? `Flip card (${cardsLeft} left)`
                          : hand.phase === "revealed"
                            ? "Rank the current card before flipping the next"
                            : "Deck"
                      }
                      className="bdp-deck-btn"
                    >
                      {cardsLeft > 2 && (
                        <span
                          aria-hidden="true"
                          className="bdp-deck-stack-layer"
                          style={{ transform: "translate(4px, 4px)" }}
                        />
                      )}
                      {cardsLeft > 1 && (
                        <span
                          aria-hidden="true"
                          className="bdp-deck-stack-layer"
                          style={{ transform: "translate(2px, 2px)" }}
                        />
                      )}
                      <span
                        className="bdp-deck-top"
                        style={{ opacity: canFlip ? 1 : 0.72 }}
                      >
                        <HeroCardBack className="h-full w-full" />
                      </span>
                    </button>
                  ) : (
                    <div className="bdp-deck-empty">Done</div>
                  )}
                </div>

                <span className="bdp-card-caption">{deckCaption}</span>
              </div>

              {/* Reveal spot */}
              <div className="bdp-card-slot">
                <div className="bdp-reveal-stage">
                  {currentCard !== null ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="bdp-contact-shadow bdp-contact-shadow--landed"
                      />
                      <div
                        key={currentCard.id}
                        className={
                          hand.phase === "placed"
                            ? "bdp-flip-card bdp-flip-card--placing"
                            : "bdp-flip-card"
                        }
                      >
                        <div className="bdp-flip-face bdp-flip-face--back">
                          <HeroCardBack className="h-full w-full" />
                        </div>
                        {renderCardFace(currentCard)}
                      </div>
                    </>
                  ) : (
                    <div
                      className={
                        hand.phase === "done"
                          ? "bdp-reveal-placeholder bdp-reveal-placeholder--inert"
                          : "bdp-reveal-placeholder"
                      }
                    >
                      {hand.phase === "done" ? (
                        <span>List locked</span>
                      ) : packError !== null ? (
                        <span>{packError}</span>
                      ) : (
                        <span className="sr-only">Card reveal slot</span>
                      )}
                    </div>
                  )}
                </div>
                <span className="bdp-card-caption">
                  {hand.phase === "revealed"
                    ? "Pick rank 1-5"
                    : hand.phase === "done"
                      ? activePackMeta?.label ?? ""
                      : "\u00A0"}
                </span>
              </div>
            </div>

            {/* Five ranking slots */}
            <div className="bdp-slots-col" role="list" aria-label="Blind Top 5 ranking slots">
              {hand.slots.map((item, idx) => {
                const rank = idx + 1;
                const isFilled = item !== null;
                const isRecoiling = recoilSlot === idx;
                const isShaking = shakeSlot === idx;
                const canPlaceHere = !isFilled && hand.phase === "revealed" && !animating;

                const classes = ["bdp-slot"];
                if (isFilled) {
                  classes.push("bdp-slot--filled");
                } else {
                  classes.push("bdp-slot--empty");
                  if (canPlaceHere) {
                    classes.push("bdp-slot--target");
                  } else {
                    classes.push("bdp-slot--inert");
                  }
                }
                if (isRecoiling) classes.push("bdp-slot--recoil");
                if (isShaking) classes.push("bdp-slot--shake");

                const thumbFailed = item !== null && failedImages.has(item.image);
                const thumbTone =
                  item !== null ? getEditorialFallbackTone(`${item.packId}:${item.name}`) : null;

                return (
                  <button
                    key={rank}
                    type="button"
                    role="listitem"
                    onClick={() => handleSelectSlot(idx)}
                    aria-label={
                      isFilled
                        ? `Rank ${rank}: ${item.name}, locked`
                        : canPlaceHere
                          ? `Place ${currentCard?.name ?? "card"} at rank ${rank}`
                          : `Rank ${rank}, empty`
                    }
                    className={classes.join(" ")}
                  >
                    <span className="bdp-slot-rank">{rank}</span>
                    {isFilled ? (
                      <>
                        <span
                          className="bdp-slot-thumb"
                          style={{ backgroundColor: thumbTone?.bg ?? "#24211e" }}
                        >
                          {thumbFailed ? (
                            <span
                              className="bdp-slot-thumb-fallback"
                              style={{ color: thumbTone?.fg ?? "#f4f0e6" }}
                            >
                              {getInitials(item.name)}
                            </span>
                          ) : (
                            <img
                              src={item.image}
                              alt=""
                              decoding="async"
                              draggable={false}
                              onError={() => markImageFailed(item.image)}
                              style={{
                                objectPosition:
                                  item.imageFit === "portrait" ? "top center" : "center",
                                objectFit:
                                  item.imageFit === "contain" ? "contain" : "cover",
                              }}
                            />
                          )}
                        </span>
                        <span className="bdp-slot-name">{item.name}</span>
                        <LockIcon />
                      </>
                    ) : (
                      canPlaceHere && (
                        <span className="bdp-slot-hint">Lock here</span>
                      )
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {hand.phase === "done" && (
            <div className="bdp-done-panel">
              <p className="bdp-done-copy">That&apos;s your list. No edits.</p>
              <div className="bdp-done-actions">
                {roomsEnabled && (
                  <button
                    type="button"
                    disabled={creatingRoom}
                    onClick={() => onPlayPackWithFriends(activePackId)}
                    className="bdp-btn-primary"
                  >
                    {creatingRoom
                      ? "Creating..."
                      : "Play this pack with friends"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDealAgain}
                  className={roomsEnabled ? "bdp-btn-secondary" : "bdp-btn-primary"}
                >
                  Deal again
                </button>
              </div>
            </div>
          )}

          {/* Pack switcher: 5 packs */}
          <div className="bdp-switcher" role="group" aria-label="Switch demo pack">
            {HERO_PACK_OPTIONS.map((pack) => {
              const active = pack.id === activePackId;
              return (
                <button
                  key={pack.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSwitchPack(pack.id)}
                  className={
                    active
                      ? "bdp-switcher-btn bdp-switcher-btn--active"
                      : "bdp-switcher-btn"
                  }
                >
                  {pack.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
