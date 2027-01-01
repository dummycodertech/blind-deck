import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../rateLimit.ts";

// >>> RATE LIMITER TESTS
describe("createRateLimiter", () => {
  it("allows up to maxEvents per window, rejects the next, and recovers after window slides", () => {
    const limiter = createRateLimiter(10, 1_000);

    for (let i = 0; i < 10; i += 1) {
      expect(limiter.allow("conn-1", 100 + i)).toBe(true);
    }
    expect(limiter.allow("conn-1", 500)).toBe(false);

    // Other clients remain unaffected.
    expect(limiter.allow("conn-2", 500)).toBe(true);

    // At t = 1101 (cutoff = 101), events at t = 100 and t = 101 have expired -> exactly 2 slots open.
    expect(limiter.allow("conn-1", 1_101)).toBe(true);
    expect(limiter.allow("conn-1", 1_101)).toBe(true);
    expect(limiter.allow("conn-1", 1_101)).toBe(false);

    // Remove and prune clean up cleanly.
    limiter.remove("conn-1");
    expect(limiter.allow("conn-1", 1_101)).toBe(true);
    limiter.prune(10_000);
    expect(limiter.allow("conn-2", 10_000)).toBe(true);
  });
});
