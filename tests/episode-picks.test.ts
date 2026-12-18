import assert from "node:assert/strict";
import test from "node:test";
import { pickEpisodes, type ShowProgress } from "../src/lib/episode-picks";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 18, 12);

const ep = (seriesId: string, season: number, episode: number, days: number, name = seriesId) => ({
  seriesId,
  seriesName: name,
  season,
  episode,
  at: NOW + days * DAY,
});

const pick = (
  episodes: ReturnType<typeof ep>[],
  progress: Record<string, ShowProgress>,
  marked: Record<string, boolean> = {},
) => {
  const out = pickEpisodes(episodes, {
    progressOf: (id) => progress[id],
    marked: (e) => marked[`${e.seriesId}:${e.season}:${e.episode}`],
    now: NOW,
  });
  const short = (e: ReturnType<typeof ep>) => `${e.seriesId}:${e.season}:${e.episode}`;
  return { ...out, fresh: out.fresh.map(short), coming: out.coming.map(short) };
};

test("new releases: the oldest unseen one of each started show, newest show first", () => {
  const out = pick(
    [
      ep("tt1", 2, 4, -9),
      ep("tt1", 2, 5, -2),
      ep("tt2", 1, 8, -1),
      ep("tt3", 1, 1, -3), // never started
      ep("tt4", 1, 1, -15), // too long ago
      ep("tt1", 0, 1, -1), // a special
    ],
    { tt1: { season: 2, episode: 3 }, tt2: { season: 1, episode: 7 }, tt4: { lastWatched: 1 } },
  );
  assert.deepEqual(out.fresh, ["tt2:1:8", "tt1:2:4"]);
  assert.deepEqual(out.freshKeys, ["tt1:2:4", "tt1:2:5", "tt2:1:8"]);
});

test("the episode somebody is on counts as seen, unless it is the next one to watch", () => {
  const list = [ep("tt1", 2, 4, -1)];
  assert.deepEqual(pick(list, { tt1: { season: 2, episode: 4 } }).fresh, []);
  assert.deepEqual(pick(list, { tt1: { season: 2, episode: 4, next: true } }).fresh, ["tt1:2:4"]);
  assert.deepEqual(pick(list, { tt1: { season: 3, episode: 1 } }).fresh, []);
});

test("a mark of seen or unseen wins over the place in the show", () => {
  const list = [ep("tt1", 2, 4, -1)];
  assert.deepEqual(pick(list, { tt1: { season: 2, episode: 3 } }, { "tt1:2:4": true }).fresh, []);
  assert.deepEqual(pick(list, { tt1: { season: 2, episode: 4 } }, { "tt1:2:4": false }).fresh, [
    "tt1:2:4",
  ]);
});

test("anime goes by the day last watched, as its numbers differ by source", () => {
  const list = [ep("kitsu:7", 1, 12, -5)];
  const seen = (days: number) => ({
    "kitsu:7": { season: 1, episode: 2, lastWatched: NOW + days * DAY },
  });
  assert.deepEqual(pick(list, seen(-1)).fresh, []);
  assert.deepEqual(pick(list, seen(-8)).fresh, ["kitsu:7:1:12"]);
});

test("coming up: the next one of every followed show within two weeks, soonest first", () => {
  const out = pick(
    [
      ep("tt1", 1, 3, 9),
      ep("tt1", 1, 2, 2),
      ep("tt2", 1, 1, 1),
      ep("tt3", 1, 1, 15),
      ep("kitsu:9", 1, 5, 3, "One Piece"),
      ep("tt9", 22, 5, 3.5, "ONE PIECE"), // the same show from a second list
    ],
    {},
  );
  assert.deepEqual(out.coming, ["tt2:1:1", "tt1:1:2", "kitsu:9:1:5"]);
  assert.deepEqual(out.fresh, []);
});
