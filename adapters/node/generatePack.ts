import { z } from "zod";
import { slugifyIdentifier } from "../../src/lib/customPacks.ts";
import type { Pack } from "../../src/schemas/pack.ts";
import { sanitizeTags } from "../../src/utils/sanitizePlayCard.ts";
import { validateAiGeneratedPack } from "./aiValidator.ts";
import type { LlmClient } from "./llmClient.ts";
import {
  buildPackCacheKey,
  createMemoryCounterStore,
  createMemoryPackCache,
  getUtcDayKey,
  type GenerationCounterStore,
  type PackCache,
} from "./packCache.ts";

// >>> CONSTANTS AND SCHEMAS
export const PER_IP_DAILY_CAP = 5;
export const DEFAULT_GLOBAL_DAILY_CAP = 100;

export const GeneratePackRequestSchema = z.object({
  topic: z.string().trim().min(1, "Topic is required").max(60, "Topic must be 60 chars or fewer"),
  modeType: z.enum(["entity_pool", "slot_blueprint"]),
  regenerate: z.boolean().optional(),
});

export const ReportPackRequestSchema = z.object({
  slug: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(1).max(200),
});

export type GeneratePackServiceResult =
  | {
      ok: true;
      status: 200;
      pack: Pack;
      cached: boolean;
      regenerated: boolean;
    }
  | {
      ok: false;
      status: 400 | 422 | 429 | 502 | 503;
      code: string;
      message: string;
      errors?: string[];
    };

export interface GeneratePackServiceDeps {
  llmClient: LlmClient | null;
  cache?: PackCache;
  counters?: GenerationCounterStore;
  perIpDailyCap?: number;
  globalDailyCap?: number;
  now?: () => number;
}

export interface GeneratePackService {
  generate: (rawBody: unknown, clientIp: string) => Promise<GeneratePackServiceResult>;
  report: (rawBody: unknown) => { ok: true; slug: string; count: number } | { ok: false; status: 400; message: string };
  getReportCount: (slug: string) => number;
}

// >>> SERVICE FACTORY
export function createGeneratePackService(
  deps: GeneratePackServiceDeps,
): GeneratePackService {
  const cache = deps.cache ?? createMemoryPackCache();
  const counters = deps.counters ?? createMemoryCounterStore();
  const perIpDailyCap = deps.perIpDailyCap ?? PER_IP_DAILY_CAP;
  const globalDailyCap = deps.globalDailyCap ?? DEFAULT_GLOBAL_DAILY_CAP;
  const now = deps.now ?? (() => Date.now());
  const reportCounts = new Map<string, number>();

  async function attemptGenerate(
    llmClient: LlmClient,
    topic: string,
    slug: string,
    modeType: Pack["modeType"],
    previousErrors?: string[],
  ): Promise<{ ok: true; pack: Pack } | { ok: false; errors: string[]; upstreamError?: boolean }> {
    let rawText: string;
    try {
      rawText = await llmClient.generatePackJson({
        topic,
        slug,
        modeType,
        ...(previousErrors !== undefined ? { previousErrors } : {}),
      });
    } catch (err) {
      return {
        ok: false,
        upstreamError: true,
        errors: [err instanceof Error ? err.message : "LLM request failed"],
      };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText) as unknown;
    } catch {
      return { ok: false, errors: ["Model response was not valid JSON."] };
    }

    const validated = validateAiGeneratedPack(parsedJson, { slug, modeType });
    if (!validated.ok) {
      return { ok: false, errors: validated.errors };
    }
    const sanitizedPack: Pack =
      validated.pack.modeType === "entity_pool"
        ? {
            ...validated.pack,
            items: validated.pack.items.map((item) => ({
              ...item,
              tags: sanitizeTags(item.tags),
            })),
          }
        : validated.pack;
    return { ok: true, pack: sanitizedPack };
  }

  return {
    async generate(rawBody: unknown, clientIp: string): Promise<GeneratePackServiceResult> {
      const parsedReq = GeneratePackRequestSchema.safeParse(rawBody);
      if (!parsedReq.success) {
        return {
          ok: false,
          status: 400,
          code: "INVALID_REQUEST",
          message: parsedReq.error.issues[0]?.message ?? "Invalid generate-pack request",
        };
      }

      if (deps.llmClient === null) {
        return {
          ok: false,
          status: 503,
          code: "AI_NOT_CONFIGURED",
          message: "AI pack generator is not configured on this server.",
        };
      }

      const { topic, modeType, regenerate = false } = parsedReq.data;
      const slug = slugifyIdentifier(topic, "ai-pack");
      const cacheKey = buildPackCacheKey(slug, modeType);

      // Cache hit skips both LLM call and daily quota increment.
      if (!regenerate) {
        const cached = await cache.get(cacheKey);
        if (cached !== null) {
          return {
            ok: true,
            status: 200,
            pack: cached,
            cached: true,
            regenerated: false,
          };
        }
      }

      const dayKey = getUtcDayKey(now());
      const quota = await counters.incrementAndCheck(
        dayKey,
        clientIp,
        perIpDailyCap,
        globalDailyCap,
      );
      if (!quota.allowed) {
        return {
          ok: false,
          status: 429,
          code: quota.reason ?? "RATE_LIMITED",
          message: "Try a ready-made pack",
        };
      }

      const first = await attemptGenerate(deps.llmClient, topic, slug, modeType);
      if (first.ok) {
        await cache.set(cacheKey, first.pack);
        return {
          ok: true,
          status: 200,
          pack: first.pack,
          cached: false,
          regenerated: regenerate,
        };
      }
      if (first.upstreamError === true) {
        return {
          ok: false,
          status: 502,
          code: "LLM_UPSTREAM_ERROR",
          message: first.errors[0] ?? "AI provider failed",
        };
      }

      // Retry once with validation errors passed strictly as data.
      const retry = await attemptGenerate(
        deps.llmClient,
        topic,
        slug,
        modeType,
        first.errors,
      );
      if (retry.ok) {
        await cache.set(cacheKey, retry.pack);
        return {
          ok: true,
          status: 200,
          pack: retry.pack,
          cached: false,
          regenerated: regenerate,
        };
      }
      if (retry.upstreamError === true) {
        return {
          ok: false,
          status: 502,
          code: "LLM_UPSTREAM_ERROR",
          message: retry.errors[0] ?? "AI provider failed",
        };
      }

      return {
        ok: false,
        status: 422,
        code: "INVALID_AI_OUTPUT",
        message: "Generated pack failed validation after retry.",
        errors: retry.errors,
      };
    },

    report(rawBody: unknown) {
      const parsed = ReportPackRequestSchema.safeParse(rawBody);
      if (!parsed.success) {
        return {
          ok: false,
          status: 400,
          message: parsed.error.issues[0]?.message ?? "Invalid report request",
        };
      }
      const nextCount = (reportCounts.get(parsed.data.slug) ?? 0) + 1;
      reportCounts.set(parsed.data.slug, nextCount);
      return { ok: true, slug: parsed.data.slug, count: nextCount };
    },

    getReportCount: (slug: string) => reportCounts.get(slug) ?? 0,
  };
}
