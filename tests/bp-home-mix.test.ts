import assert from "node:assert/strict";
import test from "node:test";
import { resetHomeRows } from "../src/lib/home-customization";
import type { StreamingService } from "../src/lib/settings";
import {
  bpChristmasPlace,
  bpRowMix,
  bpStreamingTab,
  CHRISTMAS_ROW,
} from "../src/views/big-picture/bp-home-mix";
import { safeHomeRows } from "../src/views/big-picture/bp-home-rows";
import {
  bpAnimeAired,
  bpAnimeWhen,
  bpReadAnimeDates,
} from "../src/views/big-picture/bp-anime-dates";

const t = (key: string, vars?: Record<string, string | number>) =>
  key.replace(/\{(\w+)\}/g, (_, name: string) => String(vars?.[name] ?? ""));

test("each row keeps its key and gets the cards the Mixed Home gives it", () => {
  assert.equal(bpRowMix("tmdb-popular-movies"), "big");
  assert.equal(bpRowMix("tmdb-popular-tv"), "big");
  assert.equal(bpRowMix("anime-new"), "episodes");
  assert.equal(bpRowMix("anime-upcoming"), "days");
  for (const key of ["anime-popular", "tmdb-trending", "addon:x:y", "constructor"])
    assert.equal(bpRowMix(key), "posters", key);
});

test("Christmas Picks stands under Streaming until it is moved, and stays hidden when hidden", () => {
  const saved = resetHomeRows();
  const catalog = ["trending", "popular"];
  assert.deepEqual(bpChristmasPlace(saved, catalog), { after: null });
  assert.deepEqual(
    bpChristmasPlace({ ...saved, order: ["trending", CHRISTMAS_ROW, "popular"] }, catalog),
    { after: "trending" },
  );
  assert.deepEqual(
    bpChristmasPlace({ ...saved, order: ["popular", "gone", CHRISTMAS_ROW] }, catalog),
    { after: "popular" },
  );
  assert.equal(bpChristmasPlace({ ...saved, hidden: [CHRISTMAS_ROW] }, catalog), null);
});

test("one Streaming row shows the services that are on and keeps every saved choice", () => {
  const on: StreamingService[] = ["netflix", "disney", "hulu"];
  assert.equal(bpStreamingTab(on, null), "netflix");
  assert.equal(bpStreamingTab(on, "hulu"), "hulu");
  assert.equal(bpStreamingTab(["disney"], "hulu"), "disney");
  assert.equal(bpStreamingTab([], "hulu"), null);
  // What was hidden, moved or renamed on any device comes through as it was saved.
  const saved = {
    ...resetHomeRows(),
    order: ["services", "trending", "svc:netflix:popular"],
    hidden: ["svc:netflix:popular"],
    renamed: { services: "Mine" },
    numerals: ["trending"],
  };
  const read = safeHomeRows(structuredClone(saved));
  for (const key of ["order", "hidden", "renamed", "numerals"] as const)
    assert.deepEqual(read[key], saved[key], key);
});

const NOW = new Date(2026, 11, 18, 12).getTime();
const at = (day: number, hour = 11) => new Date(2026, 11, day, hour).getTime() / 1000;
const media = (over: object) => ({
  id: 1,
  idMal: 10,
  bannerImage: null,
  nextAiringEpisode: null,
  startDate: null,
  ...over,
});

test("a new episode names its number and its day", () => {
  const dates = bpReadAnimeDates(
    [
      media({ nextAiringEpisode: { episode: 13, airingAt: at(25) } }),
      media({ id: 2, idMal: 20, nextAiringEpisode: { episode: 5, airingAt: at(20) } }),
      media({ id: 3, idMal: 30, nextAiringEpisode: { episode: 1, airingAt: at(20) } }),
    ],
    [
      { mediaId: 1, episode: 12, airingAt: at(18) },
      { mediaId: 1, episode: 11, airingAt: at(11) },
    ],
  );
  assert.equal(bpAnimeAired(dates[10], t, "en", NOW), "Episode 12 · Today");
  assert.equal(bpAnimeAired(dates[20], t, "en", NOW), "Episode 4");
  assert.equal(bpAnimeAired(dates[30], t, "en", NOW), "");
  assert.equal(bpAnimeAired(undefined, t, "en", NOW), "");
});

test("an upcoming anime says its day as well as it is known", () => {
  const when = (over: object, info?: string) =>
    bpAnimeWhen(bpReadAnimeDates([media(over)], [])[10], info, t, "en", NOW);
  const next = (day: number) => ({ nextAiringEpisode: { episode: 6, airingAt: at(day) } });
  const start = (year: number, month: number | null, day: number | null) => ({
    startDate: { year, month, day },
  });
  assert.equal(when(next(19)).day, "Tomorrow");
  assert.match(when(next(19)).line, /^Episode 6, 11:00.AM$/);
  assert.equal(when(next(21)).day, "Monday");
  assert.equal(when(start(2027, 1, 9)).day, "Jan 9, 2027");
  assert.equal(when(start(2027, 4, null)).day, "April 2027");
  assert.equal(when(start(2027, null, null)).day, "2027");
  assert.equal(when({}, "2028").day, "2028");
  assert.equal(when({}).day, "Coming soon");
});
