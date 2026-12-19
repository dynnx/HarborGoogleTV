import type { EBook } from "./api";
import { baseTitle, rankEBookSearchResults, searchKey, workTitle } from "./search-rank";

/**
 * Every book source as ONE library. Sources are asked together, their answers are mixed by
 * rank, and a book that several of them have is shown once with its copies inside. What is
 * already on the screen never moves, because somebody may be standing on it with the remote.
 */
export type BookFeed = {
  id: string;
  name: string;
  /** `cursor` is whatever the last page returned as `next`; null asks for the first one. */
  load(
    query: string,
    cursor: unknown,
    signal: AbortSignal,
  ): Promise<{ items: EBook[]; next: unknown }>;
};

export type MixedLibraryState = {
  popular: EBook[];
  books: EBook[];
  /** Names of the sources that did not answer. */
  failed: string[];
  loading: boolean;
  /** Nothing more to ask for. */
  done: boolean;
};

export const EMPTY_LIBRARY: MixedLibraryState = {
  popular: [],
  books: [],
  failed: [],
  loading: true,
  done: false,
};

/** How long the first books wait for the other sources, so the page opens mixed. */
const MIX_WAIT_MS = 1_250;
const SEARCH_MIX_WAIT_MS = 2_500;
const LATE_MS = 15_000;
const POPULAR_TOTAL = 20;
const COPIES_MAX = 6;
/** Fewer new books than this and the next page is asked for too, a few times at most. */
const ENOUGH = 12;
const ROUNDS_MAX = 3;
/** The end of the line for a TV's memory: about sixty screens. */
export const LIBRARY_MAX = 600;

const ARTICLE = /^(?:a|an|the|la|le|les|el|los|las|der|die|das) (?=.)/;

/** Same key, same book, as long as the authors agree. Volumes of one work stay apart. */
function bookKey(book: EBook): string {
  const title = workTitle(book);
  const base = searchKey(baseTitle(title)).replace(ARTICLE, "");
  const rest = searchKey(title).replace(ARTICLE, "");
  const numbers = /\b(?:vol(?:ume)?|part|book|tome|bd|band|no)\b ?(\d+|[ivxlc]+)\b/.exec(
    rest.startsWith(base) ? rest.slice(base.length) : rest,
  );
  return numbers ? `${base}#${numbers[1]}` : base;
}

function authorWords(book: EBook): Set<string> {
  return new Set(
    book.authors.flatMap((name) => searchKey(name).split(" ")).filter((word) => word.length > 2),
  );
}

function sameAuthors(left: EBook, right: EBook): boolean {
  const a = authorWords(left);
  const b = authorWords(right);
  if (!a.size || !b.size) return true;
  return [...a].some((word) => b.has(word));
}

/** First of every list, then the second of every list, and so on. */
export function mixByRank<T>(lists: T[][]): T[] {
  const out: T[] = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let i = 0; i < longest; i += 1)
    for (const list of lists) if (i < list.length) out.push(list[i]);
  return out;
}

const copiesOf = (book: EBook): EBook[] => book.books ?? [book];

function withCopy(book: EBook, copy: EBook): EBook {
  const copies = copiesOf(book);
  if (copies.length >= COPIES_MAX || copies.some((one) => one.id === copy.id)) return book;
  return { ...book, cover: book.cover ?? copy.cover, books: [...copies, copy] };
}

/** Adds books to lists that are already shown: new ones at the end, known ones as a copy. */
export class BookShelves {
  popular: EBook[] = [];
  books: EBook[] = [];
  private keys = new Map<string, { shelf: "popular" | "books"; at: number }[]>();
  private ids = new Set<string>();

  get size(): number {
    return this.popular.length + this.books.length;
  }

  add(book: EBook, shelf: "popular" | "books"): boolean {
    for (const one of copiesOf(book)) if (this.ids.has(one.id)) return false;
    const key = bookKey(book);
    const places = this.keys.get(key) ?? [];
    const known = key ? places.find((p) => sameAuthors(this[p.shelf][p.at], book)) : undefined;
    for (const one of copiesOf(book)) this.ids.add(one.id);
    if (known) {
      const list = [...this[known.shelf]];
      for (const one of copiesOf(book)) list[known.at] = withCopy(list[known.at], one);
      this[known.shelf] = list;
      return false;
    }
    places.push({ shelf, at: this[shelf].length });
    this.keys.set(key, places);
    this[shelf] = [...this[shelf], book];
    return true;
  }
}

export class MixedLibrary {
  private shelves = new BookShelves();
  private cursors = new Map<string, unknown>();
  private ended = new Set<string>();
  private failed = new Set<string>();
  private searched: EBook[] = [];
  private control = new AbortController();
  private round = 0;
  private busy = false;

  private feeds: BookFeed[];
  private query: string;
  private onChange: (state: MixedLibraryState) => void;
  private language: string;

  constructor(
    feeds: BookFeed[],
    query: string,
    onChange: (state: MixedLibraryState) => void,
    language = "en",
  ) {
    this.feeds = feeds;
    this.query = query;
    this.onChange = onChange;
    this.language = language;
  }

  stop(): void {
    this.control.abort();
  }

  /** Asks the sources that failed once more. */
  async retry(): Promise<void> {
    this.failed.clear();
    await this.more();
  }

  private open(): BookFeed[] {
    return this.feeds.filter((feed) => !this.ended.has(feed.id) && !this.failed.has(feed.id));
  }

  private state(): MixedLibraryState {
    return {
      popular: this.shelves.popular,
      books: this.shelves.books,
      failed: this.feeds.filter((feed) => this.failed.has(feed.id)).map((feed) => feed.name),
      loading: this.busy,
      done: this.shelves.size >= LIBRARY_MAX || !this.open().length,
    };
  }

  private tell(): void {
    if (!this.control.signal.aborted) this.onChange(this.state());
  }

  /** The next page of every source. Thin pages are followed by the next ones at once. */
  async more(): Promise<void> {
    if (this.busy || this.control.signal.aborted) return;
    this.busy = true;
    this.tell();
    for (let tries = 0; tries < ROUNDS_MAX; tries += 1) {
      if (!this.open().length || this.shelves.size >= LIBRARY_MAX) break;
      const before = this.shelves.size;
      await this.ask(this.open(), this.round++ === 0);
      if (this.control.signal.aborted) return;
      if (this.shelves.size - before >= ENOUGH) break;
    }
    this.busy = false;
    this.tell();
  }

  private async ask(feeds: BookFeed[], first: boolean): Promise<void> {
    let waiting: EBook[][] = [];
    let mixed = false;
    const flush = () => {
      mixed = true;
      const lists = waiting.filter(Boolean);
      waiting = [];
      if (this.control.signal.aborted || !lists.length) return;
      if (this.query) this.addFound(lists, first);
      else this.addListed(lists, first);
      this.tell();
    };
    const timer = setTimeout(flush, this.query ? SEARCH_MIX_WAIT_MS : MIX_WAIT_MS);
    await Promise.all(
      feeds.map(async (feed, order) => {
        const items = await this.page(feed);
        if (!items?.length) return;
        // Rank decides first and the order of the sources second, however fast they were.
        waiting[order] = items;
        if (mixed) flush();
      }),
    );
    clearTimeout(timer);
    flush();
  }

  private async page(feed: BookFeed): Promise<EBook[] | null> {
    const control = new AbortController();
    const stop = () => control.abort();
    this.control.signal.addEventListener("abort", stop);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        stop();
        reject(new Error("late"));
      }, LATE_MS);
    });
    try {
      const asked = feed.load(this.query, this.cursors.get(feed.id) ?? null, control.signal);
      const { items, next } = await Promise.race([asked, late]);
      if (next == null) this.ended.add(feed.id);
      else this.cursors.set(feed.id, next);
      return items;
    } catch {
      if (!this.control.signal.aborted) this.failed.add(feed.id);
      return null;
    } finally {
      clearTimeout(timer);
      this.control.signal.removeEventListener("abort", stop);
    }
  }

  private addListed(lists: EBook[][], first: boolean): void {
    const each = Math.max(5, Math.ceil(POPULAR_TOTAL / Math.max(1, this.feeds.length)));
    const top = first ? lists.map((list) => list.filter((book) => book.cover).slice(0, each)) : [];
    for (const book of mixByRank(top)) this.shelves.add(book, "popular");
    for (const book of mixByRank(lists)) {
      if (this.shelves.size >= LIBRARY_MAX) return;
      this.shelves.add(book, "books");
    }
  }

  private addFound(lists: EBook[][], first: boolean): void {
    const found = mixByRank(lists);
    if (first) {
      // Until everybody has answered once, the best match belongs on top.
      this.searched.push(...found);
      this.shelves = new BookShelves();
      for (const book of rankEBookSearchResults(this.query, this.searched, this.language))
        this.shelves.add(book, "books");
      return;
    }
    for (const book of rankEBookSearchResults(this.query, found, this.language)) {
      if (this.shelves.size >= LIBRARY_MAX) return;
      this.shelves.add(book, "books");
    }
  }
}

/** The copy to try once the ones in `failed` did not open: another source if there is one. */
export function nextCopy(copies: EBook[], failed: ReadonlySet<string>): EBook | undefined {
  const left = copies.filter((copy) => !failed.has(copy.id));
  const tried = new Set(
    copies.filter((copy) => failed.has(copy.id)).map((copy) => copy.providerId),
  );
  return left.find((copy) => !tried.has(copy.providerId)) ?? left[0];
}

/** Names for the source picker: "Internet Archive", "Internet Archive, copy 2". */
export function copyNames(copies: EBook[]): { name: string; copy: number }[] {
  const seen = new Map<string, number>();
  return copies.map((copy) => {
    const name = copy.providerName ?? "";
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return { name, copy: count };
  });
}
