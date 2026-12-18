import { useEffect, useState } from "react";
import type { EBook } from "@/lib/ebook/api";

const SOURCES = "harbor.ebook.sources.v1";
const HELD = "harbor.tv.books.on";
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

function listed(): boolean {
  const value = parsed(SOURCES);
  return Array.isArray(value) && value.length > 0;
}

/**
 * Books has a place in More only once there is something to read from. The
 * installed extensions are in a database, so the last answer is shown first.
 */
export function useHasBooks(): boolean {
  const [has, setHas] = useState(() => listed() || parsed(HELD) === true);
  useEffect(() => {
    let gone = false;
    void import("@/lib/ebook/extensions")
      .then(async (extensions) => {
        await extensions.loadEBookExtensions();
        const held = extensions.installedEBookPlugins().length > 0;
        keep(HELD, held);
        if (!gone) setHas(held || listed());
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, []);
  return has;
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
  // Only what a tile needs. The rest is asked for again when it opens.
  const small: EBook = { ...book, description: "", books: undefined };
  const rest = recentBooks(profile).filter((one) => one.id !== book.id);
  keep(`${RECENT}:${profile}`, [small, ...rest].slice(0, RECENT_MAX));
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
