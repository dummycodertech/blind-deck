// >>> TYPES
export type SoundCue = "flip" | "lock" | "outbid" | "forced";

// >>> AUDIO CONTEXT MANAGEMENT
let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (Ctor === undefined) {
    return null;
  }
  if (audioCtx === null) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  startFreq: number,
  endFreq: number,
  durationSec: number,
  gainPeak: number,
  wave: OscillatorType,
  delaySec = 0,
): void {
  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = wave;
  osc.frequency.setValueAtTime(startFreq, start);
  osc.frequency.exponentialRampToValueAtTime(
    Math.max(40, endFreq),
    start + durationSec,
  );

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

// >>> PUBLIC CUES
export function playCue(cue: SoundCue, enabled: boolean): void {
  if (!enabled) {
    return;
  }
  try {
    const ctx = getAudioContext();
    if (ctx === null) {
      return;
    }

    if (cue === "flip") {
      playTone(ctx, 260, 520, 0.09, 0.08, "triangle");
    } else if (cue === "lock") {
      playTone(ctx, 420, 620, 0.08, 0.1, "square");
      playTone(ctx, 640, 880, 0.1, 0.08, "triangle", 0.055);
    } else if (cue === "outbid") {
      playTone(ctx, 560, 320, 0.08, 0.09, "square");
      playTone(ctx, 420, 260, 0.12, 0.09, "sawtooth", 0.06);
    } else if (cue === "forced") {
      playTone(ctx, 220, 165, 0.14, 0.11, "sawtooth");
      playTone(ctx, 190, 130, 0.16, 0.09, "sawtooth", 0.11);
    }
  } catch {
    // Audio errors must never interrupt gameplay.
  }
}

export function vibrate(pattern: number | number[], enabled: boolean): void {
  if (!enabled || typeof navigator === "undefined") {
    return;
  }
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or blocked vibration APIs.
  }
}
