import { PackSchema, type Pack } from "../../src/schemas/pack.ts";
import {
  createMemoryCounterStore,
  createMemoryPackCache,
  type CounterCheckResult,
  type GenerationCounterStore,
  type PackCache,
} from "./packCache.ts";

// >>> CONSTANTS
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_PACK_TTL_SEC = 30 * 24 * 60 * 60; // 30 days keeps free tier well below 250 MB
const COUNTER_TTL_SEC = 48 * 60 * 60; // 48 hours ensures UTC day keys expire cleanly

// Atomic check-and-increment so concurrent requests cannot race past per-IP or global caps.
const COUNTER_LUA_SCRIPT = [
  "local gKey = KEYS[1]",
  "local ipKey = KEYS[2]",
  "local perIpCap = tonumber(ARGV[1])",
  "local globalCap = tonumber(ARGV[2])",
  "local ttl = tonumber(ARGV[3])",
  'local gVal = tonumber(redis.call("GET", gKey) or "0")',
  'local ipVal = tonumber(redis.call("GET", ipKey) or "0")',
  "if gVal >= globalCap then",
  '  return {0, ipVal, gVal, "GLOBAL_DAILY_CAP"}',
  "end",
  "if ipVal >= perIpCap then",
  '  return {0, ipVal, gVal, "IP_DAILY_CAP"}',
  "end",
  'local nextG = redis.call("INCR", gKey)',
  'local nextIp = redis.call("INCR", ipKey)',
  'if nextG == 1 then redis.call("EXPIRE", gKey, ttl) end',
  'if nextIp == 1 then redis.call("EXPIRE", ipKey, ttl) end',
  'return {1, nextIp, nextG, ""}',
].join("\n");

// >>> TYPES
export interface UpstashStoreConfig {
  url: string;
  token: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  packTtlSec?: number;
}

interface UpstashPipelineEntry {
  result?: unknown;
  error?: unknown;
}

// >>> REST PIPELINE CLIENT
async function runUpstashPipeline(
  config: UpstashStoreConfig,
  commands: ReadonlyArray<ReadonlyArray<string>>,
): Promise<unknown[]> {
  const baseUrl = config.url.trim().replace(/\/+$/, "");
  const fetchFn = config.fetchFn ?? fetch;
  const timeoutMs = config.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;

  const response = await fetchFn(`${baseUrl}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`Upstash Redis REST returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as unknown;
  if (!Array.isArray(payload) || payload.length < commands.length) {
    throw new Error("Upstash Redis REST returned an unexpected pipeline payload");
  }

  const results: unknown[] = [];
  for (let i = 0; i < commands.length; i += 1) {
    const entry = payload[i] as UpstashPipelineEntry | null;
    if (entry === null || typeof entry !== "object") {
      throw new Error("Upstash Redis REST returned an invalid entry");
    }
    if (typeof entry.error === "string" && entry.error.length > 0) {
      throw new Error(`Upstash Redis error: ${entry.error}`);
    }
    results.push(entry.result);
  }
  return results;
}

// >>> PACK CACHE
export function createUpstashPackCache(config: UpstashStoreConfig): PackCache {
  const packTtlSec = config.packTtlSec ?? DEFAULT_PACK_TTL_SEC;
  const prefix = "blind-deck:pack:";

  return {
    async get(key: string): Promise<Pack | null> {
      const [raw] = await runUpstashPipeline(config, [["GET", `${prefix}${key}`]]);
      if (typeof raw !== "string") {
        return null;
      }
      try {
        const parsedJson = JSON.parse(raw) as unknown;
        const validated = PackSchema.safeParse(parsedJson);
        return validated.success ? validated.data : null;
      } catch {
        return null;
      }
    },

    async set(key: string, pack: Pack): Promise<void> {
      await runUpstashPipeline(config, [
        ["SET", `${prefix}${key}`, JSON.stringify(pack), "EX", String(packTtlSec)],
      ]);
    },

    async delete(key: string): Promise<void> {
      await runUpstashPipeline(config, [["DEL", `${prefix}${key}`]]);
    },
  };
}

// >>> GENERATION COUNTER STORE
function parseCounterTuple(raw: unknown): CounterCheckResult {
  if (!Array.isArray(raw) || raw.length < 4) {
    throw new Error("Upstash counter script returned an invalid tuple");
  }
  const allowedFlag = raw[0];
  const ipCount = raw[1];
  const globalCount = raw[2];
  const reasonRaw = raw[3];

  if (
    typeof allowedFlag !== "number" ||
    typeof ipCount !== "number" ||
    typeof globalCount !== "number"
  ) {
    throw new Error("Upstash counter script returned non-numeric counts");
  }

  if (allowedFlag === 1) {
    return { allowed: true, ipCount, globalCount };
  }

  const reason: "IP_DAILY_CAP" | "GLOBAL_DAILY_CAP" =
    reasonRaw === "GLOBAL_DAILY_CAP" ? "GLOBAL_DAILY_CAP" : "IP_DAILY_CAP";
  return { allowed: false, ipCount, globalCount, reason };
}

export function createUpstashCounterStore(
  config: UpstashStoreConfig,
): GenerationCounterStore {
  return {
    async incrementAndCheck(
      dayKey: string,
      clientIp: string,
      perIpCap: number,
      globalCap: number,
    ): Promise<CounterCheckResult> {
      const globalKey = `blind-deck:gen:global:${dayKey}`;
      const ipKey = `blind-deck:gen:ip:${dayKey}:${clientIp}`;
      const [raw] = await runUpstashPipeline(config, [
        [
          "EVAL",
          COUNTER_LUA_SCRIPT,
          "2",
          globalKey,
          ipKey,
          String(perIpCap),
          String(globalCap),
          String(COUNTER_TTL_SEC),
        ],
      ]);
      return parseCounterTuple(raw);
    },
  };
}

// >>> ENV FACTORY
export interface ResolvedPackStores {
  cache: PackCache;
  counters: GenerationCounterStore;
  persistent: boolean;
}

export function createPackStoresFromEnv(
  env: Record<string, string | undefined> = process.env,
  options: {
    nodeEnv?: string;
    hasLlmKey?: boolean;
    fetchFn?: typeof fetch;
    timeoutMs?: number;
  } = {},
): ResolvedPackStores {
  const url = env["UPSTASH_REDIS_REST_URL"]?.trim() ?? "";
  const token = env["UPSTASH_REDIS_REST_TOKEN"]?.trim() ?? "";
  const nodeEnv = options.nodeEnv ?? env["NODE_ENV"] ?? "development";
  const isProduction = nodeEnv === "production";
  const hasLlmKey =
    options.hasLlmKey ?? (env["LLM_API_KEY"]?.trim().length ?? 0) > 0;

  if ((url.length > 0) !== (token.length > 0)) {
    throw new Error(
      "Both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be set together.",
    );
  }

  if (url.length > 0 && token.length > 0) {
    if (isProduction && !url.startsWith("https://")) {
      throw new Error("UPSTASH_REDIS_REST_URL must use https:// in production.");
    }
    const config: UpstashStoreConfig = {
      url,
      token,
      ...(options.fetchFn !== undefined ? { fetchFn: options.fetchFn } : {}),
      ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
    };
    return {
      cache: createUpstashPackCache(config),
      counters: createUpstashCounterStore(config),
      persistent: true,
    };
  }

  if (isProduction && hasLlmKey) {
    console.warn(
      "[upstashStore] UPSTASH_REDIS_REST_URL/TOKEN not set; falling back to in-memory AI pack cache and rate-limit counters.",
    );
  }

  return {
    cache: createMemoryPackCache(),
    counters: createMemoryCounterStore(),
    persistent: false,
  };
}
