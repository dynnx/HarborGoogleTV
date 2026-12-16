import type { MangaFavEntry } from "@/lib/manga-favorites";
import type { MangaProgressEntry } from "@/lib/manga-progress";
import type { MangaListing } from "./directory";
import type { MangaChapter } from "./model";
import { mangaTitleKey } from "./title";

// Watches the manga being read or saved for chapters that came out since.

export const CHECK_EVERY_MS = 3 * 3_600_000;
export const TITLES_CHECKED = 60;
// A title left alone this long isn't being read any more.
const READING_FOR_MS = 150 * 86_400_000;
const UPDATES_KEPT = 100;
const CHAPTERS_KEPT = 60;
const KEY = "harbor.manga.updates.v1.";

export type FollowedTitle = { id: string; title: string; cover?: string };
type NewChapter = { id: string; n: number };

export type MangaUpdate = FollowedTitle & {
  /** The newest chapter there was before. */
  base: number;
  chapters: NewChapter[];
  foundAt: number;
};

export type MangaUpdates = {
  known: Record<string, number>;
  updates: MangaUpdate[];
  checkedAt: number;
};

const NONE: MangaUpdates = { known: {}, updates: [], checkedAt: 0 };

/** One copy of each series: where it was last read, else where it was saved. */
export function followedTitles(
  progress: MangaProgressEntry[],
  favorites: Iterable<MangaFavEntry>,
  links: Readonly<Record<string, MangaListing>>,
  now: number,
): FollowedTitle[] {
  const seen = new Set<string>();
  const read = progress
    .filter((e) => e.updatedAt > now - READING_FOR_MS && e.titleStatus !== "completed")
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const saved = [...favorites].sort((a, b) => b.addedAt - a.addedAt);
  return [...read, ...saved]
    .filter((entry) => {
      const keys = [links[entry.id]?.key, mangaTitleKey(entry.title), entry.id].filter(Boolean);
      const known = keys.some((key) => seen.has(key as string));
      for (const key of keys) seen.add(key as string);
      return !known;
    })
    .map(({ id, title, cover }) => ({ id, title, cover }));
}

function numbered(chapters: MangaChapter[]): NewChapter[] {
  return chapters.flatMap((chapter) => {
    const n = chapter.chapter ? Number(chapter.chapter) : NaN;
    return Number.isFinite(n) ? [{ id: chapter.id, n }] : [];
  });
}

/**
 * Notes what a source has of a title now. A title met for the first time only sets
 * the mark to measure from. `news` holds the chapters nobody was told about yet.
 */
export function takeChapters(
  held: MangaUpdates,
  title: FollowedTitle,
  chapters: MangaChapter[],
  now: number,
): { next: MangaUpdates; news: NewChapter[] } {
  const all = numbered(chapters);
  if (all.length === 0) return { next: held, news: [] };
  const latest = Math.max(...all.map((c) => c.n));
  const before = held.known[title.id];
  if (before !== undefined && latest <= before) return { next: held, news: [] };
  const known = { ...held.known, [title.id]: latest };
  if (before === undefined) return { next: { ...held, known }, news: [] };
  const base = held.updates.find((u) => u.id === title.id)?.base ?? before;
  // Several groups can release the same chapter.
  const seen = new Set<number>();
  const fresh = all
    .filter(({ n }) => n > base && !seen.has(n) && !!seen.add(n))
    .sort((a, b) => a.n - b.n);
  const update = { ...title, base, chapters: fresh.slice(-CHAPTERS_KEPT), foundAt: now };
  return {
    next: {
      ...held,
      known,
      updates: [update, ...held.updates.filter((u) => u.id !== title.id)].slice(0, UPDATES_KEPT),
    },
    news: fresh.filter(({ n }) => n > before),
  };
}

/** The new chapters of a title that are still to be read. */
export function unreadOf(
  update: MangaUpdate,
  readIds: ReadonlySet<string>,
  place: MangaProgressEntry | undefined,
): NewChapter[] {
  const at = place?.chapterNumber ? Number(place.chapterNumber) : NaN;
  return update.chapters.filter(({ id, n }) => {
    if (readIds.has(id)) return false;
    if (!Number.isFinite(at)) return true;
    return n > at || (n === at && !place?.completed);
  });
}

export function readUpdates(pid: string): MangaUpdates {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + pid) || "null") as MangaUpdates | null;
    return raw && Array.isArray(raw.updates) && raw.known ? { ...NONE, ...raw } : NONE;
  } catch {
    return NONE;
  }
}

const listeners = new Set<() => void>();

export function saveUpdates(pid: string, next: MangaUpdates): void {
  try {
    localStorage.setItem(KEY + pid, JSON.stringify(next));
  } catch {
    /* found again at the next check */
  }
  for (const fn of listeners) fn();
}

export function subscribeUpdates(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function dismissUpdate(pid: string, id: string): void {
  const held = readUpdates(pid);
  saveUpdates(pid, { ...held, updates: held.updates.filter((u) => u.id !== id) });
}

type Check = {
  pid: string;
  titles: FollowedTitle[];
  chaptersOf: (id: string) => Promise<MangaChapter[]>;
  isRead: (id: string, chapter: NewChapter) => boolean;
  now?: () => number;
};

const AT_ONCE = 4;

/** Asks for every title's chapters. Resolves with the titles that have something new to read. */
export async function checkNewChapters({
  pid,
  titles,
  chaptersOf,
  isRead,
  now = Date.now,
}: Check): Promise<Array<{ title: FollowedTitle; chapters: NewChapter[] }>> {
  const queue = titles.slice(0, TITLES_CHECKED);
  const found: Array<{ title: FollowedTitle; chapters: NewChapter[] }> = [];
  let answered = 0;
  const worker = async () => {
    for (let title = queue.shift(); title; title = queue.shift()) {
      const chapters = await chaptersOf(title.id).catch(() => []);
      if (chapters.length === 0) continue;
      answered += 1;
      const { next, news } = takeChapters(readUpdates(pid), title, chapters, now());
      saveUpdates(pid, next);
      const id = title.id;
      const untold = news.filter((chapter) => !isRead(id, chapter));
      if (untold.length > 0) found.push({ title, chapters: untold });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  // With nothing answering the connection is down: ask again soon.
  if (answered > 0) saveUpdates(pid, { ...readUpdates(pid), checkedAt: now() });
  return found;
}
