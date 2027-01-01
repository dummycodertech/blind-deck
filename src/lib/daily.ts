import type { TwoBucketId } from "../engine/types.ts";
import type { PackIndexEntry } from "../schemas/pack.ts";

// >>> DAILY DECK CONSTANTS
export const DAILY_TIMEZONE = "Asia/Kolkata";
export const DAILY_STORAGE_KEY = "blind-deck:daily:v1";

export interface DailyProgress {
  date: string;
  packId: string;
  packSlug: string;
  packVersion: number;
  choices: TwoBucketId[];
  completed: boolean;
  sequence: string[];
}

// >>> DATE FORMATTING (ASIA/KOLKATA)
export function getDailyDateString(
  now: Date = new Date(),
  timeZone: string = DAILY_TIMEZONE,
): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "2027";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

// >>> DETERMINISTIC PACK ROTATION
function comparePackById(a: PackIndexEntry, b: PackIndexEntry): number {
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

function dateStringToEpochDay(dateString: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  if (match === null) {
    return 0;
  }
  const year = Number.parseInt(match[1] ?? "2027", 10);
  const month = Number.parseInt(match[2] ?? "1", 10);
  const day = Number.parseInt(match[3] ?? "1", 10);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function selectDailyPack(
  packs: readonly PackIndexEntry[],
  dateString: string,
): PackIndexEntry | null {
  const eligible = packs
    .filter(
      (entry) =>
        entry.modeType === "entity_pool" &&
        entry.compatibleModes.includes("keep_cut"),
    )
    .sort(comparePackById);

  if (eligible.length === 0) {
    return null;
  }

  const epochDay = dateStringToEpochDay(dateString);
  const index = ((epochDay % eligible.length) + eligible.length) % eligible.length;
  return eligible[index] ?? null;
}

// >>> LETTER-ONLY SHARE TEXT
export function formatDailyResultText(
  dateString: string,
  sequence: readonly string[],
): string {
  // Exact two spaces after date, letters only (SPEC section 8).
  return `Daily ${dateString}  ${sequence.join(" ")}`;
}

// >>> PERSISTENCE (RESUME MID-ROUND EVEN PAST MIDNIGHT)
function isValidProgress(value: unknown): value is DailyProgress {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate["date"] !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(candidate["date"]) ||
    typeof candidate["packId"] !== "string" ||
    typeof candidate["packSlug"] !== "string" ||
    typeof candidate["packVersion"] !== "number" ||
    !Number.isInteger(candidate["packVersion"]) ||
    candidate["packVersion"] < 1 ||
    !Array.isArray(candidate["choices"]) ||
    typeof candidate["completed"] !== "boolean" ||
    !Array.isArray(candidate["sequence"])
  ) {
    return false;
  }
  const validChoices = candidate["choices"].every(
    (entry) => entry === "keep" || entry === "cut",
  );
  const validSequence = candidate["sequence"].every(
    (entry) => typeof entry === "string" && /^[A-Z]+$/.test(entry),
  );
  return validChoices && validSequence;
}

export function loadDailyProgress(storage?: Storage | null): DailyProgress | null {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;
  if (target === null) {
    return null;
  }
  try {
    const raw = target.getItem(DAILY_STORAGE_KEY);
    if (raw === null) {
      return null;
    }
    const parsed = JSON.parse(raw) as unknown;
    return isValidProgress(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveDailyProgress(
  progress: DailyProgress,
  storage?: Storage | null,
): void {
  const target =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;
  if (target === null) {
    return;
  }
  try {
    target.setItem(DAILY_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function resolveDailyProgressForToday(
  saved: DailyProgress | null,
  todayDate: string,
): DailyProgress | null {
  if (saved === null) {
    return null;
  }
  // An in-progress round keeps its start date even past midnight (Decision #10).
  if (!saved.completed) {
    return saved;
  }
  // A completed round stays shown only for the same day.
  if (saved.date === todayDate) {
    return saved;
  }
  return null;
}
