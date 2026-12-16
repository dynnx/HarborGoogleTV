import { setItemWithRecovery } from "@/lib/storage-recovery";

// How many chapters were finished each day, by profile.
const KEY = "harbor.mangaread.days.v1.";
const DAYS_KEPT = 400;

export type ReadingDays = Record<string, number>;

/** The day by the reader's own clock. */
export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function daysBefore(date: Date, count: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - count);
}

export function readingDays(pid: string): ReadingDays {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY + pid) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as ReadingDays) : {};
  } catch {
    return {};
  }
}

export function noteChapterFinished(pid: string, now = new Date()): void {
  const days = readingDays(pid);
  const today = dayKey(now);
  days[today] = (days[today] ?? 0) + 1;
  const kept = Object.entries(days).sort().slice(-DAYS_KEPT);
  try {
    setItemWithRecovery(KEY + pid, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    /* the chapter is marked read all the same */
  }
}

/** Days in a row with a chapter finished. Today not being one yet doesn't break it. */
export function readingStreak(days: ReadingDays, now = new Date()): number {
  const start = days[dayKey(now)] ? 0 : 1;
  let count = 0;
  while (days[dayKey(daysBefore(now, start + count))]) count += 1;
  return count;
}

export function lastDays(
  days: ReadingDays,
  count: number,
  now = new Date(),
): Array<{ date: Date; chapters: number }> {
  return Array.from({ length: count }, (_, i) => {
    const date = daysBefore(now, count - 1 - i);
    return { date, chapters: days[dayKey(date)] ?? 0 };
  });
}
