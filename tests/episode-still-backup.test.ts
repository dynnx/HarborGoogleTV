import assert from "node:assert/strict";
import test from "node:test";
import { pickStill } from "../src/lib/episode-still-backup";

const list = [
  { season: 1, episode: 1, aired: "2020-10-03", image: "a" },
  { season: 2, episode: 1, aired: "2023-07-06", image: "b" },
  { season: 2, episode: 2, aired: "2023-07-13", image: null },
  { season: 0, episode: 1, aired: "2022-01-01", image: "special" },
  { season: 20, episode: 1, aired: "2021-11-21", image: "by date" },
  { season: 30, episode: 1, aired: "2024-01-01", image: "x" },
  { season: 30, episode: 2, aired: "2024-01-01", image: "y" },
];

test("an episode is found by its numbers", () => {
  assert.equal(pickStill(list, { season: 2, episode: 1, aired: "2023-07-06T15:00:00.000Z" }), "b");
  assert.equal(pickStill(list, { season: 2, episode: 1 }), "b");
  assert.equal(pickStill(list, { season: 2, episode: 2, aired: "2023-07-13" }), null);
});

test("a show cut into other seasons is found by date, when only one came out then", () => {
  assert.equal(pickStill(list, { season: 21, episode: 109, aired: "2021-11-21" }), "by date");
  assert.equal(pickStill(list, { season: 1, episode: 1, aired: "2021-11-21" }), "by date");
  assert.equal(pickStill(list, { season: 40, episode: 9, aired: "2024-01-01" }), null);
});

test("a special needs its date to match", () => {
  assert.equal(pickStill(list, { season: 0, episode: 1, aired: "2022-01-01" }), "special");
  assert.equal(pickStill(list, { season: 0, episode: 1, aired: "2022-03-01" }), null);
  assert.equal(pickStill(list, { season: 0, episode: 1 }), null);
});
