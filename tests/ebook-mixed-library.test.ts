import assert from "node:assert/strict";
import test from "node:test";
import { strToU8, zipSync } from "fflate";
import type { EBook } from "../src/lib/ebook/api";
import {
  addFreeLibrary,
  ensureFreeLibraries,
  FREE_LIBRARIES,
  freeLibraryFeed,
  removeFreeLibrary,
} from "../src/lib/ebook/free-libraries";
import { parseGutenbergOpdsSearch } from "../src/lib/ebook/gutendex";
import {
  BookShelves,
  copyNames,
  MixedLibrary,
  nextCopy,
  type BookFeed,
  type MixedLibraryState,
} from "../src/lib/ebook/mixed-library";
import { addEBookGutendex, listEBookSources } from "../src/lib/ebook/sources";
import { readCbzImages } from "../src/lib/manga/sources/cbz";
import { unzip } from "../src/lib/unzip";

const stored = new Map<string, string>();
globalThis.localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
  clear: () => stored.clear(),
} as Storage;

const book = (provider: string, title: string, author = "", cover = true): EBook => ({
  id: `source:${provider}:${title}:${author}`,
  source: "source",
  providerId: provider,
  providerName: provider,
  title,
  authors: author ? [author] : [],
  description: "",
  genres: [],
  cover: cover ? "https://covers.invalid/1.jpg" : undefined,
});

const feed = (id: string, pages: (EBook[] | Error)[], asked: unknown[] = []): BookFeed => ({
  id,
  name: id.toUpperCase(),
  load: async (_query, cursor) => {
    asked.push(cursor);
    const at = (cursor as number | null) ?? 0;
    const page = pages[at];
    if (page instanceof Error) throw page;
    return { items: page ?? [], next: at + 1 < pages.length ? at + 1 : null };
  },
});

const many = (provider: string, from: number, count = 20) =>
  Array.from({ length: count }, (_, i) =>
    book(provider, `${provider} story ${from + i}`, `Writer ${provider}${from + i}`),
  );

test("sources are mixed by rank, with covers on the popular row first", async () => {
  let last!: MixedLibraryState;
  const library = new MixedLibrary(
    [feed("a", [many("a", 0)]), feed("b", [many("b", 0)])],
    "",
    (s) => {
      last = s;
    },
  );
  await library.more();
  assert.deepEqual(
    last.popular.slice(0, 4).map((one) => one.title),
    ["a story 0", "b story 0", "a story 1", "b story 1"],
  );
  assert.equal(last.popular.length, 20);
  assert.equal(last.books.length, 20);
  assert.equal(last.done, true);
  assert.equal(last.loading, false);
});

test("the same book from two libraries is shown once and keeps both copies", () => {
  const shelves = new BookShelves();
  assert.equal(shelves.add(book("a", "The Time Machine", "H. G. Wells"), "popular"), true);
  assert.equal(
    shelves.add(book("b", "Time Machine: An Invention", "Wells, H. G."), "books"),
    false,
  );
  assert.equal(shelves.add(book("b", "The Time Machine", "Someone Else"), "books"), true);
  assert.deepEqual(
    shelves.popular[0].books?.map((one) => one.providerId),
    ["a", "b"],
  );
  shelves.add(book("a", "Les Misérables: Volume 1", "Victor Hugo"), "books");
  shelves.add(book("a", "Les Misérables: Volume 2", "Victor Hugo"), "books");
  assert.equal(shelves.size, 4);
});

test("the grid goes on where each source stopped, and nothing shown moves", async () => {
  const asked: unknown[] = [];
  const states: MixedLibraryState[] = [];
  const library = new MixedLibrary(
    [feed("a", [many("a", 0, 40), many("a", 40, 40), many("a", 80, 40)], asked)],
    "",
    (state) => states.push(state),
  );
  await library.more();
  const before = states.at(-1)!;
  await library.more();
  const after = states.at(-1)!;
  assert.deepEqual(asked, [null, 1]);
  assert.deepEqual(after.books.slice(0, before.books.length), before.books);
  assert.ok(after.books.length > before.books.length);
});

test("a library that is down is named, the others still show, and it can be asked again", async () => {
  let last!: MixedLibraryState;
  const pages: (EBook[] | Error)[] = [new Error("down")];
  const library = new MixedLibrary([feed("a", [many("a", 0)]), feed("b", pages)], "", (s) => {
    last = s;
  });
  await library.more();
  assert.deepEqual(last.failed, ["B"]);
  assert.equal(last.popular.length + last.books.length, 20);
  pages[0] = many("b", 0);
  await library.retry();
  assert.deepEqual(last.failed, []);
  assert.equal(last.popular.length + last.books.length, 40);
});

test("a search puts the best match first and leaves out what does not match", async () => {
  let last!: MixedLibraryState;
  const library = new MixedLibrary(
    [
      feed("a", [
        [book("a", "Cooking with steam", "Ann Cook"), book("a", "Dracula's Guest", "Bram Stoker")],
      ]),
      feed("b", [[book("b", "Dracula", "Bram Stoker")]]),
    ],
    "dracula",
    (s) => {
      last = s;
    },
  );
  await library.more();
  assert.deepEqual(
    last.books.map((one) => one.title),
    ["Dracula", "Dracula's Guest"],
  );
  assert.equal(last.popular.length, 0);
});

test("after a copy fails, one from another library is tried before its twin", () => {
  const copies = [book("a", "X", "1"), book("a", "X", "2"), book("b", "X", "3")];
  assert.equal(nextCopy(copies, new Set([copies[0].id])), copies[2]);
  assert.equal(nextCopy(copies, new Set([copies[0].id, copies[2].id])), copies[1]);
  assert.equal(nextCopy(copies, new Set(copies.map((one) => one.id))), undefined);
  assert.deepEqual(
    copyNames(copies).map((one) => one.copy),
    [1, 2, 1],
  );
});

test("the free libraries are there from the start, and one that was removed stays away", () => {
  localStorage.clear();
  ensureFreeLibraries();
  assert.deepEqual(
    listEBookSources().map((source) => source.kind),
    FREE_LIBRARIES.map((one) => one.kind),
  );
  for (const source of listEBookSources()) assert.ok(freeLibraryFeed(source));
  removeFreeLibrary("archive");
  ensureFreeLibraries();
  assert.ok(!listEBookSources().some((source) => source.kind === "archive"));
  addFreeLibrary("archive");
  assert.equal(listEBookSources().length, 4);
  // Same name as everywhere else, so reading places fit.
  const id = listEBookSources().find((source) => source.kind === "gutendex")?.id;
  localStorage.clear();
  addEBookGutendex();
  assert.equal(listEBookSources()[0].id, id);
});

test("Gutenberg's own list is read when its mirror is away", () => {
  const books =
    parseGutenbergOpdsSearch(`<feed><entry><id>https://www.gutenberg.org/ebooks/84.opds</id>
    <title>Frankenstein; or, the modern prometheus</title><content type="text">Mary Shelley</content></entry>
    <entry><id>https://www.gutenberg.org/ebooks/authors/search.opds/</id><title>Authors</title></entry></feed>`);
  assert.equal(books.length, 1);
  assert.deepEqual([books[0].id, books[0].authors], [84, ["Mary Shelley"]]);
  assert.match(books[0].epubUrl ?? "", /84\.epub3\.images$/);
});

test("a book and a comic open on a browser without raw deflate, as on the stick", async () => {
  const zip = zipSync({ "a.txt": strToU8("chapter one ".repeat(200)) });
  const real = globalThis.DecompressionStream;
  globalThis.DecompressionStream = class {
    constructor() {
      throw new TypeError("Unsupported compression format: 'deflate-raw'");
    }
  } as unknown as typeof DecompressionStream;
  try {
    const files = await unzip(zip.buffer.slice(0) as ArrayBuffer);
    assert.equal(new TextDecoder().decode(files.get("a.txt")).length, 2400);
    const pages = await readCbzImages(
      zipSync({ "1.jpg": strToU8("page ".repeat(100)), "info.xml": strToU8("<a/>") }),
    );
    assert.deepEqual(
      pages.map((page) => [page.name, page.data.length]),
      [["1.jpg", 500]],
    );
  } finally {
    globalThis.DecompressionStream = real;
  }
});
