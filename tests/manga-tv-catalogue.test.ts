import assert from "node:assert/strict";
import { test } from "node:test";
import {
  browseVariables,
  listingFromSource,
  MANGA_SHELVES,
  mergeSearch,
  plainSynopsis,
  toListing,
} from "../src/lib/manga/directory.ts";
import {
  bestSource,
  carriedPage,
  checkSource,
  coverage,
  findInSource,
  readableChapters,
  type SourceRow,
} from "../src/lib/manga/source-match.ts";
import { continueReading, linkListing, placesFor } from "../src/lib/manga/reading-links.ts";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  },
});

const frieren = toListing({
  id: 118586,
  idMal: 126287,
  title: {
    english: "Frieren: Beyond Journey’s End",
    romaji: "Sousou no Frieren",
    native: "葬送のフリーレン",
  },
  synonyms: ["Frieren at the Funeral"],
  averageScore: 89,
  startDate: { year: 2020 },
  description: "The demon king is dead.<br><br>Now what? &amp; more<br>(Source: Viz)",
});

const chapter = (id: string, number: string | null, language = "en") => ({
  id,
  chapter: number,
  language,
  pages: 0,
  downloaded: false,
});

const source = (id: string, hits: object[], chapters: object[] = []) =>
  ({
    id,
    name: id,
    popular: async () => [],
    search: async () => hits,
    detail: async () => null,
    chapters: async () => chapters,
    pageUrls: async () => [],
  }) as any;

test("a catalogue entry leads with its English name and a clean synopsis", () => {
  assert.equal(frieren.title, "Frieren: Beyond Journey’s End");
  assert.equal(frieren.score, 8.9);
  assert.ok(frieren.altTitles.includes("Sousou no Frieren"));
  assert.equal(frieren.synopsis, "The demon king is dead. Now what? & more");
  assert.equal(plainSynopsis(""), undefined);
});

test("browse asks only for what a filter sets", () => {
  const popular = browseVariables(MANGA_SHELVES[0].filter, 1);
  assert.deepEqual(Object.keys(popular), ["page", "perPage", "sort"]);
  const recent = browseVariables(
    { sort: "POPULARITY_DESC", genres: [], minScore: 0, recent: true },
    1,
    new Date(2026, 11, 13),
  );
  assert.equal((recent as { after: number }).after, 20250601);
});

test("search keeps catalogue titles first and never brings back what it hid", () => {
  const merged = mergeSearch("frieren", { items: [frieren], hidden: ["frierensecretnights"] }, [
    { id: "a::1", title: "Sousou no Frieren" },
    { id: "a::2", title: "Frieren Secret Nights" },
    { id: "a::3", title: "Frieren Doujinshi" },
    { id: "a::4", title: "Frieren Anthology" },
    { id: "b::9", title: "Frieren: Anthology" },
    { id: "b::5", title: "Something Else" },
  ]);
  assert.deepEqual(
    merged.map((m) => m.key),
    ["a:118586", "s:a::4"],
  );
});

test("a source's copy is found by any exact name and nothing close to it", async () => {
  const hit = await findInSource(
    source("fire", [
      { id: "1", title: "Frieren: The Novel" },
      { id: "2", title: "FRIEREN - Beyond Journey's End" },
    ]),
    frieren,
  );
  assert.equal(hit?.id, "fire::2");
  assert.equal(await findInSource(source("x", [{ id: "1", title: "Frieren" }]), frieren), null);
  const alt = source("y", [{ id: "7", title: "Other", altTitles: ["Sousou no Frieren"] }]);
  assert.equal((await findInSource(alt, frieren))?.id, "y::7");
});

test("a source that errors is not the same as one without the title", async () => {
  const down = source("down", []);
  down.search = async () => {
    throw new Error("503");
  };
  assert.equal((await checkSource(down, frieren)).kind, "failed");
  assert.equal((await checkSource(source("none", []), frieren)).kind, "missing");
  const has = source("has", [{ id: "1", title: "Sousou no Frieren" }], [chapter("c1", "1")]);
  const state = await checkSource(has, frieren);
  assert.equal(state.kind === "found" && state.chapters[0].id, "has::c1");
});

test("reading order is one copy of each chapter in the reader's language", () => {
  const list = [
    chapter("3", "3"),
    chapter("2b", "2"),
    chapter("2", "2"),
    chapter("1", "1"),
    chapter("f1", "1", "fr"),
    chapter("e1", "1", "es-419"),
  ];
  assert.deepEqual(
    readableChapters(list, "en").map((c) => c.id),
    ["1", "2b", "3"],
  );
  assert.deepEqual(
    readableChapters(list, "es").map((c) => c.id),
    ["e1"],
  );
  assert.deepEqual(
    readableChapters(list, "de").map((c) => c.id),
    ["1", "2b", "3"],
  );
  assert.deepEqual(coverage([chapter("a", "12.1"), chapter("b", "12.2"), chapter("c", "13")]), {
    count: 2,
    latest: 13,
  });
});

test("the best source is current and complete, and a hand-picked one wins a tie", () => {
  const row = (id: string, numbers: number[], language = "en"): SourceRow => ({
    id,
    name: id,
    state: {
      kind: "found",
      manga: { id: `${id}::1`, title: "t" },
      chapters: numbers.map((n) => chapter(`${id}${n}`, String(n), language)),
    },
  });
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const rows: SourceRow[] = [
    { id: "z", name: "z", state: { kind: "missing" } },
    row("old", upTo(90)),
    row("gaps", [1, 2, 100]),
    row("full", upTo(100)),
    row("also", upTo(100)),
    row("foreign", upTo(120), "fr"),
  ];
  assert.equal(bestSource(rows, "en")?.id, "full");
  assert.equal(bestSource(rows, "en", "also")?.id, "also");
  assert.equal(bestSource(rows, "en", "old")?.id, "full");
  assert.equal(bestSource(rows, "fr")?.id, "foreign");
  assert.equal(bestSource([rows[0]], "en"), null);
});

test("a place carries over as a page for manga and as a share for webtoons", () => {
  assert.equal(carriedPage(10, 20, 21), 10);
  assert.equal(carriedPage(40, 80, 20), 10);
  assert.equal(carriedPage(30, 30, 20), 19);
  assert.equal(carriedPage(3, 0, 0), 0);
});

test("one series read in two sources is one card, and the newest place wins", () => {
  stored.clear();
  const place = (id: string, title: string, updatedAt: number) => ({
    id,
    title,
    chapterId: `${id}-c`,
    chapterNumber: "1",
    chapterLabel: "Chapter 1",
    page: 1,
    totalPages: 10,
    updatedAt,
  });
  const progress = [
    place("a::1", "Sousou no Frieren", 10),
    place("b::2", "Frieren: Beyond Journey’s End", 20),
    place("b::3", "Another", 15),
  ];
  linkListing("a::1", frieren);
  linkListing("b::2", frieren);
  assert.deepEqual(
    continueReading(progress).map((c) => [c.listing.key, c.entry.id]),
    [
      ["a:118586", "b::2"],
      ["s:b::3", "b::3"],
    ],
  );
  assert.deepEqual(
    placesFor(frieren, progress).map((p) => p.id),
    ["b::2", "a::1"],
  );
  const other = listingFromSource({ id: "b::3", title: "Another" });
  assert.deepEqual(
    placesFor(other, progress).map((p) => p.id),
    ["b::3"],
  );
});
