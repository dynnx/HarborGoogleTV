import assert from "node:assert/strict";
import test from "node:test";
import type { AnilistMediaEntry } from "../src/lib/anilist/types.ts";
import type { MangaProgressEntry } from "../src/lib/manga-progress.ts";

const stored = new Map<string, string>();
Object.assign(globalThis, {
  document: { addEventListener() {}, documentElement: {}, visibilityState: "visible" },
  localStorage: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  },
});

const { anilistReading, mergeReading } = await import("../src/lib/manga/anilist-reading.ts");
const { linkListing } = await import("../src/lib/manga/reading-links.ts");

const entry = (id: number, title: string, progress: number, chapters: number | null = null) =>
  ({
    id: id * 10,
    status: "CURRENT",
    progress,
    score: 0,
    updatedAt: id,
    media: { id, title: { english: title }, coverImage: {}, chapters },
  }) as unknown as AnilistMediaEntry;

const place = (id: string, title: string, chapter: string, updatedAt: number) =>
  ({
    id,
    title,
    chapterId: `c${chapter}`,
    chapterNumber: chapter,
    chapterLabel: `Chapter ${chapter}`,
    page: 2,
    totalPages: 20,
    updatedAt,
  }) as MangaProgressEntry;

const shown = (items: ReturnType<typeof mergeReading>) =>
  items.map((item) =>
    item.kind === "local" ? item.entry.id : `${item.reading.listing.id}:${item.reading.progress}`,
  );

test("only titles with a chapter to go come from AniList, lists mixed and newest first", () => {
  const reading = anilistReading([
    { status: "CURRENT", entries: [entry(1, "One", 4, 10), entry(2, "Two", 10, 10)] },
    { status: "REPEATING", entries: [entry(3, "Three", 0)] },
    { status: "PLANNING", entries: [entry(4, "Four", 0)] },
  ]);
  assert.deepEqual(shown(mergeReading([place("s::x", "Other", "1", 2000)], reading)), [
    "3:0",
    "s::x",
    "1:4",
  ]);
});

test("a title on both sides is one card: the place further along", () => {
  linkListing("s::linked", {
    key: "a:5",
    id: 5,
    title: "Another name",
    altTitles: [],
    genres: [],
  });
  const reading = anilistReading([
    { status: "CURRENT", entries: [entry(5, "Five", 9), entry(6, "Six", 3), entry(7, "Seven", 8)] },
  ]);
  const items = mergeReading(
    [
      place("s::linked", "Something else", "4", 1),
      place("s::6", "Six", "3", 1),
      place("s::7", "Seven", "12.5", 1),
    ],
    reading,
  );
  assert.deepEqual(shown(items).sort(), ["5:9", "s::6", "s::7"]);
});

test("a title taken off the row stays off until AniList moves it on", () => {
  const at = (progress: number) =>
    shown(
      mergeReading(
        [],
        anilistReading([{ status: "CURRENT", entries: [entry(8, "Eight", progress)] }]),
        { 8: 2 },
      ),
    );
  assert.deepEqual(at(2), []);
  assert.deepEqual(at(3), ["8:3"]);
});
