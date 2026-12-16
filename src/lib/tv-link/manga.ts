import type { MangaFavEntry } from "@/lib/manga-favorites";
import type { MangaProgressEntry } from "@/lib/manga-progress";
import type { MangaListing } from "@/lib/manga/directory";
import { cleanNumber, cleanText } from "./types";

// Follows and reading places kept the same on an iPhone and this television. Both
// sides keep when a title was read, saved or taken off, and whatever happened last
// wins, so it doesn't matter how often or in which order they talk.

const READING_LIMIT = 60;
const FOLLOW_LIMIT = 200;
const REMOVALS_KEPT_MS = 90 * 86_400_000;
const REMOVALS_KEPT = 300;
// Half a second either way is the same moment, rounded.
const SAME_MOMENT_MS = 500;
/** Where a title is kept that no source here has been matched to yet. */
const UNSOURCED = "al::";

export type MangaList = "f" | "r";
export type Removals = Record<string, number>;

export type LinkManga = {
  /** The id both apps know the title by, when it comes from an extension. */
  id: string | null;
  al: number | null;
  mal: number | null;
  title: string;
  cover: string | null;
  at: number;
  reading: {
    chapter: string | null;
    label: string;
    /** 0-based. */
    page: number;
    pages: number;
    done: boolean;
  } | null;
};

export type MangaShelf = {
  reading: () => MangaProgressEntry[];
  saveReading: (entry: MangaProgressEntry) => void;
  dropReading: (id: string) => void;
  follows: () => MangaFavEntry[];
  addFollow: (entry: { id: string; title: string; cover?: string; sourceId?: string }) => void;
  dropFollow: (entry: MangaFavEntry) => void;
  removals: () => Removals;
  saveRemovals: (next: Removals) => void;
  listing: (id: string) => MangaListing | null;
  link: (id: string, listing: MangaListing) => void;
  /** Ids of the sources installed here. */
  sources: () => Set<string>;
};

/** "sx:comix~abc" on the iPhone is "sx-comix::abc" here. */
export function toLocalId(shared: string): string | null {
  const match = /^sx:([^~]+)~([\s\S]+)$/.exec(shared);
  return match ? `sx-${match[1].toLowerCase()}::${match[2]}` : null;
}

export function toSharedId(local: string): string | null {
  const match = /^sx-([^:]+)::([\s\S]+)$/.exec(local);
  return match ? `sx:${match[1]}~${match[2]}` : null;
}

function whole(value: unknown, min: number, max: number): number | null {
  const n = cleanNumber(value);
  return n !== null && n >= min && n <= max ? Math.trunc(n) : null;
}

function webCover(value: unknown): string | null {
  const text = cleanText(value, 600);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function readLinkManga(raw: unknown): LinkManga | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = cleanText(r.title, 200);
  if (!title) return null;
  const shared = cleanText(r.id, 400);
  const id = shared && toLocalId(shared) ? shared : null;
  const al = whole(r.al, 1, 100_000_000);
  if (!id && !al) return null;
  const number = cleanText(r.chapter, 12);
  const chapter = number && Number(number) >= 0 && Number(number) < 100_000 ? number : null;
  const label = cleanText(r.label, 160) ?? (chapter ? `Chapter ${chapter}` : null);
  const pages = whole(r.pages, 0, 5_000) ?? 0;
  const page = whole(r.page, 0, 5_000) ?? 0;
  return {
    id,
    al,
    mal: whole(r.mal, 1, 100_000_000),
    title,
    cover: webCover(r.cover),
    at: Math.max(0, cleanNumber(r.at) ?? 0),
    reading: label
      ? {
          chapter,
          label,
          page: pages > 0 ? Math.min(page, pages - 1) : page,
          pages,
          done: r.done === true,
        }
      : null,
  };
}

function anilistId(shelf: MangaShelf, id: string): number | null {
  const linked = shelf.listing(id)?.id;
  if (linked && linked > 0) return linked;
  const bare = id.startsWith(UNSOURCED) ? Number(id.slice(UNSOURCED.length)) : 0;
  return bare > 0 ? bare : null;
}

function keys(list: MangaList, shared: string | null, al: number | null): string[] {
  return [shared, al ? `a:${al}` : null].flatMap((name) => (name ? [`${list}|${name}`] : []));
}

/** The names a title's removal is remembered under. */
export function removalKeys(shelf: MangaShelf, list: MangaList, id: string): string[] {
  return keys(list, toSharedId(id), anilistId(shelf, id));
}

export function trimRemovals(removals: Removals, now: number): Removals {
  return Object.fromEntries(
    Object.entries(removals)
      .filter(([, at]) => at > now - REMOVALS_KEPT_MS)
      .sort((a, b) => b[1] - a[1])
      .slice(0, REMOVALS_KEPT),
  );
}

/** Where the title lives here: in its own source, else wherever its page finds it. */
function place(shelf: MangaShelf, item: LinkManga): { id: string; sourceId?: string } | null {
  const local = item.id ? toLocalId(item.id) : null;
  const source = local?.slice(0, local.indexOf("::"));
  if (local && source && shelf.sources().has(source)) return { id: local, sourceId: source };
  return item.al ? { id: `${UNSOURCED}${item.al}` } : null;
}

export function listingOf(item: LinkManga, id: string): MangaListing {
  return {
    key: item.al ? `a:${item.al}` : `s:${id}`,
    id: item.al ?? 0,
    malId: item.mal ?? undefined,
    title: item.title,
    altTitles: [],
    cover: item.cover ?? undefined,
    genres: [],
  };
}

function adopt(shelf: MangaShelf, item: LinkManga, id: string): MangaListing {
  const held = shelf.listing(id);
  const listing = listingOf(item, id);
  if (held?.key === listing.key) return held;
  if (item.al) shelf.link(id, listing);
  return listing;
}

function entryOf(item: LinkManga, home: { id: string; sourceId?: string }, at: number) {
  const reading = item.reading!;
  const page = reading.done
    ? reading.pages
    : Math.min(reading.page + 1, Math.max(1, reading.pages || reading.page + 1));
  return {
    id: home.id,
    title: item.title,
    cover: item.cover ?? undefined,
    sourceId: home.sourceId,
    // Every source names its chapters itself; the number is what carries over.
    chapterId: "",
    chapterNumber: reading.chapter,
    chapterLabel: reading.label,
    page,
    totalPages: reading.pages,
    updatedAt: at,
    completed: reading.done,
  } satisfies MangaProgressEntry;
}

function same(shelf: MangaShelf, id: string, item: LinkManga): boolean {
  if (item.id && toSharedId(id) === item.id) return true;
  return item.al !== null && anilistId(shelf, id) === item.al;
}

/** Takes in what the iPhone has and answers with the result. */
export function syncManga(
  body: Record<string, unknown>,
  shelf: MangaShelf,
  now = Date.now(),
): Record<string, unknown> {
  let removals = { ...shelf.removals() };
  const sent = body.removed && typeof body.removed === "object" ? body.removed : {};
  for (const [key, raw] of Object.entries(sent).slice(0, 400)) {
    const at = cleanNumber(raw);
    if (at === null || key.length > 300 || !/^[fr]\|/.test(key)) continue;
    removals[key] = Math.max(removals[key] ?? 0, Math.min(at, now));
  }
  removals = trimRemovals(removals, now);
  const gone = (names: string[], at: number) =>
    names.some((name) => name in removals && removals[name] >= Math.round(at));

  for (const entry of shelf.reading())
    if (gone(removalKeys(shelf, "r", entry.id), entry.updatedAt)) shelf.dropReading(entry.id);
  for (const entry of shelf.follows())
    if (gone(removalKeys(shelf, "f", entry.id), entry.addedAt)) shelf.dropFollow(entry);

  const list = (raw: unknown, limit: number) => (Array.isArray(raw) ? raw.slice(0, limit) : []);
  for (const raw of list(body.reading, READING_LIMIT)) {
    const item = readLinkManga(raw);
    if (!item?.reading) continue;
    const at = Math.min(item.at, now);
    if (gone(keys("r", item.id, item.al), at)) continue;
    const held = shelf.reading().filter((entry) => same(shelf, entry.id, item));
    if (held.some((entry) => entry.updatedAt + SAME_MOMENT_MS >= at)) continue;
    const home = place(shelf, item);
    if (!home) continue;
    adopt(shelf, item, home.id);
    const entry = entryOf(item, home, at);
    entry.cover ??= held[0]?.cover;
    shelf.saveReading(entry);
  }
  for (const raw of list(body.follows, FOLLOW_LIMIT)) {
    const item = readLinkManga(raw);
    if (!item) continue;
    if (gone(keys("f", item.id, item.al), Math.min(item.at, now))) continue;
    if (shelf.follows().some((entry) => same(shelf, entry.id, item))) continue;
    const home = place(shelf, item);
    if (!home) continue;
    adopt(shelf, item, home.id);
    shelf.addFollow({ ...home, title: item.title, cover: item.cover ?? undefined });
  }
  shelf.saveRemovals(removals);

  const describe = (id: string, title: string, cover: string | undefined, at: number) => {
    const shared = toSharedId(id);
    const al = anilistId(shelf, id);
    if (!shared && !al) return null;
    // Covers of a server of the viewer's own can carry its password.
    const open = shared !== null || id.startsWith(UNSOURCED);
    return {
      title,
      at: Math.round(at),
      ...(shared ? { id: shared } : null),
      ...(al ? { al } : null),
      ...(shelf.listing(id)?.malId ? { mal: shelf.listing(id)!.malId } : null),
      ...(open && cover?.startsWith("https://") ? { cover } : null),
    };
  };
  // One title read in two sources is one series: its newest place is the one to tell.
  const told = new Set<string>();
  const reading = [...shelf.reading()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .flatMap((entry) => {
      const item = describe(entry.id, entry.title, entry.cover, entry.updatedAt);
      const name = item && (item.al ? `a:${item.al}` : item.id!);
      if (!item || !name || told.has(name)) return [];
      told.add(name);
      return [
        {
          ...item,
          ...(entry.chapterNumber != null ? { chapter: entry.chapterNumber } : null),
          label: entry.chapterLabel,
          page: Math.max(0, entry.page - 1),
          pages: entry.totalPages,
          done: entry.completed === true,
        },
      ];
    })
    .slice(0, READING_LIMIT);
  return {
    reading,
    follows: shelf
      .follows()
      .flatMap(
        (entry) =>
          describe(
            entry.id,
            entry.title,
            entry.cover ?? shelf.listing(entry.id)?.cover,
            entry.addedAt,
          ) ?? [],
      )
      .slice(0, FOLLOW_LIMIT),
    removed: removals,
    extensions: [...shelf.sources()].flatMap((id) => (id.startsWith("sx-") ? [id.slice(3)] : [])),
  };
}

/** Puts the chapter the iPhone asked for first in line, and says which page to open. */
export function placeManga(
  body: Record<string, unknown>,
  shelf: MangaShelf,
  now = Date.now(),
): MangaListing | null {
  const item = readLinkManga(body);
  const home = item && place(shelf, item);
  if (!item || !home) return null;
  const listing = adopt(shelf, item, home.id);
  if (item.reading) shelf.saveReading(entryOf(item, home, now));
  return listing;
}

/**
 * What changed on this television between two looks at a list: a title taken off is
 * remembered, so the iPhone's copy doesn't bring it back, and one put back is not.
 */
export function noteChanges(
  before: string[][],
  after: string[][],
  removals: Removals,
  now: number,
): Removals | null {
  const held = new Set(after.flat());
  const had = new Set(before.flat());
  const next = { ...removals };
  let changed = false;
  for (const names of before) {
    if (names.length === 0 || names.some((name) => held.has(name))) continue;
    for (const name of names) next[name] = now;
    changed = true;
  }
  for (const name of held) {
    if (had.has(name) || !(name in next)) continue;
    delete next[name];
    changed = true;
  }
  return changed ? trimRemovals(next, now) : null;
}
