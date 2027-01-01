import { describe, expect, it, vi } from "vitest";
import { pingServerHealth, type ServerWarmupStatus } from "../serverWarmup.ts";

// >>> TESTS
describe("pingServerHealth", () => {
  it("returns idle without calling fetch when serverUrl is blank", async () => {
    const fetchFn = vi.fn<typeof fetch>();
    expect(await pingServerHealth("   ", { fetchFn })).toBe("idle");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("emits ready immediately when /health responds before wake delay", async () => {
    const statuses: ServerWarmupStatus[] = [];
    const cleared: unknown[] = [];
    const fetchFn: typeof fetch = vi.fn(async (input) => {
      expect(input).toBe("https://rooms.example/health");
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const result = await pingServerHealth("wss://rooms.example", {
      fetchFn,
      onStatus: (s) => statuses.push(s),
      setTimer: () => "timer-1",
      clearTimer: (h) => cleared.push(h),
    });

    expect(result).toBe("ready");
    expect(statuses).toEqual(["ready"]);
    expect(cleared).toEqual(["timer-1"]);
  });

  it("emits waking during slow cold start then ready when /health returns 200", async () => {
    const statuses: ServerWarmupStatus[] = [];
    let fireWake: (() => void) | null = null;
    let resolveFetch: ((res: Response) => void) | null = null;

    const fetchFn: typeof fetch = vi.fn(
      () => new Promise<Response>((resolve) => { resolveFetch = resolve; }),
    );

    const promise = pingServerHealth("https://rooms.example/", {
      fetchFn,
      onStatus: (s) => statuses.push(s),
      setTimer: (cb) => {
        fireWake = cb;
        return 42;
      },
      clearTimer: () => {},
    });

    expect(fireWake).not.toBeNull();
    fireWake!(); // assigned synchronously by setTimer above
    expect(statuses).toEqual(["waking"]);

    resolveFetch!(new Response("{}", { status: 200 })); // assigned synchronously inside fetch mock
    expect(await promise).toBe("ready");
    expect(statuses).toEqual(["waking", "ready"]);
  });

  it("emits error on non-200 or network failure and ignores aborted calls", async () => {
    const statuses: ServerWarmupStatus[] = [];
    const non200 = await pingServerHealth("https://rooms.example", {
      fetchFn: vi.fn(async () => new Response("err", { status: 503 })),
      onStatus: (s) => statuses.push(s),
    });
    expect(non200).toBe("error");

    const controller = new AbortController();
    controller.abort();
    const aborted = await pingServerHealth("https://rooms.example", {
      fetchFn: vi.fn(async () => {
        throw new Error("aborted");
      }),
      signal: controller.signal,
      onStatus: (s) => statuses.push(s),
    });
    expect(aborted).toBe("idle");
    expect(statuses).toEqual(["error"]);
  });
});
