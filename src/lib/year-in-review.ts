import { useSyncExternalStore } from "react";
import type { ActualPlayback } from "./playback-history";

/**
 * Year in review, built only from what Harbor sees on this computer.
 * Playback progress adds watched minutes to a small per-day log in localStorage.
 * Nothing is sent anywhere, and the log can be cleared in Settings.
 */
const KEY = "harbor.year-in-review.v1";
const MAX_JUMP_MS = 10 * 60 * 1000;
const KEEP_DAYS = 800;

export type DayEntry = { name: string; type: string; poster?: string; ms: number };
export type DayLog = Record<string, Record<string, DayEntry>>;

const listeners = new Set<() => void>();
let version = 0;
const lastPosition = new Map<string, number>();

function readLog(): DayLog {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" ? (parsed as DayLog) : {};
  } catch {
    return {};
  }
}

function writeLog(log: DayLog): void {
  const days = Object.keys(log).sort();
  for (const day of days.slice(0, Math.max(0, days.length - KEEP_DAYS))) delete log[day];
  try {
    localStorage.setItem(KEY, JSON.stringify(log));
  } catch {
    /* storage full or blocked: skip this update */
  }
  version++;
  listeners.forEach((fn) => fn());
}

export function localDay(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Called for every saved progress sample. Only forward progress inside one session counts. */
export function noteYearWatch(playback: ActualPlayback, now = Date.now()): void {
  try {
    const meta = playback.src.meta;
    if (!meta?.id || playback.src.officialBroadcast) return;
    const session = `${playback.id}|${playback.actor.profileId}`;
    const previous = lastPosition.get(session);
    lastPosition.set(session, playback.positionMs);
    if (lastPosition.size > 40) lastPosition.delete(lastPosition.keys().next().value as string);
    if (previous === undefined) return;
    const delta = playback.positionMs - previous;
    if (delta <= 0 || delta > MAX_JUMP_MS) return;
    const log = readLog();
    const day = localDay(now);
    const entries = (log[day] ??= {});
    const entry = (entries[meta.id] ??= { name: meta.name, type: String(meta.type), poster: meta.poster, ms: 0 });
    entry.ms += delta;
    entry.name = meta.name || entry.name;
    writeLog(log);
  } catch {
    /* the review must never break playback */
  }
}

export function clearYearLog(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  version++;
  listeners.forEach((fn) => fn());
}

export type YearReview = {
  year: number;
  totalMs: number;
  hours: number;
  daysWatched: number;
  titles: number;
  movieMs: number;
  seriesMs: number;
  longestStreak: number;
  busiestDay: { day: string; ms: number } | null;
  busiestMonth: { month: number; ms: number } | null;
  busiestWeekday: { weekday: number; ms: number } | null;
  top: Array<{ id: string; name: string; type: string; poster?: string; ms: number }>;
};

export function yearsWithData(log: DayLog): number[] {
  return [...new Set(Object.keys(log).map((day) => Number(day.slice(0, 4))))].sort((a, b) => b - a);
}

export function computeYearReview(log: DayLog, year: number, topCount = 5): YearReview {
  const perTitle = new Map<string, { name: string; type: string; poster?: string; ms: number }>();
  const dayTotals = new Map<string, number>();
  const months = new Array<number>(12).fill(0);
  const weekdays = new Array<number>(7).fill(0);
  let movieMs = 0;
  let seriesMs = 0;
  for (const [day, titles] of Object.entries(log)) {
    if (!day.startsWith(`${year}-`)) continue;
    let total = 0;
    for (const [id, entry] of Object.entries(titles)) {
      if (!(entry.ms > 0)) continue;
      total += entry.ms;
      const row = perTitle.get(id) ?? { name: entry.name, type: entry.type, poster: entry.poster, ms: 0 };
      row.ms += entry.ms;
      perTitle.set(id, row);
      if (entry.type === "movie") movieMs += entry.ms;
      else seriesMs += entry.ms;
    }
    if (total <= 0) continue;
    dayTotals.set(day, total);
    const date = new Date(`${day}T12:00:00`);
    months[date.getMonth()] += total;
    weekdays[date.getDay()] += total;
  }
  const days = [...dayTotals.keys()].sort();
  let longest = 0;
  let run = 0;
  let prev = 0;
  for (const day of days) {
    const at = Date.parse(`${day}T12:00:00Z`);
    run = prev && Math.round((at - prev) / 86_400_000) === 1 ? run + 1 : 1;
    prev = at;
    longest = Math.max(longest, run);
  }
  const best = (values: number[]) => {
    const ms = Math.max(...values);
    return ms > 0 ? { index: values.indexOf(ms), ms } : null;
  };
  const busiestDay = [...dayTotals.entries()].sort((a, b) => b[1] - a[1])[0];
  const month = best(months);
  const weekday = best(weekdays);
  const totalMs = [...dayTotals.values()].reduce((sum, ms) => sum + ms, 0);
  return {
    year,
    totalMs,
    hours: Math.round((totalMs / 3_600_000) * 10) / 10,
    daysWatched: days.length,
    titles: perTitle.size,
    movieMs,
    seriesMs,
    longestStreak: longest,
    busiestDay: busiestDay ? { day: busiestDay[0], ms: busiestDay[1] } : null,
    busiestMonth: month ? { month: month.index, ms: month.ms } : null,
    busiestWeekday: weekday ? { weekday: weekday.index, ms: weekday.ms } : null,
    top: [...perTitle.entries()]
      .map(([id, row]) => ({ id, ...row }))
      .sort((a, b) => b.ms - a.ms)
      .slice(0, topCount),
  };
}

export function useYearLog(): DayLog {
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => version,
    () => 0,
  );
  return readLog();
}
