import assert from "node:assert/strict";
import test from "node:test";
import type { DownloadItem } from "../src/lib/download/downloads-store.ts";
import type { MangaDownloadGroup } from "../src/lib/manga-downloads.ts";
import { savedChapters, savedManga, savedPlace, savedVideos } from "../src/lib/saved-titles.ts";

const video = (id: string, over: Partial<DownloadItem>) =>
  ({
    id,
    metaId: id,
    title: id,
    subtitle: null,
    poster: null,
    status: "done",
    startedAt: 1,
    season: null,
    episode: null,
    ...over,
  }) as DownloadItem;

test("saved episodes gather under their show, in order, newest title first", () => {
  const titles = savedVideos([
    video("e2", { metaId: "show", season: 1, episode: 2, startedAt: 5, subtitle: "S1 E2" }),
    video("film", { startedAt: 9 }),
    video("e1", { metaId: "show", season: 1, episode: 1, startedAt: 6, poster: "art" }),
    video("e2-old", { metaId: "show", season: 1, episode: 2, startedAt: 2 }),
    video("half", { status: "downloading", startedAt: 20 }),
    video("book", { kind: "ebook", startedAt: 20 }),
  ]);
  assert.deepEqual(
    titles.map((title) => [title.id, title.parts.map((part) => part.id)]),
    [
      ["film", ["film"]],
      ["show", ["e1", "e2"]],
    ],
  );
  assert.equal(titles[1].poster, "art");
});

const chapter = (n: number, status?: string) => ({
  chapterId: `c${n}`,
  label: `Chapter ${n}`,
  chapterRaw: String(n),
  pages: 20,
  files: [],
  num: n,
  rec: status ? { status, done: 1, total: 20, files: [] } : undefined,
});
const group = (key: string, chapters: unknown[]) =>
  ({ key, title: key, chapters }) as unknown as MangaDownloadGroup;

test("only chapters that finished downloading are offered", () => {
  const titles = savedManga([
    group("one", [chapter(1), chapter(2, "done"), chapter(3, "downloading")]),
    group("none", [chapter(1, "error")]),
  ]);
  assert.deepEqual(
    titles.map((title) => [title.id, title.parts.length]),
    [["one", 2]],
  );
});

test("reading goes on at the saved chapter that comes next", () => {
  const saved = savedChapters(group("one", [chapter(4), chapter(5), chapter(8)]));
  const at = (chapterId: string, chapterNumber: string, completed = false) =>
    savedPlace(saved, { chapterId, chapterNumber, completed });
  assert.equal(savedPlace(saved, undefined), 0);
  assert.equal(at("c5", "5"), 1);
  assert.equal(at("c5", "5", true), 2);
  assert.equal(at("elsewhere", "6"), 2);
  assert.equal(at("c8", "8", true), 2);
});
