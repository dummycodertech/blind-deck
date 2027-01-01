import type { Pack } from "../../src/schemas/pack.ts";

// >>> INTERFACES (SWAP FOR EXTERNAL FREE STORE ON RENDER IN PHASE 7)
export interface PackCache {
  get: (key: string) => Promise<Pack | null>;
  set: (key: string, pack: Pack) => Promise<void>;
  delete: (key: string) => Promise<void>;
}

export interface CounterCheckResult {
  allowed: boolean;
  ipCount: number;
  globalCount: number;
  reason?: "IP_DAILY_CAP" | "GLOBAL_DAILY_CAP";
}

export interface GenerationCounterStore {
  incrementAndCheck: (
    dayKey: string,
    clientIp: string,
    perIpCap: number,
    globalCap: number,
  ) => Promise<CounterCheckResult>;
}

// >>> DAY KEY HELPER
export function getUtcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function buildPackCacheKey(slug: string, modeType: Pack["modeType"]): string {
  return `${modeType}:${slug}`;
}

// >>> IN-MEMORY DEV IMPLEMENTATIONS
export function createMemoryPackCache(): PackCache {
  const store = new Map<string, Pack>();
  return {
    async get(key: string): Promise<Pack | null> {
      return store.get(key) ?? null;
    },
    async set(key: string, pack: Pack): Promise<void> {
      store.set(key, pack);
    },
    async delete(key: string): Promise<void> {
      store.delete(key);
    },
  };
}

export function createMemoryCounterStore(): GenerationCounterStore {
  const byDayGlobal = new Map<string, number>();
  const byDayIp = new Map<string, number>();

  function pruneOldDays(activeDay: string): void {
    for (const key of byDayGlobal.keys()) {
      if (key !== activeDay) byDayGlobal.delete(key);
    }
    for (const key of byDayIp.keys()) {
      if (!key.startsWith(`${activeDay}|`)) byDayIp.delete(key);
    }
  }

  return {
    async incrementAndCheck(
      dayKey: string,
      clientIp: string,
      perIpCap: number,
      globalCap: number,
    ): Promise<CounterCheckResult> {
      pruneOldDays(dayKey);
      const ipKey = `${dayKey}|${clientIp}`;
      const currentGlobal = byDayGlobal.get(dayKey) ?? 0;
      const currentIp = byDayIp.get(ipKey) ?? 0;

      if (currentGlobal >= globalCap) {
        return {
          allowed: false,
          ipCount: currentIp,
          globalCount: currentGlobal,
          reason: "GLOBAL_DAILY_CAP",
        };
      }
      if (currentIp >= perIpCap) {
        return {
          allowed: false,
          ipCount: currentIp,
          globalCount: currentGlobal,
          reason: "IP_DAILY_CAP",
        };
      }

      const nextGlobal = currentGlobal + 1;
      const nextIp = currentIp + 1;
      byDayGlobal.set(dayKey, nextGlobal);
      byDayIp.set(ipKey, nextIp);
      return {
        allowed: true,
        ipCount: nextIp,
        globalCount: nextGlobal,
      };
    },
  };
}
