import assert from "node:assert/strict";
import test from "node:test";
import { computeYearReview, yearsWithData, type DayLog } from "../src/lib/year-in-review.ts";

const H = 3_600_000;
const log: DayLog = {
  "2026-03-01": { a: { name: "Show A", type: "series", ms: 2 * H }, b: { name: "Film B", type: "movie", ms: 1 * H } },
  "2026-03-02": { a: { name: "Show A", type: "series", ms: 1 * H } },
  "2026-03-03": { c: { name: "Show C", type: "series", ms: 0.5 * H } },
  "2026-03-10": { a: { name: "Show A", type: "series", ms: 1 * H } },
  "2025-12-31": { z: { name: "Old", type: "movie", ms: 2 * H } },
};

test("year review adds up one year from the local log", () => {
  assert.deepEqual(yearsWithData(log), [2026, 2025]);
  const review = computeYearReview(log, 2026);
  assert.equal(review.hours, 5.5);
  assert.equal(review.daysWatched, 4);
  assert.equal(review.titles, 3);
  assert.equal(review.movieMs, 1 * H);
  assert.equal(review.longestStreak, 3);
  assert.equal(review.top[0].name, "Show A");
  assert.equal(review.top[0].ms, 4 * H);
  assert.equal(review.busiestDay?.day, "2026-03-01");
  assert.equal(review.busiestMonth?.month, 2);
  assert.equal(computeYearReview(log, 2024).totalMs, 0);
});
