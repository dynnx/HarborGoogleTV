import { safeFetchBytes } from "@/lib/safe-fetch";
import { MAX_BOOK_BYTES, bookFetch, withBookDeadline } from "./book-fetch";

export const GUTENDEX_ID = "gutendex";
export const GUTENDEX_NAME = "Project Gutenberg";
export const GUTENDEX_BASE = "https://gutendex.com";
export const GUTENDEX_PAGE_SIZE = 32;

export type GutendexBook = {
  id: number;
  title: string;
  authors: string[];
  subjects: string[];
  cover?: string;
  epubUrl?: string;
  downloads: number;
  year?: number;
};

type RawBook = {
  id?: number;
  title?: string;
  authors?: { name?: string; birth_year?: number | null }[];
  subjects?: string[];
  bookshelves?: string[];
  formats?: Record<string, string>;
  download_count?: number;
};

function pickEpub(formats: Record<string, string> | undefined): string | undefined {
  if (!formats) return undefined;
  for (const [type, url] of Object.entries(formats)) {
    if (type.startsWith("application/epub+zip") && !url.endsWith(".zip")) return url;
  }
  return undefined;
}

function pickCover(formats: Record<string, string> | undefined): string | undefined {
  if (!formats) return undefined;
  for (const [type, url] of Object.entries(formats)) {
    if (type.startsWith("image/jpeg")) return url;
  }
  return undefined;
}

function normaliseAuthor(name: string): string {
  const parts = name.split(",").map((part) => part.trim());
  return parts.length === 2 ? `${parts[1]} ${parts[0]}` : name;
}

function toBook(raw: RawBook): GutendexBook | null {
  if (typeof raw.id !== "number" || !raw.title) return null;
  return {
    id: raw.id,
    title: raw.title,
    authors: (raw.authors ?? []).map((a) => normaliseAuthor(a.name ?? "")).filter(Boolean),
    subjects: [...(raw.subjects ?? []), ...(raw.bookshelves ?? [])].slice(0, 8),
    cover: pickCover(raw.formats),
    epubUrl: pickEpub(raw.formats),
    downloads: raw.download_count ?? 0,
  };
}

function fetchCatalog(url: string, background: boolean, signal?: AbortSignal): Promise<Response> {
  const init = { headers: { Accept: "application/json" }, signal };
  return background ? safeFetchBytes(url, init, 20_000, 8 * 1024 * 1024) : bookFetch(url, init);
}

async function gutendexQuery(
  path: string,
  background: boolean,
  signal?: AbortSignal,
): Promise<GutendexBook[]> {
  const response = await fetchCatalog(`${GUTENDEX_BASE}${path}`, background, signal);
  if (!response.ok) throw new Error(`Gutendex ${response.status}`);
  const data = (await response.json()) as { results?: RawBook[] };
  return (data.results ?? []).map(toBook).filter((b): b is GutendexBook => !!b && !!b.epubUrl);
}

// Gutendex is a volunteer mirror of the Gutenberg catalog and can stall for
// days (it did in December 2026). When it does not answer quickly, the same
// books come from gutenberg.org's own OPDS feed, and Gutendex is skipped for
// a while instead of costing every search the wait.
export const GUTENBERG_BASE = "https://www.gutenberg.org";
const GUTENDEX_WAIT_MS = 2_500;
const GUTENDEX_RETRY_MS = 10 * 60_000;
let gutendexDownUntil = 0;

async function query(
  path: string,
  opdsPath: string,
  background = false,
  signal?: AbortSignal,
): Promise<GutendexBook[]> {
  const fallback = () => gutenbergOpdsQuery(opdsPath, background, signal);
  if (Date.now() < gutendexDownUntil) return fallback();
  try {
    return await withBookDeadline(GUTENDEX_WAIT_MS, signal, (until) =>
      gutendexQuery(path, background, until),
    );
  } catch (error) {
    if (signal?.aborted) throw error;
    gutendexDownUntil = Date.now() + GUTENDEX_RETRY_MS;
    return fallback();
  }
}

function xmlText(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&")
    .trim();
}

function gutenbergBook(id: number, title: string, authors: string[]): GutendexBook {
  return {
    id,
    title,
    authors,
    subjects: [],
    cover: `${GUTENBERG_BASE}/cache/epub/${id}/pg${id}.cover.medium.jpg`,
    epubUrl: `${GUTENBERG_BASE}/ebooks/${id}.epub3.images`,
    downloads: 0,
  };
}

/** Book entries of a gutenberg.org OPDS search page; author/subject links are skipped. */
export function parseGutenbergOpdsSearch(xml: string): GutendexBook[] {
  const books: GutendexBook[] = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = Number(/<id>[^<]*\/ebooks\/(\d+)\.opds<\/id>/.exec(entry)?.[1]);
    const title = xmlText(/<title>([\s\S]*?)<\/title>/.exec(entry)?.[1] ?? "");
    if (!Number.isFinite(id) || id <= 0 || !title) continue;
    const author = xmlText(/<content type="text">([\s\S]*?)<\/content>/.exec(entry)?.[1] ?? "");
    // Books without an author carry their download count in the same place.
    const known = author && !/^[\d,.]+ downloads?$/i.test(author);
    books.push(gutenbergBook(id, title, known ? [author] : []));
  }
  return books;
}

/** The book entry of a gutenberg.org `/ebooks/<id>.opds` page. */
export function parseGutenbergOpdsBook(id: number, xml: string): GutendexBook | null {
  const entry = /<entry>([\s\S]*?)<\/entry>/.exec(xml)?.[1];
  const title = xmlText(/<title>([\s\S]*?)<\/title>/.exec(entry ?? "")?.[1] ?? "");
  if (!entry || !title) return null;
  const book = gutenbergBook(
    id,
    title,
    [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map(([, name]) =>
      normaliseAuthor(xmlText(name)),
    ),
  );
  book.subjects = [
    ...entry.matchAll(/<category scheme="http:\/\/purl.org\/dc\/terms\/LCSH" term="([^"]*)"/g),
  ]
    .map(([, term]) => xmlText(term))
    .slice(0, 8);
  book.downloads = Number(/Downloads:\s*(\d+)/.exec(entry)?.[1] ?? 0);
  const year = Number(/<published>(\d{4})/.exec(entry)?.[1]);
  if (year) book.year = year;
  return book;
}

async function gutenbergOpds(path: string, background: boolean, signal?: AbortSignal) {
  const init = { headers: { Accept: "application/atom+xml" }, signal };
  const url = `${GUTENBERG_BASE}${path}`;
  const response = background
    ? await safeFetchBytes(url, init, 20_000, 8 * 1024 * 1024)
    : await bookFetch(url, init);
  if (!response.ok) throw new Error(`Project Gutenberg ${response.status}`);
  return response.text();
}

async function gutenbergOpdsQuery(
  path: string,
  background: boolean,
  signal?: AbortSignal,
): Promise<GutendexBook[]> {
  return parseGutenbergOpdsSearch(await gutenbergOpds(path, background, signal));
}

/** Where a Gutenberg list goes on: a Gutendex page, or a place in gutenberg.org's own feed. */
export type GutenbergCursor = { page: number } | { start: number };
const OPDS_PAGE = 25;

/**
 * One page of the list or of a search, and where the next one starts. The two
 * catalogues count differently, so the cursor remembers which one answered.
 */
export async function gutenbergBooksPage(
  term: string,
  cursor: GutenbergCursor | null,
  signal?: AbortSignal,
): Promise<{ books: GutendexBook[]; next: GutenbergCursor | null }> {
  const trimmed = term.trim();
  const find = encodeURIComponent(trimmed);
  let start = cursor && "start" in cursor ? cursor.start : 1;
  if (!(cursor && "start" in cursor) && Date.now() >= gutendexDownUntil) {
    const page = cursor && "page" in cursor ? cursor.page : 1;
    try {
      const path = trimmed ? `search=${find}` : "languages=en";
      const data = await withBookDeadline(GUTENDEX_WAIT_MS, signal, async (until) => {
        const response = await fetchCatalog(
          `${GUTENDEX_BASE}/books?${path}&page=${page}`,
          false,
          until,
        );
        if (!response.ok) throw new Error(`Gutendex ${response.status}`);
        return (await response.json()) as { next?: string | null; results?: RawBook[] };
      });
      const books = (data.results ?? []).map(toBook).filter((b): b is GutendexBook => !!b?.epubUrl);
      return { books, next: data.next ? { page: page + 1 } : null };
    } catch (error) {
      if (signal?.aborted) throw error;
      gutendexDownUntil = Date.now() + GUTENDEX_RETRY_MS;
      start = (page - 1) * GUTENDEX_PAGE_SIZE + 1;
    }
  } else if (cursor && "page" in cursor) {
    start = (cursor.page - 1) * GUTENDEX_PAGE_SIZE + 1;
  }
  const path = trimmed ? `query=${find}` : "sort_order=downloads";
  const books = await gutenbergOpdsQuery(
    `/ebooks/search.opds/?${path}&start_index=${start}`,
    false,
    signal,
  );
  return { books, next: books.length ? { start: start + OPDS_PAGE } : null };
}

export function gutendexPage(offset: number): number {
  return Math.floor(offset / GUTENDEX_PAGE_SIZE) + 1;
}

export async function gutendexPopular(offset: number, background = false): Promise<GutendexBook[]> {
  return query(
    `/books?languages=en&page=${gutendexPage(offset)}`,
    `/ebooks/search.opds/?sort_order=downloads&start_index=${offset + 1}`,
    background,
  );
}

export async function gutendexSearch(
  term: string,
  offset: number,
  background = false,
  signal?: AbortSignal,
): Promise<GutendexBook[]> {
  const trimmed = term.trim();
  if (!trimmed) return gutendexPopular(offset, background);
  return query(
    `/books?search=${encodeURIComponent(trimmed)}&page=${gutendexPage(offset)}`,
    `/ebooks/search.opds/?query=${encodeURIComponent(trimmed)}&start_index=${offset + 1}`,
    background,
    signal,
  );
}

export async function gutendexDetail(id: string, background = false): Promise<GutendexBook | null> {
  if (Date.now() >= gutendexDownUntil) {
    try {
      const response = await withBookDeadline(GUTENDEX_WAIT_MS, undefined, (until) =>
        fetchCatalog(`${GUTENDEX_BASE}/books/${encodeURIComponent(id)}`, background, until),
      );
      if (response.ok) return toBook((await response.json()) as RawBook);
      if (response.status === 404) return null;
    } catch {
      gutendexDownUntil = Date.now() + GUTENDEX_RETRY_MS;
    }
  }
  const number = Number(id);
  if (!Number.isInteger(number) || number <= 0) return null;
  return parseGutenbergOpdsBook(number, await gutenbergOpds(`/ebooks/${number}.opds`, background));
}

export async function gutendexEpub(url: string): Promise<ArrayBuffer> {
  const response = await safeFetchBytes(url, undefined, 60000, MAX_BOOK_BYTES);
  if (!response.ok) throw new Error(`Gutenberg download ${response.status}`);
  return response.arrayBuffer();
}
