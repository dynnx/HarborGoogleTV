import type { EBook } from "@/lib/ebook/api";
import { useTabLocked } from "@/lib/parental";
import { useActiveKid } from "@/lib/profiles";

const RECENT = "harbor.tv.books.recent.v1";
const PREFS = "harbor.tv.books.prefs.v1";
const RECENT_MAX = 30;

export const BOOK_SIZES = [3.1, 3.6, 4.2, 5, 6];
export const BOOK_PAPERS = [
  { name: "Dark", className: "bg-[#0c0c0d] text-[#d9d6cf]" },
  { name: "Sepia", className: "bg-[#231c13] text-[#e3d2b4]" },
  { name: "Light", className: "bg-[#efeae0] text-[#22201c]" },
];

export type BookPrefs = { size: number; paper: number };

function parsed(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function keep(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Nothing to do about a full disk here. Reading still works.
  }
}

/**
 * The free libraries need no setup, so Books is there for every grown-up. Nothing rates
 * what a book holds, so a kid's profile does not have it, and it goes when a PIN keeps Manga
 * closed, the nearest lock there is.
 */
export function useHasBooks(): boolean {
  const locked = useTabLocked("manga");
  return useActiveKid() === null && !locked;
}

/**
 * The free libraries and the extensions can hold anything, so a screen that stays open behind
 * the Manga PIN, such as Extensions, leaves them out.
 */
export function useOpenBooksLocked(): boolean {
  return useTabLocked("manga");
}

/** Books opened on this TV, the last one first. */
export function recentBooks(profile: string): EBook[] {
  const value = parsed(`${RECENT}:${profile}`);
  return Array.isArray(value)
    ? value.filter(
        (book): book is EBook => typeof book?.id === "string" && typeof book.title === "string",
      )
    : [];
}

export function rememberBook(profile: string, book: EBook): void {
  // Only what a tile needs, and the other copies in case this one stops working.
  const small = (one: EBook): EBook => ({ ...one, description: "", genres: [], books: undefined });
  const copies = (book.books ?? []).slice(0, 4).map(small);
  const same = new Set([book.id, ...copies.map((one) => one.id)]);
  const rest = recentBooks(profile).filter((one) => !same.has(one.id));
  keep(
    `${RECENT}:${profile}`,
    [{ ...small(book), books: copies.length > 1 ? copies : undefined }, ...rest].slice(
      0,
      RECENT_MAX,
    ),
  );
}

export function bookPrefs(): BookPrefs {
  const value = parsed(PREFS) as Partial<BookPrefs> | null;
  const within = (n: unknown, count: number, fallback: number) =>
    Number.isInteger(n) && (n as number) >= 0 && (n as number) < count ? (n as number) : fallback;
  return {
    size: within(value?.size, BOOK_SIZES.length, 2),
    paper: within(value?.paper, BOOK_PAPERS.length, 0),
  };
}

export function saveBookPrefs(prefs: BookPrefs): void {
  keep(PREFS, prefs);
}
