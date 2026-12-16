import assert from "node:assert/strict";
import test from "node:test";
import type { MangaChapter } from "../src/lib/manga/model.ts";
import { ALL_SOURCES, openingSource, titleSourceRows } from "../src/lib/manga/title-sources.ts";

const PROVIDERS = [
  { id: "quick", name: "Quick" },
  { id: "full", name: "Full" },
  { id: "empty", name: "Empty" },
  { id: "down", name: "Down" },
];

function chapters(source: string, upTo: number): MangaChapter[] {
  return Array.from({ length: upTo }, (_, i) => ({
    id: `${source}::${i + 1}`,
    chapter: String(i + 1),
    title: null,
    volume: null,
    pages: 0,
    language: "en",
  }));
}

const kinds = (rows: ReturnType<typeof titleSourceRows>) =>
  Object.fromEntries(rows.map((row) => [row.id, row.state.kind]));

test("each source shows what it has, and is being asked until it answers", () => {
  const some = chapters("quick", 5);
  const answers = new Map([["down", "failed" as const]]);
  assert.deepEqual(kinds(titleSourceRows(PROVIDERS, some, answers, true)), {
    quick: "found",
    full: "looking",
    empty: "looking",
    down: "failed",
  });
  assert.deepEqual(
    kinds(titleSourceRows(PROVIDERS, some, new Map(answers).set("empty", "missing"), false)),
    { quick: "found", full: "missing", empty: "missing", down: "failed" },
  );
});

test("a title opens on the source with the most, once the answers are in", () => {
  const rows = titleSourceRows(
    PROVIDERS,
    [...chapters("quick", 97), ...chapters("full", 232)],
    new Map(),
    false,
  );
  assert.equal(openingSource(rows, "en", { near: "quick", settled: false }), null);
  assert.equal(openingSource(rows, "en", { near: "quick", settled: true }), "full");
});

test("a source picked by hand wins, then the one being read", () => {
  const rows = titleSourceRows(
    PROVIDERS,
    [...chapters("quick", 97), ...chapters("full", 232)],
    new Map(),
    false,
  );
  const settled = true;
  assert.equal(openingSource(rows, "en", { picked: "quick", reading: "full", settled }), "quick");
  assert.equal(openingSource(rows, "en", { reading: "quick", settled }), "quick");
  assert.equal(openingSource(rows, "en", { picked: ALL_SOURCES, settled }), ALL_SOURCES);
  assert.equal(openingSource(rows, "en", { picked: "gone", settled }), "full");
});

test("the source picked by hand is waited for, but not when it has lost the title", () => {
  const waiting = titleSourceRows(PROVIDERS, chapters("quick", 5), new Map(), true);
  assert.equal(openingSource(waiting, "en", { picked: "full", settled: true }), null);
  const done = titleSourceRows(PROVIDERS, chapters("quick", 5), new Map(), false);
  assert.equal(openingSource(done, "en", { picked: "full", settled: true }), "quick");
});
