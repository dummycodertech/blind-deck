import { describe, expect, it, vi } from "vitest";
import type { EntityItem, EntityPoolPack } from "../../../src/schemas/pack.ts";
import {
  createPackStoresFromEnv,
  createUpstashCounterStore,
  createUpstashPackCache,
} from "../upstashStore.ts";

// >>> FIXTURES
function makeAiEntityPack(slug = "coffee-drinks"): EntityPoolPack {
  const items: EntityItem[] = [];
  for (let i = 1; i <= 6; i += 1) items.push({ id: `t5-${i}`, name: `E${i}`, tier: 5, tags: [] });
  for (let i = 1; i <= 8; i += 1) items.push({ id: `t4-${i}`, name: `S${i}`, tier: 4, tags: [] });
  for (let i = 1; i <= 8; i += 1) items.push({ id: `t3-${i}`, name: `M${i}`, tier: 3, tags: [] });
  for (let i = 1; i <= 4; i += 1) items.push({ id: `t2-${i}`, name: `W${i}`, tier: 2, tags: [] });
  for (let i = 1; i <= 4; i += 1) items.push({ id: `tr-${i}`, name: `Trap ${i}`, tier: 1, sabotage: true, tags: [] });

  return {
    schema: 1,
    id: slug,
    slug,
    version: 1,
    title: "Coffee Drinks",
    description: "Blind ranking of coffee drinks",
    basis: "taste",
    source: "ai_cached",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut", "auction", "attack_defend", "blind_top", "blind_tier"],
    items,
  };
}

function makePipelineResponse(results: unknown[], status = 200): Response {
  return new Response(
    JSON.stringify(results.map((result) => ({ result }))),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

// >>> PACK CACHE TESTS
describe("Upstash pack cache", () => {
  it("sets with TTL, validates on get, returns null for corrupt or missing entries, and deletes", async () => {
    const store = new Map<string, string>();
    const calls: Array<{ url: string; auth: string | null; commands: string[][] }> = [];

    const fetchFn: typeof fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const headers = new Headers(init?.headers);
      const commands = JSON.parse(String(init?.body)) as string[][];
      calls.push({ url, auth: headers.get("Authorization"), commands });

      const results = commands.map((cmd) => {
        const op = cmd[0];
        const key = cmd[1] ?? "";
        if (op === "SET") {
          store.set(key, cmd[2] ?? "");
          return "OK";
        }
        if (op === "GET") {
          return store.get(key) ?? null;
        }
        if (op === "DEL") {
          return store.delete(key) ? 1 : 0;
        }
        return null;
      });
      return makePipelineResponse(results);
    });

    const cache = createUpstashPackCache({
      url: "https://example.upstash.io/",
      token: "test-token",
      fetchFn,
      packTtlSec: 3600,
    });

    const pack = makeAiEntityPack();
    await cache.set("entity_pool:coffee-drinks", pack);
    expect(calls[0]?.url).toBe("https://example.upstash.io/pipeline");
    expect(calls[0]?.auth).toBe("Bearer test-token");
    expect(calls[0]?.commands[0]?.[0]).toBe("SET");
    expect(calls[0]?.commands[0]?.[1]).toBe("blind-deck:pack:entity_pool:coffee-drinks");
    expect(calls[0]?.commands[0]?.[3]).toBe("EX");
    expect(calls[0]?.commands[0]?.[4]).toBe("3600");

    expect(await cache.get("entity_pool:coffee-drinks")).toEqual(pack);
    expect(await cache.get("entity_pool:missing")).toBeNull();

    // Corrupted JSON or invalid schema returns null safely.
    store.set("blind-deck:pack:entity_pool:bad-json", "{broken");
    expect(await cache.get("entity_pool:bad-json")).toBeNull();
    store.set("blind-deck:pack:entity_pool:bad-schema", JSON.stringify({ nope: true }));
    expect(await cache.get("entity_pool:bad-schema")).toBeNull();

    await cache.delete("entity_pool:coffee-drinks");
    expect(await cache.get("entity_pool:coffee-drinks")).toBeNull();
  });

  it("throws on HTTP errors and Redis pipeline errors", async () => {
    const httpErrCache = createUpstashPackCache({
      url: "https://example.upstash.io",
      token: "tok",
      fetchFn: vi.fn(async () => new Response("unauthorized", { status: 401 })),
    });
    await expect(httpErrCache.get("k")).rejects.toThrow("HTTP 401");

    const redisErrCache = createUpstashPackCache({
      url: "https://example.upstash.io",
      token: "tok",
      fetchFn: vi.fn(
        async () =>
          new Response(JSON.stringify([{ error: "WRONGTYPE" }]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    });
    await expect(redisErrCache.get("k")).rejects.toThrow("WRONGTYPE");
  });
});

// >>> COUNTER STORE TESTS
describe("Upstash generation counter store", () => {
  it("runs atomic Lua EVAL with day-scoped keys and 48 h TTL and enforces IP/global caps", async () => {
    const seenCommands: string[][] = [];
    const resultsQueue: unknown[] = [
      [1, 1, 1, ""],
      [0, 5, 12, "IP_DAILY_CAP"],
      [0, 1, 100, "GLOBAL_DAILY_CAP"],
    ];

    const fetchFn: typeof fetch = vi.fn(async (_input, init) => {
      const commands = JSON.parse(String(init?.body)) as string[][];
      if (commands[0] !== undefined) {
        seenCommands.push(commands[0]);
      }
      return makePipelineResponse([resultsQueue.shift()]);
    });

    const counters = createUpstashCounterStore({
      url: "https://example.upstash.io",
      token: "tok",
      fetchFn,
    });

    expect(await counters.incrementAndCheck("2027-01-01", "203.0.113.5", 5, 100)).toEqual({
      allowed: true,
      ipCount: 1,
      globalCount: 1,
    });
    expect(seenCommands[0]?.[0]).toBe("EVAL");
    expect(seenCommands[0]?.[2]).toBe("2");
    expect(seenCommands[0]?.[3]).toBe("blind-deck:gen:global:2027-01-01");
    expect(seenCommands[0]?.[4]).toBe("blind-deck:gen:ip:2027-01-01:203.0.113.5");
    expect(seenCommands[0]?.[5]).toBe("5");
    expect(seenCommands[0]?.[6]).toBe("100");
    expect(seenCommands[0]?.[7]).toBe("172800");

    expect(await counters.incrementAndCheck("2027-01-01", "203.0.113.5", 5, 100)).toEqual({
      allowed: false,
      ipCount: 5,
      globalCount: 12,
      reason: "IP_DAILY_CAP",
    });

    expect(await counters.incrementAndCheck("2027-01-02", "203.0.113.9", 5, 100)).toEqual({
      allowed: false,
      ipCount: 1,
      globalCount: 100,
      reason: "GLOBAL_DAILY_CAP",
    });
  });

  it("rejects malformed counter tuples", async () => {
    const counters = createUpstashCounterStore({
      url: "https://example.upstash.io",
      token: "tok",
      fetchFn: vi.fn(async () => makePipelineResponse([["bad"]])),
    });
    await expect(counters.incrementAndCheck("2027-01-01", "1.2.3.4", 5, 100)).rejects.toThrow(
      "invalid tuple",
    );
  });
});

// >>> ENV FACTORY TESTS
describe("createPackStoresFromEnv", () => {
  it("falls back to memory in dev or prod without LLM_API_KEY, and fails closed in prod with LLM_API_KEY", () => {
    expect(createPackStoresFromEnv({}, { nodeEnv: "development", hasLlmKey: true }).persistent).toBe(false);
    expect(createPackStoresFromEnv({}, { nodeEnv: "production", hasLlmKey: false }).persistent).toBe(false);

    expect(() =>
      createPackStoresFromEnv({}, { nodeEnv: "production", hasLlmKey: true }),
    ).toThrow("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be set in production");

    expect(() =>
      createPackStoresFromEnv({ UPSTASH_REDIS_REST_URL: "https://example.upstash.io" }, { nodeEnv: "development" }),
    ).toThrow("must be set together");

    expect(() =>
      createPackStoresFromEnv(
        { UPSTASH_REDIS_REST_URL: "http://example.upstash.io", UPSTASH_REDIS_REST_TOKEN: "tok" },
        { nodeEnv: "production", hasLlmKey: true },
      ),
    ).toThrow("must use https:// in production");

    expect(
      createPackStoresFromEnv(
        { UPSTASH_REDIS_REST_URL: "https://example.upstash.io", UPSTASH_REDIS_REST_TOKEN: "tok" },
        { nodeEnv: "production", hasLlmKey: true },
      ).persistent,
    ).toBe(true);
  });
});
