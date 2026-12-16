import "./_localstorage-stub.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createMangaDex,
  isMangaDexPage,
  mangaDexLanguages,
  onePerChapter,
  plainMarkdown,
  toMangaDexSummary,
} from "../src/lib/manga/sources/mangadex.ts";
import { setMangaReadingPrefs } from "../src/lib/manga/reading-prefs.ts";

type Answer = { status?: number; headers?: Record<string, string>; body?: unknown };

/** A MangaDex client with its own clock, answering from a list. */
function client(answer: (url: URL, n: number) => Answer, language = "en") {
  let now = 1_000_000;
  const asked: Array<{ url: URL; at: number; headers: Headers }> = [];
  const slept: number[] = [];
  const provider = createMangaDex({
    now: () => now,
    sleep: async (ms) => {
      slept.push(ms);
      now += ms;
    },
    language: () => language,
    fetch: async (raw, init) => {
      const url = new URL(raw);
      asked.push({ url, at: now, headers: new Headers(init?.headers) });
      const { status = 200, headers, body = {} } = answer(url, asked.length);
      return new Response(JSON.stringify(body), { status, headers });
    },
  });
  return { provider, asked, slept };
}

const chapter = (id: string, number: string | null, group: string, more: object = {}) => ({
  id,
  attributes: {
    chapter: number,
    title: null,
    volume: null,
    pages: 20,
    translatedLanguage: "en",
    readableAt: "2024-01-01T00:00:00+00:00",
    ...more,
  },
  relationships: [{ id: group, type: "scanlation_group", attributes: { name: `Group ${group}` } }],
});

test("a title keeps every Latin name, its author and its cover", () => {
  const summary = toMangaDexSummary(
    {
      id: "uuid",
      attributes: {
        title: { "ja-ro": "Sousou no Frieren" },
        altTitles: [{ en: "Frieren" }, { ru: "Фрирен" }, { ja: "葬送のフリーレン" }],
        description: { en: "**Bold** [link](https://x.y)\n---\nfooter" },
        status: "ongoing",
        year: 2020,
      },
      relationships: [
        { type: "author", attributes: { name: "Yamada Kanehito" } },
        { type: "cover_art", attributes: { fileName: "c.jpg" } },
      ],
    },
    "en",
  );
  assert.equal(summary?.title, "Frieren");
  assert.deepEqual(summary?.altTitles, ["Sousou no Frieren", "葬送のフリーレン"]);
  assert.equal(summary?.author, "Yamada Kanehito");
  assert.equal(summary?.cover, "https://uploads.mangadex.org/covers/uuid/c.jpg.512.jpg");
  assert.equal(summary?.description, "Bold link");
  assert.equal(toMangaDexSummary({ id: "x", attributes: { title: {} } }, "en"), null);
  assert.equal(plainMarkdown(undefined), undefined);
});

test("requests are spaced to stay under five a second and say who asks", async () => {
  const { provider, asked, slept } = client(() => ({ body: { data: [] } }));
  await Promise.all([provider.search("a", 0), provider.search("b", 0), provider.search("c", 0)]);
  // Asked at once, each still waits for its own slot.
  assert.deepEqual(slept, [220, 220]);
  assert.ok(asked.every((one) => one.headers.get("user-agent") === "Harbor"));
  const query = asked[0].url.searchParams;
  assert.deepEqual(query.getAll("contentRating[]"), ["safe", "suggestive"]);
  assert.equal(query.getAll("excludedTags[]").length, 3);
});

test("a 429 is waited out once, then reported", async () => {
  const once = client((_url, n) =>
    n === 1
      ? { status: 429, headers: { "x-ratelimit-retry-after": "1005" } }
      : { body: { data: [] } },
  );
  await once.provider.popular(0);
  assert.equal(once.asked.length, 2);
  assert.ok(once.asked[1].at >= 1_005_000);
  const always = client(() => ({ status: 429 }));
  await assert.rejects(always.provider.popular(0), /short break/);
  assert.equal(always.asked.length, 2);
});

test("chapters page through the feed, drop publisher links and keep one copy each", async () => {
  const { provider, asked } = client((url) => {
    const offset = Number(url.searchParams.get("offset"));
    return {
      body: {
        total: 501,
        data:
          offset === 0
            ? [
                chapter("a1", "1", "big"),
                chapter("a2", "2", "big"),
                chapter("b2", "2", "small"),
                chapter("ext", "3", "pub", { pages: 0, externalUrl: "https://publisher" }),
                chapter("gone", "4", "big", { isUnavailable: true }),
              ]
            : [chapter("a10", "10", "big")],
      },
    };
  });
  const chapters = await provider.chapters("uuid");
  assert.deepEqual(
    chapters.map((c) => c.id),
    ["a1", "a2", "a10"],
  );
  assert.equal(chapters[0].group, "Group big");
  assert.equal(asked.length, 2);
  await provider.chapters("uuid");
  assert.equal(asked.length, 2, "the feed is kept for a while");
  await provider.chapters("uuid", { refresh: true });
  assert.equal(asked.length, 4);
});

test("the same chapter in two languages is two chapters", () => {
  const row = (id: string, language: string) =>
    ({ id, chapter: "1", pages: 3, language, groupId: "g" }) as never;
  assert.equal(onePerChapter([row("a", "en"), row("b", "es"), row("c", "en")]).length, 2);
});

test("pages come from the server MangaDex names", async () => {
  const { provider, asked } = client(() => ({
    body: {
      baseUrl: "https://node.hash.mangadex.network/token",
      chapter: { hash: "h", data: ["1.png", "2.png"], dataSaver: ["1.jpg"] },
    },
  }));
  const pages = await provider.pageUrls("chapter-id");
  assert.equal(asked[0].url.pathname, "/at-home/server/chapter-id");
  assert.deepEqual(pages, [
    "https://node.hash.mangadex.network/token/data/h/1.png",
    "https://node.hash.mangadex.network/token/data/h/2.png",
  ]);
  assert.ok(isMangaDexPage(pages[0]));
  assert.ok(!isMangaDexPage("https://uploads.mangadex.org/data/h/1.png"));
});

test("data saver asks for the smaller pages, and takes the full ones where there are none", async () => {
  const answer = (dataSaver: unknown) => ({
    body: {
      baseUrl: "https://node.hash.mangadex.network/token",
      chapter: { hash: "h", data: ["1.png"], dataSaver },
    },
  });
  setMangaReadingPrefs({ dataSaver: true });
  let body = answer(["1.jpg"]);
  const { provider } = client(() => body);
  assert.deepEqual(await provider.pageUrls("a"), [
    "https://node.hash.mangadex.network/token/data-saver/h/1.jpg",
  ]);
  body = answer([]);
  const full = ["https://node.hash.mangadex.network/token/data/h/1.png"];
  assert.deepEqual(await provider.pageUrls("a"), full);
  body = answer(["1.jpg"]);
  setMangaReadingPrefs({ dataSaver: false });
  assert.deepEqual(await provider.pageUrls("a"), full);
});

test("languages follow the reader, with English behind", () => {
  assert.deepEqual(mangaDexLanguages("en"), ["en"]);
  assert.deepEqual(mangaDexLanguages("pt"), ["pt", "pt-br", "en"]);
  assert.deepEqual(mangaDexLanguages("pt-br"), ["pt-br", "en"]);
});

test("MangaDex is a source only once it was added", async () => {
  (globalThis as { document?: unknown }).document ??= { addEventListener() {} };
  const sources = await import("../src/lib/manga/sources.ts");
  assert.equal(sources.hasAnyMangaSource(), false);
  sources.addMangaDexSource();
  assert.equal(sources.hasAnyMangaSource(), true);
  assert.deepEqual(
    sources.listMangaSources().map((s: { id: string }) => s.id),
    ["mangadex"],
  );
  assert.equal(sources.activeMangaProvider().id, "mangadex");
  void sources.removeMangaSource("mangadex");
  assert.equal(sources.hasAnyMangaSource(), false);
});
