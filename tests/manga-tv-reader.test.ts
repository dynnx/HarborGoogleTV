import assert from "node:assert/strict";
import { test } from "node:test";
import { chapterName, looksLikeStrip, spreadsOf, startFrom } from "../src/lib/manga/tv-reader.ts";

const chapters = ["1", "2", "3.5", "5"].map((n) => ({
  id: `c${n}`,
  chapter: n,
  pages: 0,
  language: "en",
}));
const place = (over: object) => ({
  id: "m",
  title: "t",
  chapterId: "c2",
  chapterNumber: "2",
  chapterLabel: "",
  page: 4,
  totalPages: 20,
  updatedAt: 1,
  ...over,
});

test("reading goes on at the saved page, or at the next chapter once finished", () => {
  assert.deepEqual(startFrom(chapters, undefined), { index: 0, page: 0, total: 0 });
  assert.deepEqual(startFrom(chapters, place({})), { index: 1, page: 3, total: 20 });
  assert.deepEqual(startFrom(chapters, place({ completed: true })), {
    index: 2,
    page: 0,
    total: 0,
  });
  const last = place({ chapterId: "c5", chapterNumber: "5", completed: true });
  assert.equal(startFrom(chapters, last).index, 3);
});

test("another source's place is matched by number, or moves on to what exists", () => {
  assert.equal(startFrom(chapters, place({ chapterId: "x", chapterNumber: "3.50" })).index, 2);
  assert.equal(startFrom(chapters, place({ chapterId: "x", chapterNumber: "4" })).index, 3);
  assert.equal(startFrom(chapters, place({ chapterId: "x", chapterNumber: null })).index, 0);
});

test("pages pair up around a lone cover and wide spreads", () => {
  assert.deepEqual(
    spreadsOf(6, () => false, true),
    [[0], [1, 2], [3, 4], [5]],
  );
  assert.deepEqual(
    spreadsOf(6, (p) => p === 3, false),
    [[0, 1], [2], [3], [4, 5]],
  );
  assert.deepEqual(
    spreadsOf(0, () => false, true),
    [],
  );
});

test("mostly tall pages read as one strip", () => {
  const tall = { w: 800, h: 3000 };
  const page = { w: 800, h: 1150 };
  assert.equal(looksLikeStrip([tall, tall]), false);
  assert.equal(looksLikeStrip([tall, tall, page]), true);
  assert.equal(looksLikeStrip([tall, page, page]), false);
});

test("a title that only repeats the number is dropped", () => {
  assert.deepEqual(chapterName({ chapter: "12.5", title: "Ch. 12.5" }), {
    number: "12.5",
    title: null,
  });
  assert.equal(
    chapterName({ chapter: "12", title: "The Hero's Journey" }).title,
    "The Hero's Journey",
  );
});
