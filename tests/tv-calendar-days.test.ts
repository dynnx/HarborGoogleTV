import assert from "node:assert/strict";
import test from "node:test";
import {
  addMonths,
  dayThumb,
  dayTitles,
  entriesByDay,
  filterEntries,
  mergeFeeds,
  monthWeeks,
  stepDay,
  type BpCalendarEntry,
  type BpCalendarSource,
} from "../src/views/big-picture/calendar/bp-calendar-days.ts";

const DECEMBER = { year: 2026, month: 11 };

function entry(
  name: string,
  releaseDate: string,
  source: BpCalendarSource,
  more: Partial<BpCalendarEntry> = {},
): BpCalendarEntry {
  return {
    id: `${source}:${name}:${releaseDate}`,
    type: "tv",
    name,
    poster: null,
    background: null,
    releaseDate,
    isAnime: false,
    overview: "",
    voteAverage: 0,
    source,
    ...more,
  };
}

test("a month is drawn as whole weeks with none that holds only other months", () => {
  const december = monthWeeks(DECEMBER, false);
  assert.equal(december.length, 35);
  assert.equal(december[0].iso, "2026-11-29");
  // February 2026 starts on a Sunday and is exactly four weeks long.
  assert.equal(monthWeeks({ year: 2026, month: 1 }, false).length, 28);
  assert.equal(monthWeeks({ year: 2026, month: 1 }, true)[0].iso, "2026-01-26");
});

test("arrows step by day inside the month", () => {
  assert.equal(stepDay(DECEMBER, "2026-12-15", "next", false), "2026-12-16");
  assert.equal(stepDay(DECEMBER, "2026-12-15", "previous", false), "2026-12-14");
  assert.equal(stepDay(DECEMBER, "2026-12-15", "down", false), "2026-12-22");
  assert.equal(stepDay(DECEMBER, "2026-12-15", "up", false), "2026-12-08");
});

test("past the left or right edge the month turns and the week row stays", () => {
  assert.equal(stepDay(DECEMBER, "2026-12-12", "next", false), "2027-01-03");
  assert.equal(stepDay(DECEMBER, "2026-12-06", "previous", false), "2026-11-14");
  // The first week of January 2027 only starts on Friday.
  assert.equal(stepDay(DECEMBER, "2026-12-05", "next", false), "2027-01-01");
});

test("a six week month turns into a shorter one on its last week", () => {
  const january = { year: 2027, month: 0 };
  assert.equal(monthWeeks(january, false).length, 42);
  assert.equal(stepDay(january, "2027-01-31", "previous", false), "2026-12-31");
});

test("a dimmed neighbour leads into its own month", () => {
  assert.equal(stepDay(DECEMBER, "2026-12-01", "previous", false), "2026-11-30");
  assert.equal(stepDay(DECEMBER, "2026-12-31", "next", false), "2027-01-01");
  assert.equal(stepDay(DECEMBER, "2026-12-31", "down", false), "2027-01-07");
});

test("up from the first week leaves the grid", () => {
  assert.equal(stepDay(DECEMBER, "2026-12-03", "up", false), null);
  assert.equal(stepDay(DECEMBER, "2026-12-07", "up", false), null);
});

test("every day of a year can be walked forwards and back", () => {
  for (const mondayFirst of [false, true]) {
    let month = { year: 2027, month: 0 };
    for (let i = 0; i < 12; i++, month = addMonths(month, 1)) {
      for (const cell of monthWeeks(month, mondayFirst).filter((one) => one.inMonth)) {
        for (const move of ["next", "previous", "down"] as const) {
          assert.match(stepDay(month, cell.iso, move, mondayFirst) ?? "", /^\d{4}-\d\d-\d\d$/);
        }
      }
    }
  }
});

test("a premiere known by two feeds is listed once, as the numbered episode", () => {
  const merged = mergeFeeds([
    [entry("Frisco King", "2026-12-18", "releases")],
    [entry("Frisco King S01E01: Pilot", "2026-12-18", "library", { id: "tt1:1:1" })],
  ]);
  assert.deepEqual(
    merged.map((one) => one.source),
    ["library"],
  );
});

test("two episodes on a day stay apart, and titles in other scripts are not mixed up", () => {
  const merged = mergeFeeds([
    [
      entry("Show S01E01: One", "2026-12-18", "library", { id: "tt1:1:1" }),
      entry("Show S01E02: Two", "2026-12-18", "library", { id: "tt1:1:2" }),
    ],
    [entry("聊斋", "2026-12-18", "releases"), entry("鬼滅", "2026-12-18", "releases")],
  ]);
  assert.equal(merged.length, 4);
});

test("days group their releases and show one picture per title", () => {
  const list = [
    entry("Show S01E01: One", "2026-12-18", "library", { id: "tt1:1:1", imdbId: "tt1" }),
    entry("Show S01E02: Two", "2026-12-18", "library", { id: "tt1:1:2", imdbId: "tt1" }),
    entry("Film", "2026-12-19", "releases", { type: "movie" }),
  ];
  const days = entriesByDay(list);
  assert.equal(days.get("2026-12-18")?.length, 2);
  assert.equal(dayTitles(days.get("2026-12-18") ?? []).length, 1);
  assert.equal(days.get("2026-12-20"), undefined);
});

test("hidden anime stays out of every filter", () => {
  const list = [
    entry("Anime", "2026-12-18", "library", { isAnime: true }),
    entry("Show", "2026-12-18", "library"),
  ];
  const names = (hide: boolean, media: "all" | "anime" | "tv") =>
    filterEntries(list, media, hide).map((one) => one.name);
  assert.deepEqual(names(true, "all"), ["Show"]);
  assert.deepEqual(names(true, "anime"), []);
  assert.deepEqual(names(false, "anime"), ["Anime"]);
  assert.deepEqual(names(false, "tv"), ["Show"]);
});

test("TMDB posters are asked for thumbnail-sized and others are left alone", () => {
  assert.equal(
    dayThumb("https://image.tmdb.org/t/p/w500/a.jpg"),
    "https://image.tmdb.org/t/p/w92/a.jpg",
  );
  assert.equal(dayThumb("https://example.org/a.jpg"), "https://example.org/a.jpg");
});
