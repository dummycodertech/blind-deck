import type { Rng } from "./types.ts";

// >>> SEED STRING
export function buildSeedString(
  packId: string,
  version: number,
  mode: string,
  seed: string,
): string {
  return `${packId}@${version}:${mode}:${seed}`;
}

// >>> CYRB128 HASH
export function cyrb128(input: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;

  for (let i = 0; i < input.length; i += 1) {
    const k = input.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }

  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);

  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;

  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

// >>> MULBERRY32 PRNG
export function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSeededRng(seedString: string): Rng {
  const [h1] = cyrb128(seedString);
  return mulberry32(h1 >>> 0);
}

// >>> FISHER-YATES SHUFFLE
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i >= 1; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const current = out[i]!; // loop guarantees 1 <= i < out.length
    const target = out[j]!; // rng returns [0, 1), so 0 <= j <= i < out.length
    out[i] = target;
    out[j] = current;
  }
  return out;
}
