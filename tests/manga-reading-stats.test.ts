import assert from "node:assert/strict";
import test from "node:test";

const stored = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    get length() {
      return stored.size;
    },
    key: (i: number) => [...stored.keys()][i] ?? null,
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  },
});

const { dayKey, lastDays, noteChapterFinished, readingDays, readingStreak } =
  await import("../src/lib/manga/reading-stats.ts");
const { countReadMangaChapters, recordMangaChapterRead, recordMangaChaptersRead } =
  await import("../src/lib/manga-progress.ts");

const day = (d: number, hour = 23) => new Date(2026, 2, d, hour, 30);

test("a streak runs over month ends, and today without a chapter does not end it", () => {
  for (const date of [new Date(2026, 1, 27), new Date(2026, 1, 28), day(1), day(1, 8), day(2)])
    noteChapterFinished("p", date);
  const days = readingDays("p");
  assert.equal(days[dayKey(day(1))], 2);
  assert.equal(readingStreak(days, day(2)), 4);
  assert.equal(readingStreak(days, day(3, 1)), 4);
  assert.equal(readingStreak(days, day(4)), 0);
  assert.equal(readingStreak({}, day(4)), 0);
  assert.deepEqual(
    lastDays(days, 4, day(3)).map((d) => d.chapters),
    [1, 2, 1, 0],
  );
});

test("a finished chapter counts for the day once; catching up in bulk does not", () => {
  const today = () => readingDays("q")[dayKey(new Date())] ?? 0;
  recordMangaChapterRead("q", "a::one", "c1");
  recordMangaChapterRead("q", "a::one", "c1");
  assert.equal(today(), 1);
  recordMangaChaptersRead("q", "a::one", ["c1", "c2", "c3", "c4"]);
  assert.equal(today(), 1);
  recordMangaChapterRead("q", "a::two", "d1");
  assert.equal(today(), 2);
  assert.equal(countReadMangaChapters("q"), 5);
});
