import { useCallback, useEffect, useRef, useState } from "react";
import "./BlackDeckHero.css";

// >>> CONFIG CONSTANTS
const START_AT = 0;

// Optional extras (Section 9) — all default off
export const SHOW_CTA = false;
export const PARALLAX = false;
export const SCROLL_EXIT = false;
export const NEXT_SECTION = false;

const INTRO_SRC = "/hero/blind-deck.mp4";
const IDLE_SRC = "/hero/blind-deck-idle.mp4";
const POSTER_START_SRC = "/hero/poster-start.jpg";
const POSTER_END_SRC = "/hero/poster-end.jpg";
const START_TIMEOUT_MS = 6000;

// >>> TYPES
type HeroPhase = "intro" | "idle" | "tap_to_play" | "poster_fallback";

interface BlackDeckHeroProps {
  onIntroComplete: () => void;
}

// >>> HELPERS
function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// >>> COMPONENT
export function BlackDeckHero({ onIntroComplete }: BlackDeckHeroProps) {
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    prefersReducedMotion(),
  );
  const [phase, setPhase] = useState<HeroPhase>(() =>
    prefersReducedMotion() ? "poster_fallback" : "intro",
  );
  const [idleVisible, setIdleVisible] = useState(false);
  const [soundOn, setSoundOn] = useState(false);

  const heroRef = useRef<HTMLElement | null>(null);
  const introRef = useRef<HTMLVideoElement | null>(null);
  const idleRef = useRef<HTMLVideoElement | null>(null);

  const onIntroCompleteRef = useRef(onIntroComplete);
  onIntroCompleteRef.current = onIntroComplete;

  const phaseRef = useRef<HeroPhase>(phase);
  phaseRef.current = phase;

  const introStartedRef = useRef(false);
  const initialSeekDoneRef = useRef(false);
  const handoffActiveRef = useRef(false);
  const tabVisibleRef = useRef(
    typeof document === "undefined" ? true : document.visibilityState === "visible",
  );
  const inViewRef = useRef(true);
  const startTimeoutRef = useRef<number | null>(null);

  const clearStartTimeout = useCallback(() => {
    if (startTimeoutRef.current !== null) {
      window.clearTimeout(startTimeoutRef.current);
      startTimeoutRef.current = null;
    }
  }, []);

  const showPosterFallback = useCallback(() => {
    clearStartTimeout();
    setPhase("poster_fallback");
    onIntroCompleteRef.current();
  }, [clearStartTimeout]);

  const startIdleHandoff = useCallback(() => {
    if (handoffActiveRef.current) {
      return;
    }
    handoffActiveRef.current = true;
    clearStartTimeout();
    setPhase("idle");
    onIntroCompleteRef.current();

    const idle = idleRef.current;
    if (idle === null) {
      return;
    }

    idle.muted = true;
    if (!tabVisibleRef.current || !inViewRef.current) {
      return;
    }

    const playPromise = idle.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Keep intro's final frame visible underneath if idle cannot autoplay.
      });
    }
  }, [clearStartTimeout]);

  // Listen to live changes in prefers-reduced-motion.
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handleChange = () => {
      if (mq.matches) {
        setReducedMotion(true);
        setPhase("poster_fallback");
        clearStartTimeout();
        onIntroCompleteRef.current();
      } else {
        setReducedMotion(false);
      }
    };
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, [clearStartTimeout]);

  // Immediately reveal navbar when reduced motion is active.
  useEffect(() => {
    if (reducedMotion) {
      clearStartTimeout();
      onIntroCompleteRef.current();
    }
  }, [reducedMotion, clearStartTimeout]);

  // Main intro & idle lifecycle setup.
  useEffect(() => {
    if (reducedMotion) {
      return;
    }

    const intro = introRef.current;
    const idle = idleRef.current;
    if (intro === null || idle === null) {
      return;
    }

    // React does not reliably render the muted attribute as a DOM property.
    intro.muted = true;
    idle.muted = true;

    const seekAndPlayIntro = () => {
      if (!initialSeekDoneRef.current) {
        if (intro.readyState >= 1) {
          initialSeekDoneRef.current = true;
          if (START_AT > 0) {
            try {
              intro.currentTime = START_AT;
            } catch {
              // Ignore seek failure before enough data is buffered.
            }
          }
        } else {
          return;
        }
      }

      if (phaseRef.current !== "intro" || !tabVisibleRef.current || !inViewRef.current) {
        return;
      }

      const playPromise = intro.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          clearStartTimeout();
          setPhase("tap_to_play");
        });
      }
    };

    const handleLoadedMetadata = () => {
      seekAndPlayIntro();
    };

    const handleIntroPlaying = () => {
      introStartedRef.current = true;
      clearStartTimeout();
    };

    const handleIntroEnded = () => {
      startIdleHandoff();
    };

    const handleIntroError = () => {
      showPosterFallback();
    };

    const handleIdlePlaying = () => {
      if (handoffActiveRef.current) {
        // Flip idle opacity to 1 ONLY after its playing event fires (no transition).
        setIdleVisible(true);
      }
    };

    intro.addEventListener("loadedmetadata", handleLoadedMetadata);
    intro.addEventListener("playing", handleIntroPlaying);
    intro.addEventListener("ended", handleIntroEnded);
    intro.addEventListener("error", handleIntroError);
    idle.addEventListener("playing", handleIdlePlaying);

    startTimeoutRef.current = window.setTimeout(() => {
      if (!introStartedRef.current && phaseRef.current === "intro") {
        showPosterFallback();
      }
    }, START_TIMEOUT_MS);

    if (intro.readyState >= 1) {
      seekAndPlayIntro();
    } else {
      intro.load();
    }

    return () => {
      clearStartTimeout();
      intro.removeEventListener("loadedmetadata", handleLoadedMetadata);
      intro.removeEventListener("playing", handleIntroPlaying);
      intro.removeEventListener("ended", handleIntroEnded);
      intro.removeEventListener("error", handleIntroError);
      idle.removeEventListener("playing", handleIdlePlaying);
    };
  }, [reducedMotion, clearStartTimeout, showPosterFallback, startIdleHandoff]);

  // Pause when tab is hidden or hero scrolls out of view; resume from same time.
  useEffect(() => {
    if (reducedMotion) {
      return;
    }

    const syncPlayback = () => {
      const shouldPlay = tabVisibleRef.current && inViewRef.current;
      const intro = introRef.current;
      const idle = idleRef.current;
      const currentPhase = phaseRef.current;

      if (currentPhase === "intro" && intro !== null) {
        if (shouldPlay) {
          if (introStartedRef.current) {
            intro.play().catch(() => {});
          }
        } else {
          intro.pause();
        }
      } else if (currentPhase === "idle" && idle !== null) {
        if (shouldPlay) {
          idle.play().catch(() => {});
        } else {
          idle.pause();
        }
      }
    };

    const handleVisibilityChange = () => {
      tabVisibleRef.current = document.visibilityState === "visible";
      syncPlayback();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined" && heroRef.current !== null) {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry !== undefined) {
            inViewRef.current = entry.isIntersecting;
            syncPlayback();
          }
        },
        { threshold: 0.05 },
      );
      observer.observe(heroRef.current);
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (observer !== null) {
        observer.disconnect();
      }
    };
  }, [reducedMotion]);

  // >>> CONTROL HANDLERS
  const handleToggleSound = useCallback(() => {
    const intro = introRef.current;
    const idle = idleRef.current;
    if (intro === null) {
      return;
    }

    if (soundOn) {
      intro.muted = true;
      setSoundOn(false);
      return;
    }

    if (phaseRef.current === "idle") {
      // Turning sound on after the intro restarts the intro from 0 with sound.
      handoffActiveRef.current = false;
      setIdleVisible(false);
      if (idle !== null) {
        idle.pause();
        try {
          idle.currentTime = 0;
        } catch {
          // Ignore seek errors on unloaded idle video.
        }
      }
      try {
        intro.currentTime = 0;
      } catch {
        // Ignore seek errors before metadata is ready.
      }
      intro.muted = false;
      setSoundOn(true);
      setPhase("intro");
      intro.play().catch(() => {
        showPosterFallback();
      });
      return;
    }

    // Turning sound on during the intro unmutes in place.
    intro.muted = false;
    setSoundOn(true);
    if (intro.paused && phaseRef.current === "intro") {
      intro.play().catch(() => {
        setPhase("tap_to_play");
      });
    }
  }, [soundOn, showPosterFallback]);

  const handleSkip = useCallback(() => {
    const intro = introRef.current;
    if (intro !== null) {
      if (Number.isFinite(intro.duration) && intro.duration > 0) {
        try {
          intro.currentTime = Math.max(0, intro.duration - 0.04);
        } catch {
          // Ignore seek failure if stream not seekable yet.
        }
      }
      intro.pause();
    }
    startIdleHandoff();
  }, [startIdleHandoff]);

  const handleTapToPlay = useCallback(() => {
    const intro = introRef.current;
    if (intro === null) {
      return;
    }
    intro.muted = !soundOn;
    setPhase("intro");
    startTimeoutRef.current = window.setTimeout(() => {
      if (!introStartedRef.current && phaseRef.current === "intro") {
        showPosterFallback();
      }
    }, START_TIMEOUT_MS);

    intro.play().catch(() => {
      clearStartTimeout();
      setPhase("tap_to_play");
    });
  }, [soundOn, clearStartTimeout, showPosterFallback]);

  // >>> RENDER
  const showPosterOnly =
    reducedMotion || phase === "poster_fallback" || phase === "tap_to_play";

  return (
    <section
      ref={heroRef}
      className="bd-hero"
      aria-label="Blind Deck introduction"
    >
      {!reducedMotion && (
        <>
          <video
            ref={introRef}
            className="bd-hero-media"
            src={INTRO_SRC}
            autoPlay
            muted
            playsInline
            preload="auto"
            poster={POSTER_START_SRC}
            disablePictureInPicture
            style={showPosterOnly ? { opacity: 0 } : undefined}
          />
          <video
            ref={idleRef}
            className="bd-hero-media bd-hero-idle"
            src={IDLE_SRC}
            muted
            loop
            playsInline
            preload="auto"
            disablePictureInPicture
            aria-hidden="true"
            style={{ opacity: idleVisible && !showPosterOnly ? 1 : 0 }}
          />
        </>
      )}

      {showPosterOnly && (
        <img
          src={POSTER_END_SRC}
          alt="Blind Deck"
          className="bd-hero-media"
          draggable={false}
        />
      )}

      {!showPosterOnly && (
        <div className="bd-hero-controls">
          <button
            type="button"
            className="bd-hero-btn"
            onClick={handleToggleSound}
            aria-pressed={soundOn}
            aria-label={soundOn ? "Turn sound off" : "Turn sound on"}
          >
            {soundOn ? "SOUND ON" : "SOUND OFF"}
          </button>
          {phase === "intro" && (
            <button
              type="button"
              className="bd-hero-btn"
              onClick={handleSkip}
              aria-label="Skip intro"
            >
              SKIP
            </button>
          )}
        </div>
      )}

      {phase === "tap_to_play" && (
        <button
          type="button"
          className="bd-hero-tap-to-play"
          onClick={handleTapToPlay}
        >
          TAP TO PLAY
        </button>
      )}
    </section>
  );
}
