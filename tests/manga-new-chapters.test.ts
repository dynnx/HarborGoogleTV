import assert from "node:assert/strict";
import test from "node:test";
import type { MangaChapter } from "../src/lib/manga/model.ts";
import type { MangaProgressEntry } from "../src/lib/manga-progress.ts";

const stored = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  },
});

const { checkNewChapters, followedTitles, readUpdates, takeChapters, unreadOf } =
  await import("../src/lib/manga/new-chapters.ts");

const DAY = 86_400_000;
const NOW = 400 * DAY;

const chapters = (...numbers: Array<number | null>): MangaChapter[] =>
  numbers.map((n, i) => ({
    id: `s::${n}-${i}`,
    chapter: n === null ? null : String(n),
    title: null,
    volume: null,
    pages: 0,
    language: "en",
  }));

const place = (over: Partial<MangaProgressEntry>): MangaProgressEntry => ({
  id: "s::one",
  title: "One",
  chapterId: "c",
  chapterNumber: "10",
  chapterLabel: "Chapter 10",
  page: 1,
  totalPages: 20,
  updatedAt: NOW,
  ...over,
});

const title = { id: "s::one", title: "One" };
const none = { known: {}, updates: [], checkedAt: 0 };

test("a title met for the first time is only noted", () => {
  const { next, news } = takeChapters(none, title, chapters(1, 2, 3), NOW);
  assert.deepEqual(news, []);
  assert.deepEqual(next.updates, []);
  assert.equal(next.known["s::one"], 3);
});

test("later chapters are news once, and pile up on the card until they are read", () => {
  let held = takeChapters(none, title, chapters(1, 2), NOW).next;
  // Two groups with the same chapter count once.
  const first = takeChapters(held, title, chapters(1, 2, 3, 3), NOW);
  assert.deepEqual(
    first.news.map((c) => c.n),
    [3],
  );
  held = first.next;
  assert.deepEqual(takeChapters(held, title, chapters(1, 2, 3), NOW).news, []);
  const second = takeChapters(held, title, chapters(5, 4, 3, 2, 1), NOW);
  assert.deepEqual(
    second.news.map((c) => c.n),
    [4, 5],
  );
  assert.equal(second.next.updates.length, 1);
  assert.deepEqual(
    second.next.updates[0].chapters.map((c) => c.n),
    [3, 4, 5],
  );
});

test("a chapter is unread until it is marked read or the reader is past it", () => {
  const update = {
    ...title,
    base: 9,
    foundAt: NOW,
    chapters: [10, 11, 12].map((n) => ({ id: `c${n}`, n })),
  };
  const left = (read: string[], at?: MangaProgressEntry) =>
    unreadOf(update, new Set(read), at).map((c) => c.n);
  assert.deepEqual(left([]), [10, 11, 12]);
  assert.deepEqual(left(["c11"], place({})), [10, 12]);
  assert.deepEqual(left([], place({ completed: true })), [11, 12]);
});

test("each series is followed once, in the copy read last", () => {
  const fav = (id: string, name: string, addedAt: number) => ({ id, title: name, addedAt });
  const titles = followedTitles(
    [
      place({ id: "a::1", title: "Frieren", updatedAt: NOW - DAY }),
      place({ id: "b::1", title: "Frieren", updatedAt: NOW }),
      place({ id: "a::2", title: "Long ago", updatedAt: NOW - 200 * DAY }),
      place({ id: "a::3", title: "Finished", titleStatus: "completed" }),
    ],
    [fav("c::1", "Sousou no Frieren", 2), fav("c::4", "Saved", 1)],
    {
      "b::1": { key: "a:118586", id: 118586, title: "Frieren", altTitles: [], genres: [] },
      "c::1": { key: "a:118586", id: 118586, title: "Frieren", altTitles: [], genres: [] },
    },
    NOW,
  );
  assert.deepEqual(
    titles.map((one) => one.id),
    ["b::1", "c::4"],
  );
});

test("a check with no answers counts as none, so it is tried again soon", async () => {
  const titles = [title, { id: "s::two", title: "Two" }];
  let online = false;
  let latest = 2;
  const check = () =>
    checkNewChapters({
      pid: "p",
      titles,
      chaptersOf: async (id) => {
        if (!online) throw new Error("offline");
        return id === "s::one" ? chapters(latest) : [];
      },
      isRead: () => false,
      now: () => NOW,
    });
  await check();
  assert.equal(readUpdates("p").checkedAt, 0);
  online = true;
  assert.deepEqual(await check(), []);
  assert.equal(readUpdates("p").checkedAt, NOW);
  latest = 3;
  assert.deepEqual(
    (await check()).map((found) => [found.title.id, found.chapters.map((c) => c.n)]),
    [["s::one", [3]]],
  );
});
