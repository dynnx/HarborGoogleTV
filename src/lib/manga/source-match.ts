import type { MangaChapter, MangaSummary } from "./model";
import type { MangaProvider } from "./types";
import { listingKeys, listingNames, type MangaListing } from "./directory";
import { mangaTitleKey } from "./title";

const SEP = "::";

export function routedId(sourceId: string, id: string): string {
  return `${sourceId}${SEP}${id}`;
}

export function splitRouted(id: string): { source: string; local: string } | null {
  const at = id.indexOf(SEP);
  return at > 0 ? { source: id.slice(0, at), local: id.slice(at + SEP.length) } : null;
}

/** What one source has of a title. */
export type SourceState =
  | { kind: "looking" }
  | { kind: "missing" }
  | { kind: "failed" }
  | {
      kind: "found";
      /** The title in this source, with its routed id. */
      manga: MangaSummary;
      /** Every chapter the source lists, in reading order and with routed ids. */
      chapters: MangaChapter[];
    };

export type SourceRow = { id: string; name: string; state: SourceState };

function numberOf(chapter: MangaChapter): number | null {
  const n = chapter.chapter == null || chapter.chapter === "" ? NaN : Number(chapter.chapter);
  return Number.isFinite(n) ? n : null;
}

export function languagesOf(chapters: MangaChapter[]): string[] {
  return [...new Set(chapters.map((c) => (c.language || "en").toLowerCase()))];
}

function speaks(chapter: MangaChapter, language: string): boolean {
  const code = (chapter.language || "en").toLowerCase();
  return code === language || code.startsWith(`${language}-`);
}

/**
 * The chapters to read: one language, one copy of each chapter. Where the reader's
 * language is missing, English beats a mix of all of them.
 */
export function readableChapters(chapters: MangaChapter[], language: string): MangaChapter[] {
  const wanted = language.toLowerCase();
  const rows =
    [wanted, "en"]
      .map((code) => chapters.filter((c) => speaks(c, code)))
      .find((list) => list.length > 0) ?? chapters;
  const numbered = rows.filter((c) => numberOf(c) !== null).length;
  // Sources list either way up. Numbers settle it; what has none keeps the source's order.
  const ascending =
    numbered * 2 > rows.length
      ? rows
          .map((chapter, at) => ({ chapter, at, n: numberOf(chapter) }))
          .sort((a, b) => (a.n !== null && b.n !== null ? a.n - b.n : 0) || a.at - b.at)
          .map((row) => row.chapter)
      : rows;
  const seen = new Set<string>();
  return ascending.filter((chapter) => {
    const n = numberOf(chapter);
    if (n === null) return true;
    const key = String(n);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function coverage(chapters: MangaChapter[]): { count: number; latest: number } {
  const numbers = chapters.map(numberOf).filter((n): n is number => n !== null);
  if (numbers.length === 0) return { count: chapters.length, latest: 0 };
  // Some sources split chapters into 12.1, 12.2…: whole chapters make them comparable.
  return { count: new Set(numbers.map(Math.floor)).size, latest: Math.max(...numbers) };
}

function route(sourceId: string, manga: MangaSummary): MangaSummary {
  return { ...manga, id: routedId(sourceId, manga.id) };
}

/** Exact names only: a near miss would show, and track, somebody else's series. */
export async function findInSource(
  provider: MangaProvider,
  listing: MangaListing,
): Promise<MangaSummary | null> {
  const wanted = new Set(listingKeys(listing));
  if (wanted.size === 0) return null;
  // Sources file titles under their English or their romaji name.
  const asks = [
    ...new Set(listingNames(listing).filter((name) => /^[\x20-\x7e‘’“”–—…×]+$/.test(name))),
  ].slice(0, 2);
  let failure: unknown = null;
  for (const name of asks) {
    try {
      const hits = await provider.search(name, 0);
      const hit = hits.find((one) =>
        [one.title, one.altTitle, ...(one.altTitles ?? [])].some(
          (title) => !!title && wanted.has(mangaTitleKey(title)),
        ),
      );
      if (hit) return route(provider.id, hit);
    } catch (error) {
      failure = error;
    }
  }
  if (failure) throw failure;
  return null;
}

export async function checkSource(
  provider: MangaProvider,
  listing: MangaListing,
  known?: MangaSummary,
): Promise<SourceState> {
  try {
    const manga = known ?? (await findInSource(provider, listing));
    if (!manga) return { kind: "missing" };
    const local = splitRouted(manga.id)?.local ?? manga.id;
    const chapters = (await provider.chapters(local)).map((chapter) => ({
      ...chapter,
      id: routedId(provider.id, chapter.id),
    }));
    return chapters.length > 0 ? { kind: "found", manga, chapters } : { kind: "missing" };
  } catch {
    return { kind: "failed" };
  }
}

/**
 * The source to open on: one in the reader's language, up to date and with nearly
 * every chapter; the one last picked by hand first.
 */
export function bestSource(
  rows: SourceRow[],
  language: string,
  preferred?: string,
): SourceRow | null {
  const found = rows.flatMap((row) => {
    if (row.state.kind !== "found") return [];
    const list = readableChapters(row.state.chapters, language);
    const { count, latest } = coverage(list);
    return [
      { row, count, latest: Math.floor(latest), mine: list.some((c) => speaks(c, language)) },
    ];
  });
  const own = found.filter((f) => f.mine);
  const pool = own.length > 0 ? own : found;
  if (pool.length === 0) return null;
  const latest = Math.max(...pool.map((f) => f.latest));
  const current = pool.filter((f) => f.latest >= latest);
  const most = Math.max(...current.map((f) => f.count));
  const good = current.filter((f) => f.count >= most * 0.85);
  return (good.find((f) => f.row.id === preferred) ?? good[0]).row;
}

/**
 * The page to open in another source's copy of a chapter. Manga has about the same
 * pages everywhere; webtoons are sliced differently by each source, so there it is
 * how far along that carries over.
 */
export function carriedPage(page: number, there: number, here: number): number {
  if (here <= 0) return 0;
  const target =
    there > 0 && Math.abs(there - here) * 6 > there ? Math.floor((page * here) / there) : page;
  return Math.max(0, Math.min(here - 1, target));
}
