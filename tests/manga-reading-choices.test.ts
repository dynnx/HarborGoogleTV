import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const values = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    get length() {
      return values.size;
    },
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => void values.set(k, v),
    removeItem: (k: string) => void values.delete(k),
    key: (i: number) => [...values.keys()][i] ?? null,
  },
});
const KEY = "harbor.bp.manga.v1";
// What an older Harbor left behind, before anything here is read for the first time.
values.set(
  KEY,
  JSON.stringify({ modes: { "a:1": "double" }, directions: { "a:1": "ltr" }, gap: true }),
);

const prefs = await import("../src/lib/manga/reading-prefs.ts");
const { chosenLayout, titleKeyOf, usualDirection } = await import("../src/lib/manga/title-layout");
const { nextPick, tvMode } = await import("../src/lib/manga/tv-reader.ts");
const reader = await import("../src/views/manga/manga-reader/reader-prefs.ts");
const { matchesChapter } = await import("../src/lib/manga/chapter-search.ts");
const { chaptersToSave } = await import("../src/lib/manga/save-ahead.ts");
const { linkListing } = await import("../src/lib/manga/reading-links.ts");
const { markMangaChapterRead, markMangaReadThrough } =
  await import("../src/lib/manga/read-through.ts");
const progress = await import("../src/lib/manga-progress.ts");
const { isDurableKey } = await import("../src/lib/durable-store.ts");

beforeEach(() => {
  for (const key of values.keys()) if (key !== KEY) values.delete(key);
});

test("choices from before are kept, and what is new starts switched off", () => {
  assert.deepEqual(prefs.titleLayout("a:1"), { mode: "double", direction: "ltr" });
  const held = prefs.getMangaReadingPrefs();
  assert.equal(held.gap, true);
  assert.equal(held.dataSaver, false);
  assert.equal(held.saveAhead, 0);
  assert.equal(held.deleteRead, false);
  assert.ok(isDurableKey(KEY));
});

test("a title's layout and direction are set, told, and handed back one by one", () => {
  let told = 0;
  const stop = prefs.subscribeMangaReadingPrefs(() => (told += 1));
  prefs.setTitleLayout("a:2", { mode: "strip", direction: "rtl" });
  prefs.setTitleLayout("a:2", { mode: undefined });
  stop();
  prefs.setTitleLayout("a:3", { direction: "ltr" });
  assert.equal(told, 2);
  assert.deepEqual(prefs.titleLayout("a:2"), { mode: undefined, direction: "rtl" });
  assert.deepEqual(Object.keys(prefs.titleLayouts()).sort(), ["a:1", "a:2", "a:3"]);
  const stored = JSON.parse(values.get(KEY)!);
  assert.deepEqual(stored.modes, { "a:1": "double" });
  assert.deepEqual(stored.directions, { "a:1": "ltr", "a:2": "rtl", "a:3": "ltr" });
});

test("every copy of a title shares one key", () => {
  linkListing("src::one", { key: "a:7", id: 7, title: "T", altTitles: [], genres: [] });
  assert.equal(titleKeyOf("src::one"), "a:7");
  assert.equal(titleKeyOf("al::7"), "a:7");
  assert.equal(titleKeyOf("src::other"), "s:src::other");
});

test("webtoons scroll, manga turns pages, and the rest keeps the usual layout", () => {
  const pick = (country: string | undefined, strip: boolean, usual: prefs.TitleMode) =>
    chosenLayout({ country, strip, usual });
  assert.equal(pick("JP", false, "strip"), "paged");
  assert.equal(pick("JP", false, "double"), "double");
  assert.equal(pick("JP", true, "paged"), "strip");
  assert.equal(pick("KR", false, "paged"), "strip");
  assert.equal(pick("KR", false, "long-h"), "long-h");
  assert.equal(pick(undefined, false, "strip"), "strip");
  assert.equal(pick(undefined, false, "book"), "book");
  assert.equal(usualDirection("JP", true), true);
  assert.equal(usualDirection("KR", true), false);
  assert.equal(usualDirection(undefined, false), false);
});

test("the desktop's layouts survive the way to Big Picture and back", () => {
  for (const mode of ["long", "long-h", "paged", "double", "book"] as const)
    assert.equal(reader.readerModeOf(reader.titleModeOf(mode)), mode);
  assert.deepEqual((["strip", "long-h", "paged", "double", "book"] as const).map(tvMode), [
    "strip",
    "strip",
    "paged",
    "double",
    "double",
  ]);
});

test("the layout button goes through every layout and back to Harbor's choice", () => {
  for (const automatic of ["paged", "strip"] as const) {
    const seen = [undefined as ReturnType<typeof nextPick>];
    for (let i = 0; i < 4; i += 1) seen.push(nextPick(seen[seen.length - 1], automatic));
    assert.equal(seen[1] === automatic, false, "the first press changes what is shown");
    assert.equal(new Set(seen.slice(0, 4)).size, 4);
    assert.equal(seen[4], undefined);
  }
});

test("Harbor chooses the layout only for readers who never picked one", () => {
  assert.equal(reader.loadPrefs().autoLayout, true);
  values.set(reader.PREFS_KEY, JSON.stringify({ privateReading: true }));
  assert.equal(reader.loadPrefs().autoLayout, true);
  values.set(reader.PREFS_KEY, JSON.stringify({ mode: "book", zoom: 1.5 }));
  assert.equal(reader.loadPrefs().autoLayout, false);
  assert.equal(reader.loadPrefs().mode, "book");
  reader.saveUsualLayout(null);
  assert.equal(reader.loadPrefs().autoLayout, true);
  assert.equal(reader.loadPrefs().zoom, 1.5);
  reader.saveUsualLayout("double");
  assert.equal(reader.loadPrefs().autoLayout, false);
  assert.equal(reader.loadPrefs().mode, "double");
  assert.equal(reader.loadPrefs("another.reader").autoLayout, false);
});

const chapter = (n: string, more: object = {}) => ({
  id: `src::${n}`,
  chapter: n,
  language: "en",
  pages: 10,
  ...more,
});

test("a number finds its chapter and the parts of it", () => {
  const found = (q: string) =>
    ["1", "12", "12.5", "112", "120"].filter((n) => matchesChapter(chapter(n), q));
  assert.deepEqual(found("12"), ["12", "12.5"]);
  assert.deepEqual(found("ch. 12.5"), ["12.5"]);
  assert.equal(found("").length, 5);
  assert.ok(matchesChapter(chapter("3", { title: "The Hero Returns" }), "hero"));
  assert.ok(matchesChapter({ chapter: null }, "oneshot"));
});

test("saving ahead takes the next unread chapters and never looks back", () => {
  const list = [
    chapter("1"),
    chapter("2"),
    chapter("3"),
    chapter("4", { serverRead: true }),
    chapter("5"),
    chapter("6"),
  ];
  const ids = (from: string, count: number) =>
    chaptersToSave(list, `src::${from}`, count, (id) => id === "src::3").map((c) => c.chapter);
  assert.deepEqual(ids("2", 2), ["5", "6"]);
  assert.deepEqual(ids("2", 1), ["5"]);
  assert.deepEqual(ids("6", 3), []);
  assert.deepEqual(ids("2", 0), []);
  assert.deepEqual(ids("99", 3), []);
});

test("marking the chapter being read moves the place on, and no other mark does", () => {
  const manga = { id: "src::m", title: "T" };
  const list = ["1", "2", "3"].map((n) => chapter(n));
  const label = (c: { chapter: string | null }) => `Chapter ${c.chapter}`;
  const place = () => progress.listMangaProgress("p")[0];
  progress.updateMangaTitleProgress("p", {
    ...manga,
    chapterId: "src::2",
    chapterNumber: "2",
    chapterLabel: "Chapter 2",
    page: 4,
    totalPages: 10,
    updatedAt: 1,
  });
  assert.ok(markMangaChapterRead("p", manga, list, list[0], label));
  assert.equal(place().page, 4);
  assert.ok(markMangaChapterRead("p", manga, list, list[1], label));
  assert.equal(place().chapterId, "src::3");
  assert.equal(place().upNext, true);
  assert.ok(markMangaChapterRead("p", manga, list, list[2], label));
  assert.equal(place().completed, true);
  assert.equal(progress.listReadMangaChapters("p", manga.id).length, 3);
});

test("a chapter marked on one screen is read on the others, whichever id they use", () => {
  const read = () => progress.readMangaChapterSet("q", "src::m");
  progress.recordMangaChaptersRead("q", "src::m", ["5", "src::6", "other::7"]);
  for (const id of ["5", "src::5", "6", "src::6", "other::7"]) assert.ok(read().has(id), id);
  assert.equal(read().has("src::other::7"), false);
  assert.equal(read().has("7"), false);
  progress.removeMangaChapterRead("q", "src::m", "src::5");
  assert.equal(read().has("5"), false);
  progress.recordMangaChaptersRead("q", "m", ["5"]);
  assert.equal(progress.readMangaChapterSet("q", "m").size, 1);
});

test("the place moves on when it was kept under the chapter's other id", () => {
  const manga = { id: "src::n", title: "N" };
  const list = ["1", "2", "3"].map((n) => ({ ...chapter(n), id: n }));
  progress.updateMangaTitleProgress("q", {
    ...manga,
    chapterId: "src::2",
    chapterNumber: "2",
    chapterLabel: "Chapter 2",
    page: 4,
    totalPages: 10,
    updatedAt: 1,
  });
  assert.ok(markMangaReadThrough("q", manga, list, list[1], (c) => `Chapter ${c.chapter}`));
  assert.equal(progress.listMangaProgress("q").find((e) => e.id === "src::n")?.chapterId, "3");
});
