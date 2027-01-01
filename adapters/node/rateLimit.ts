// >>> SLIDING WINDOW RATE LIMITER
export interface RateLimiter {
  allow: (key: string, nowMs: number) => boolean;
  remove: (key: string) => void;
  prune: (nowMs: number) => void;
}

export function createRateLimiter(
  maxEvents: number,
  windowMs: number,
): RateLimiter {
  const buckets = new Map<string, number[]>();

  function trim(timestamps: number[], nowMs: number): number[] {
    const cutoff = nowMs - windowMs;
    let firstValid = 0;
    while (firstValid < timestamps.length && (timestamps[firstValid] ?? 0) <= cutoff) {
      firstValid += 1;
    }
    return firstValid === 0 ? timestamps : timestamps.slice(firstValid);
  }

  return {
    allow(key: string, nowMs: number): boolean {
      const existing = buckets.get(key) ?? [];
      const active = trim(existing, nowMs);
      if (active.length >= maxEvents) {
        buckets.set(key, active);
        return false;
      }
      active.push(nowMs);
      buckets.set(key, active);
      return true;
    },
    remove(key: string): void {
      buckets.delete(key);
    },
    prune(nowMs: number): void {
      for (const [key, timestamps] of buckets.entries()) {
        const active = trim(timestamps, nowMs);
        if (active.length === 0) {
          buckets.delete(key);
        } else {
          buckets.set(key, active);
        }
      }
    },
  };
}
