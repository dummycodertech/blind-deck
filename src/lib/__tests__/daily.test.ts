import { describe, expect, it } from "vitest";
import type { PackIndexEntry } from "../../schemas/pack.ts";
import {
  formatDailyResultText,
  getDailyDateString,
  loadDailyProgress,
  resolveDailyProgressForToday,
  saveDailyProgress,
  selectDailyPack,
  type DailyProgress,
} from "../daily.ts";

// >>> FIXTURES
const PACKS: PackIndexEntry[] = [
  {
    id: "ipl-legends",
    slug: "ipl-legends",
    version: 2,
    title: "IPL Legends",
    description: "IPL pack.",
    basis: "taste",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut"],
    itemCount: 36,
  },
  {
    id: "fast-food",
    slug: "fast-food",
    version: 2,
    title: "Fast Food",
    description: "Food pack.",
    basis: "taste",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut"],
    itemCount: 36,
  },
  {
    id: "anime-fighters",
    slug: "anime-fighters",
    version: 1,
    title: "Anime Fighters",
    description: "Anime pack.",
    basis: "taste",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut"],
    itemCount: 36,
  },
];

function makeMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (idx) => Array.from(data.keys())[idx] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

// >>> TESTS
describe("Daily Deck helpers", () => {
  it("formats dates in Asia/Kolkata across the UTC+05:30 midnight boundary", () => {
    expect(getDailyDateString(new Date("2027-01-14T18:29:59Z"))).toBe("2027-01-14");
    expect(getDailyDateString(new Date("2027-01-14T18:30:00Z"))).toBe("2027-01-15");
  });

  it("rotates curated keep_cut packs deterministically regardless of input order", () => {
    const reversed = PACKS.slice().reverse();
    const d1 = selectDailyPack(PACKS, "2027-01-15");
    const d1Rev = selectDailyPack(reversed, "2027-01-15");
    expect(d1).toEqual(d1Rev);

    const seen = new Set([
      selectDailyPack(PACKS, "2027-01-15")?.id,
      selectDailyPack(PACKS, "2027-01-16")?.id,
      selectDailyPack(PACKS, "2027-01-17")?.id,
    ]);
    expect(seen.size).toBe(3);

    expect(selectDailyPack([], "2027-01-15")).toBeNull();
  });

  it("formats exact letter-only Daily text with two spaces and zero emojis", () => {
    const text = formatDailyResultText("2027-01-15", [
      "K", "K", "C", "K", "C", "C", "K", "C", "C", "K",
    ]);
    expect(text).toBe("Daily 2027-01-15  K K C K C C K C C K");
    expect(/\p{Extended_Pictographic}/u.test(text)).toBe(false);
  });

  it("saves progress, preserves an in-progress round past midnight, and tolerates throwing storage", () => {
    const storage = makeMemoryStorage();
    const inProgress: DailyProgress = {
      date: "2027-01-14",
      packId: "anime-fighters",
      packSlug: "anime-fighters",
      packVersion: 1,
      choices: ["keep", "cut", "keep"],
      completed: false,
      sequence: ["K", "C", "K"],
    };

    saveDailyProgress(inProgress, storage);
    const loaded = loadDailyProgress(storage);
    expect(loaded).toEqual(inProgress);

    // Past midnight, in-progress round still resumes with its start date (2027-01-14).
    expect(resolveDailyProgressForToday(loaded, "2027-01-15")).toEqual(inProgress);

    const completed: DailyProgress = {
      ...inProgress,
      completed: true,
    };
    saveDailyProgress(completed, storage);
    expect(resolveDailyProgressForToday(completed, "2027-01-14")).toEqual(completed);
    expect(resolveDailyProgressForToday(completed, "2027-01-15")).toBeNull();

    const throwingStorage: Storage = {
      length: 0,
      clear: () => { throw new Error("blocked"); },
      getItem: () => { throw new Error("blocked"); },
      key: () => null,
      removeItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };
    expect(() => saveDailyProgress(completed, throwingStorage)).not.toThrow();
    expect(loadDailyProgress(throwingStorage)).toBeNull();
  });
});
