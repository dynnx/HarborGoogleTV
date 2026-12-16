import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import type { CalendarItem } from "../src/lib/calendar-core.ts";
import type { BpCalendarSource } from "../src/views/big-picture/calendar/bp-calendar-days.ts";
import {
  createCalendarStore,
  type FeedReport,
} from "../src/views/big-picture/calendar/bp-calendar-store.ts";

const MONTH = { year: 2026, month: 11 };
const MINUTE = 60_000;

const item = (id: string): CalendarItem => ({
  id,
  type: "tv",
  name: id,
  poster: null,
  background: null,
  releaseDate: "2026-12-18",
  isAnime: false,
  overview: "",
  voteAverage: 0,
});

type Call = {
  source: BpCalendarSource;
  report: FeedReport;
  resolve: (items: CalendarItem[]) => void;
  reject: () => void;
};

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const world = { online: true, now: 0 };
  const calls: Call[] = [];
  const store = createCalendarStore(
    () => world.online,
    () => world.now,
  );
  const load = (
    more: { owner?: string; followed?: string; retry?: boolean; month?: number } = {},
  ) =>
    store.load(
      {
        owner: more.owner ?? "me",
        month: { year: 2026, month: more.month ?? MONTH.month },
        sources: ["library", "anticipated"],
        followed: more.followed ?? "",
        retry: more.retry,
      },
      (source, _month, report) =>
        new Promise((resolve, reject) => {
          calls.push({ source, report, resolve, reject: () => reject(new Error("down")) });
        }),
    );
  const settle = () => new Promise<void>((done) => setImmediate(done));
  const feed = (source: BpCalendarSource) => store.feed(MONTH, source);
  return { world, calls, store, load, settle, feed };
}

test("feeds arrive one by one and say where they came from", async (t) => {
  const { calls, load, settle, feed } = setup(t);
  load();
  assert.equal(feed("library")?.status, "loading");
  calls[0].report.items([item("early")]);
  calls[0].report.count(1, 3);
  assert.equal(feed("library")?.entries[0].source, "library");
  assert.deepEqual(feed("library")?.titles, { done: 1, total: 3 });
  calls[1].resolve([item("b")]);
  await settle();
  assert.equal(feed("anticipated")?.status, "ready");
  assert.equal(feed("library")?.status, "loading");
  calls[0].resolve([item("early"), item("late")]);
  await settle();
  assert.equal(feed("library")?.entries.length, 2);
});

test("a month is asked for again only once it is old", async (t) => {
  const { world, calls, load, settle } = setup(t);
  load();
  load();
  assert.equal(calls.length, 2);
  for (const call of calls) call.resolve([item("a")]);
  await settle();
  world.now = 29 * MINUTE;
  load();
  assert.equal(calls.length, 2);
  world.now = 31 * MINUTE;
  load();
  assert.equal(calls.length, 4);
});

test("an empty answer without a network is a failure, and only a retry asks again", async (t) => {
  const { world, calls, load, settle, feed } = setup(t);
  world.online = false;
  load();
  calls[0].resolve([]);
  calls[1].reject();
  await settle();
  assert.equal(feed("library")?.status, "failed");
  assert.equal(feed("anticipated")?.status, "failed");
  load();
  assert.equal(calls.length, 2);
  world.online = true;
  load({ retry: true });
  assert.equal(calls.length, 4);
  calls[2].resolve([]);
  await settle();
  assert.equal(feed("library")?.status, "ready");
});

test("a silent feed is given up on, unless it keeps reporting, and may still answer", async (t) => {
  const { calls, load, settle, feed } = setup(t);
  load();
  t.mock.timers.tick(40_000);
  calls[0].report.count(5, 90);
  t.mock.timers.tick(10_000);
  assert.equal(feed("anticipated")?.status, "failed");
  assert.equal(feed("library")?.status, "loading");
  calls[1].resolve([item("late")]);
  await settle();
  assert.equal(feed("anticipated")?.status, "ready");
  t.mock.timers.tick(50_000);
  assert.equal(feed("library")?.status, "failed");
});

test("saving a title asks the library again and nothing else", async (t) => {
  const { calls, load, settle, feed } = setup(t);
  load({ followed: "tt1" });
  calls[0].resolve([item("old")]);
  calls[1].resolve([]);
  await settle();
  load({ followed: "tt1,tt2" });
  assert.deepEqual(
    calls.slice(2).map((call) => call.source),
    ["library"],
  );
  // What was known stays on screen meanwhile.
  assert.equal(feed("library")?.entries[0].id, "old");
});

test("another profile never sees or receives the last one's library", async (t) => {
  const { calls, load, settle, feed } = setup(t);
  load({ owner: "parent" });
  load({ owner: "guest" });
  assert.equal(calls.length, 4);
  calls[0].resolve([item("private")]);
  await settle();
  assert.deepEqual(feed("library")?.entries, []);
  assert.equal(feed("library")?.status, "loading");
});

test("only the months visited last are kept", async (t) => {
  const { calls, load, settle, store } = setup(t);
  for (let month = 0; month < 9; month++) load({ month });
  for (const call of calls) call.resolve([]);
  await settle();
  assert.equal(store.feed({ year: 2026, month: 0 }, "library"), undefined);
  assert.equal(store.feed({ year: 2026, month: 1 }, "library")?.status, "ready");
});

test("an answer for the library as it was before a title was saved is dropped", async (t) => {
  const { calls, load, settle, feed } = setup(t);
  load({ followed: "tt1" });
  load({ followed: "tt1,tt2" });
  calls[2].resolve([item("one"), item("two")]);
  await settle();
  calls[0].resolve([item("one")]);
  await settle();
  assert.equal(feed("library")?.entries.length, 2);
});
