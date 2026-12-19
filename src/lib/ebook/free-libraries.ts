import type { EBook } from "./api";
import { gutenbergBooksPage, type GutenbergCursor, type GutendexBook } from "./gutendex";
import type { BookFeed } from "./mixed-library";
import {
  archiveBooksPage,
  openLibraryBooksPage,
  unglueBooksPage,
  type OpenBook,
} from "./open-catalogs";
import {
  addEBookCatalog,
  addEBookGutendex,
  listEBookSources,
  removeEBookSource,
  type EBookSource,
} from "./sources";

/**
 * The free libraries a TV has from the start. They are ordinary book sources, so reading
 * places keep the same names as on the Mac. Only the ones somebody took out are remembered.
 */
export type FreeLibraryKind = "gutendex" | "archive" | "openlibrary" | "unglue";

export const FREE_LIBRARIES: { kind: FreeLibraryKind; name: string; note: string }[] = [
  { kind: "gutendex", name: "Project Gutenberg", note: "Over 75,000 classics" },
  { kind: "archive", name: "Internet Archive", note: "Scanned books, mostly old" },
  { kind: "openlibrary", name: "Open Library", note: "Old editions, scanned by Internet Archive" },
  { kind: "unglue", name: "Unglue.it", note: "Newer books, searched by subject" },
];

const REMOVED = "harbor.tv.books.removed.v1";

export function isFreeLibrary(kind: string): kind is FreeLibraryKind {
  return FREE_LIBRARIES.some((one) => one.kind === kind);
}

function removed(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(REMOVED) ?? "[]") as unknown;
    return Array.isArray(value) ? value.filter((one) => typeof one === "string") : [];
  } catch {
    return [];
  }
}

function keepRemoved(kinds: string[]): void {
  try {
    localStorage.setItem(REMOVED, JSON.stringify(kinds));
  } catch {
    // A full disk only means the library is back next time.
  }
}

const add = (kind: FreeLibraryKind) =>
  kind === "gutendex" ? addEBookGutendex() : addEBookCatalog(kind);

/** Puts every free library in the list, except the ones that were taken out. */
export function ensureFreeLibraries(): void {
  const out = removed();
  const held = new Set(listEBookSources().map((source) => source.kind as string));
  for (const { kind } of FREE_LIBRARIES) if (!held.has(kind) && !out.includes(kind)) add(kind);
}

export function addFreeLibrary(kind: FreeLibraryKind): boolean {
  keepRemoved(removed().filter((one) => one !== kind));
  return add(kind);
}

export function removeFreeLibrary(kind: FreeLibraryKind): void {
  keepRemoved([...removed().filter((one) => one !== kind), kind]);
  for (const source of listEBookSources()) if (source.kind === kind) removeEBookSource(source.id);
}

const NOTE_MAX = 600;

function toEBook(source: EBookSource, book: GutendexBook | OpenBook): EBook {
  const item = String(book.id);
  return {
    id: `source:${encodeURIComponent(source.id)}:${encodeURIComponent(item)}`,
    source: "source",
    providerId: source.id,
    sourceItemId: item,
    providerName: source.name,
    title: book.title,
    authors: book.authors,
    description: "description" in book ? book.description.slice(0, NOTE_MAX) : "",
    genres: book.subjects,
    cover: book.cover,
  };
}

/** One free library as a list that can be read page by page, or null for any other source. */
export function freeLibraryFeed(source: EBookSource): BookFeed | null {
  const feed = <C>(
    load: (
      query: string,
      cursor: C | null,
      signal: AbortSignal,
    ) => Promise<{ books: (GutendexBook | OpenBook)[]; next: C | null }>,
  ): BookFeed => ({
    id: source.id,
    name: source.name,
    load: async (query, cursor, signal) => {
      const page = await load(query, cursor as C | null, signal);
      return { items: page.books.map((book) => toEBook(source, book)), next: page.next };
    },
  });
  switch (source.kind) {
    case "gutendex":
      return feed<GutenbergCursor>((query, cursor, signal) =>
        gutenbergBooksPage(query, cursor, signal),
      );
    case "archive":
      return feed<number>(async (query, cursor, signal) => {
        const page = cursor ?? 1;
        const { books, more } = await archiveBooksPage(query, page, signal);
        return { books, next: more ? page + 1 : null };
      });
    case "openlibrary":
      return feed<number>((query, cursor, signal) =>
        openLibraryBooksPage(query, cursor ?? 0, signal),
      );
    case "unglue":
      return feed<number>((query, cursor, signal) => unglueBooksPage(query, cursor ?? 0, signal));
    default:
      return null;
  }
}
