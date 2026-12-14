import { applyCalendarFilter, type CalendarFilter, type CalendarItem } from "@/lib/calendar-core";
import { buildMonthCells, calendarEpisodeHint, calendarToMeta } from "@/views/calendar/utils";
import type { Cell } from "@/views/calendar/types";

export type BpCalendarSource = "releases" | "library" | "trakt" | "anticipated" | "simkl";
export type BpCalendarScope = "all" | BpCalendarSource;
export type BpCalendarEntry = CalendarItem & { source: BpCalendarSource };
export type BpMonth = { year: number; month: number };

/** Whole weeks covering the month, without a last week that holds none of its days. */
export function monthWeeks({ year, month }: BpMonth, mondayFirst: boolean): Cell[] {
  const cells = buildMonthCells(year, month, mondayFirst);
  while (cells.length > 7 && !cells.slice(-7).some((cell) => cell.inMonth)) cells.length -= 7;
  return cells;
}

export function addMonths({ year, month }: BpMonth, by: number): BpMonth {
  const at = year * 12 + month + by;
  return { year: Math.floor(at / 12), month: ((at % 12) + 12) % 12 };
}

export function monthOf(iso: string): BpMonth {
  const [year, month] = iso.split("-").map(Number);
  return { year, month: month - 1 };
}

export function sameMonth(a: BpMonth, b: BpMonth): boolean {
  return a.year === b.year && a.month === b.month;
}

export function addDays(iso: string, by: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const at = new Date(y, m - 1, d + by);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

export type BpDayMove = "next" | "previous" | "up" | "down";

/**
 * The day an arrow leads to. Days of the neighbouring months shown at either end
 * lead into those months, and past the left or right edge the page turns while the
 * week stays the same. Null means the ring leaves the grid upwards.
 */
export function stepDay(
  at: BpMonth,
  iso: string,
  move: BpDayMove,
  mondayFirst: boolean,
): string | null {
  const cells = monthWeeks(at, mondayFirst);
  const index = cells.findIndex((cell) => cell.iso === iso);
  if (index < 0) return null;
  if (move === "up") return cells[index - 7]?.inMonth ? cells[index - 7].iso : null;
  if (move === "down") return addDays(iso, 7);

  const by = move === "next" ? 1 : -1;
  const edge = move === "next" ? 6 : 0;
  if (index % 7 !== edge) return cells[index + by].iso;

  const turned = monthWeeks(addMonths(at, by), mondayFirst);
  const week = Math.min(Math.floor(index / 7), turned.length / 7 - 1);
  const row = turned.slice(week * 7, week * 7 + 7).filter((cell) => cell.inMonth);
  return row[move === "next" ? 0 : row.length - 1].iso;
}

export type BpEntryText = {
  title: string;
  season: number | null;
  episode: number | null;
  episodeTitle: string;
};

export function entryText(item: CalendarItem): BpEntryText {
  const hint = calendarEpisodeHint(item);
  return {
    title: calendarToMeta(item).name,
    season: hint?.season ?? null,
    episode: hint?.episode ?? null,
    episodeTitle: / S\d{2,}E\d{2,}: (.+)$/.exec(item.name)?.[1] ?? "",
  };
}

function dayTitleKey(item: CalendarItem, title: string): string {
  const name = title.toLowerCase();
  return `${item.type}|${name.replace(/[^\p{L}\p{N}]+/gu, "") || name}|${item.releaseDate}`;
}

/**
 * Every feed in one list. The same release reaches us under different ids (a TMDB
 * premiere, the saved show's first episode), so it is matched by title and day, and
 * the copy that knows its episode is the one kept.
 */
export function mergeFeeds(feeds: BpCalendarEntry[][]): BpCalendarEntry[] {
  const seen = new Set<string>();
  const withEpisode = new Set<string>();
  const kept: Array<{ entry: BpCalendarEntry; key: string; numbered: boolean }> = [];
  for (const entry of feeds.flat()) {
    const { title, season, episode } = entryText(entry);
    const key = dayTitleKey(entry, title);
    const numbered = episode !== null;
    const exact = `${key}|${season}|${episode}`;
    if (seen.has(exact)) continue;
    seen.add(exact);
    if (numbered) withEpisode.add(key);
    kept.push({ entry, key, numbered });
  }
  return sortEntries(
    kept.filter((one) => one.numbered || !withEpisode.has(one.key)).map((one) => one.entry),
  );
}

export function sortEntries(entries: BpCalendarEntry[]): BpCalendarEntry[] {
  // Within a day, timed releases follow the ones that are simply out that day.
  return [...entries].sort(
    (a, b) =>
      a.releaseDate.localeCompare(b.releaseDate) || (a.releaseAtMs ?? 0) - (b.releaseAtMs ?? 0),
  );
}

export function filterEntries(
  entries: BpCalendarEntry[],
  media: CalendarFilter,
  hideAnime: boolean,
): BpCalendarEntry[] {
  const allowed = hideAnime ? entries.filter((entry) => !entry.isAnime) : entries;
  return applyCalendarFilter(allowed, media) as BpCalendarEntry[];
}

export function entriesByDay(entries: BpCalendarEntry[]): Map<string, BpCalendarEntry[]> {
  const days = new Map<string, BpCalendarEntry[]>();
  for (const entry of entries) {
    const day = days.get(entry.releaseDate);
    if (day) day.push(entry);
    else days.set(entry.releaseDate, [entry]);
  }
  return days;
}

/** One entry per title, so a show with two episodes on a day is one picture. */
export function dayTitles(entries: BpCalendarEntry[]): BpCalendarEntry[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const id = calendarToMeta(entry).id;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

const TMDB_SIZE = /\/t\/p\/(?:w\d+|h\d+|original)\//;

/** A day's posters are drawn thumbnail-sized, and TMDB has a size for that. */
export function dayThumb(poster: string): string {
  return poster.replace(TMDB_SIZE, "/t/p/w92/");
}
