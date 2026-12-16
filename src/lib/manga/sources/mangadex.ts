import { safeFetch } from "@/lib/safe-fetch";
import { registerServerPageHeaders } from "../plugins/adapter";
import { getMangaReadingPrefs, mangaReadingLanguage } from "../reading-prefs";
import type { MangaChapter, MangaProvider, MangaSummary, MangaTag } from "../types";

/**
 * MangaDex's public API (api.mangadex.org/docs), read without an account. Its rules:
 * say who is asking, stay under five requests a second, credit MangaDex and the
 * groups, and fetch pages from the server it names for the chapter.
 */
export const MANGADEX_ID = "mangadex";
export const MANGADEX_NAME = "MangaDex";
export const MANGADEX_SITE = "https://mangadex.org";
export const MANGADEX_ICON = "https://mangadex.org/favicon.ico";

const API = "https://api.mangadex.org";
const REPORT = "https://api.mangadex.network/report";
const PAGE_SIZE = 48;
const FEED_SIZE = 500;
const GAP_MS = 220;
const FEED_CACHE_MS = 15 * 60_000;
// Drawn minors in sexual contexts, and sexual violence, are never listed.
const EXCLUDED = [
  "2d1f5d56-a1e5-4d0d-a961-2193588b08ec",
  "ddefd648-5140-4e5f-ba18-4eca4071d19b",
  "97893a4c-12af-4dac-b6be-0dffb353568e",
];
const RATINGS = ["safe", "suggestive"];
/** MangaDex files some languages under two codes. */
const LANGUAGE_CODES: Record<string, string[]> = {
  es: ["es", "es-la"],
  pt: ["pt", "pt-br"],
  zh: ["zh", "zh-hk"],
};

const SECTIONS: Array<{ id: string; name: string; query: Array<[string, string]> }> = [
  { id: "md:latest", name: "Latest updates", query: [["order[latestUploadedChapter]", "desc"]] },
  { id: "md:rated", name: "Top rated", query: [["order[rating]", "desc"]] },
  { id: "md:new", name: "New titles", query: [["order[createdAt]", "desc"]] },
  {
    id: "md:done",
    name: "Completed",
    query: [
      ["status[]", "completed"],
      ["order[followedCount]", "desc"],
    ],
  },
];

type Query = Array<[string, string]>;
type Json = Record<string, any>;

type Deps = {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  language: () => string;
  dataSaver: () => boolean;
};

/** The codes to ask for: the reading language, with English behind it. */
export function mangaDexLanguages(language: string): string[] {
  const code = language.toLowerCase();
  return [...new Set([...(LANGUAGE_CODES[code] ?? [code]), "en"])];
}

/** Descriptions are Markdown with a links footer after a rule. */
export function plainMarkdown(text: string | undefined): string | undefined {
  const plain = (text ?? "")
    .split("\n---")[0]
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*|__/g, "")
    .trim();
  return plain || undefined;
}

function listOf(value: unknown): Json[] {
  return Array.isArray(value) ? value.filter((one) => one && typeof one === "object") : [];
}

export function toMangaDexSummary(raw: Json, language: string): MangaSummary | null {
  const a = raw?.attributes as Json | undefined;
  if (typeof raw?.id !== "string" || !a) return null;
  const names = (a.title ?? {}) as Record<string, string>;
  const alts = listOf(a.altTitles).flatMap((one) => Object.entries(one) as Array<[string, string]>);
  const title =
    names.en ??
    alts.find(([code]) => code === "en")?.[1] ??
    names["ja-ro"] ??
    Object.values(names)[0] ??
    alts[0]?.[1];
  if (!title) return null;
  const others = [
    ...new Set([
      ...Object.values(names),
      ...alts
        .filter(([code]) => ["en", "ja-ro", "ko-ro", "zh-ro", "ja"].includes(code))
        .map(([, name]) => name),
    ]),
  ].filter((name) => name && name !== title);
  const related = (type: string, key: string): string | undefined =>
    listOf(raw.relationships).find((r) => r.type === type)?.attributes?.[key];
  const cover = related("cover_art", "fileName");
  const about = (a.description ?? {}) as Record<string, string>;
  return {
    id: raw.id,
    title,
    altTitle: others[0],
    altTitles: others.slice(0, 12),
    cover: cover ? `https://uploads.mangadex.org/covers/${raw.id}/${cover}.512.jpg` : undefined,
    year: typeof a.year === "number" ? a.year : undefined,
    status: typeof a.status === "string" ? a.status : undefined,
    description: plainMarkdown(about[language] ?? about.en),
    contentRating: typeof a.contentRating === "string" ? a.contentRating : undefined,
    lastChapter: a.lastChapter || undefined,
    author: related("author", "name"),
  };
}

type Row = MangaChapter & { groupId: string };

function toRow(raw: Json): Row | null {
  const a = raw?.attributes as Json | undefined;
  if (typeof raw?.id !== "string" || !a || a.isUnavailable === true) return null;
  const pages = typeof a.pages === "number" ? a.pages : 0;
  // Publisher chapters are read on the publisher's site: no pages, or one saying so.
  if (pages < 1 || (pages === 1 && a.externalUrl)) return null;
  const group = listOf(raw.relationships).find((r) => r.type === "scanlation_group");
  return {
    id: raw.id,
    chapter: a.chapter || null,
    title: a.title || undefined,
    volume: a.volume || null,
    pages,
    language: String(a.translatedLanguage ?? "en").toLowerCase(),
    group: group?.attributes?.name,
    groupId: String(group?.id ?? ""),
    publishAt: a.readableAt ?? a.publishAt,
  };
}

/**
 * Several groups often translate the same chapter. One copy per language is kept so
 * "next chapter" moves on: the group that did most of the series, then the newest.
 */
export function onePerChapter(rows: Row[]): MangaChapter[] {
  const share = new Map<string, number>();
  for (const r of rows) share.set(r.groupId, (share.get(r.groupId) ?? 0) + 1);
  const better = (a: Row, b: Row): boolean => {
    const by = (share.get(a.groupId) ?? 0) - (share.get(b.groupId) ?? 0);
    return by !== 0 ? by > 0 : (a.publishAt ?? "") > (b.publishAt ?? "");
  };
  const best = new Map<string, Row>();
  for (const r of rows) {
    const key = r.chapter === null ? `one:${r.id}` : `${r.language}|${r.chapter}`;
    const held = best.get(key);
    if (!held || better(r, held)) best.set(key, r);
  }
  const number = (r: Row) => {
    const n = r.chapter === null ? NaN : Number(r.chapter);
    return Number.isFinite(n) ? n : -1;
  };
  return [...best.values()]
    .map((row, at) => ({ row, at }))
    .sort((a, b) => number(a.row) - number(b.row) || a.at - b.at)
    .map(({ row: { groupId: _groupId, ...chapter } }) => chapter);
}

const defaults: Deps = {
  fetch: (url, init) => safeFetch(url, init),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  language: mangaReadingLanguage,
  dataSaver: () => getMangaReadingPrefs().dataSaver,
};

export function createMangaDex(overrides: Partial<Deps> = {}): MangaProvider {
  const deps = { ...defaults, ...overrides };
  let nextSlot = 0;
  let genres: MangaTag[] | null = null;
  const feeds = new Map<string, { at: number; chapters: MangaChapter[] }>();

  async function get(path: string, query: Query = []): Promise<Json> {
    const search = new URLSearchParams(query).toString();
    const url = `${API}${path}${search ? `?${search}` : ""}`;
    for (let attempt = 0; ; attempt += 1) {
      const slot = Math.max(nextSlot, deps.now());
      nextSlot = slot + GAP_MS;
      if (slot > deps.now()) await deps.sleep(slot - deps.now());
      let res: Response;
      try {
        res = await deps.fetch(url, {
          headers: { "User-Agent": "Harbor", Accept: "application/json" },
          signal: AbortSignal.timeout(20_000),
        });
      } catch {
        throw new Error("Couldn't reach MangaDex. Check your connection.");
      }
      if (res.ok) return (await res.json()) as Json;
      if (res.status === 429 && attempt === 0) {
        const until = Number(res.headers.get("x-ratelimit-retry-after")) * 1000;
        const wait = Math.min(Math.max((until || deps.now() + 2000) - deps.now(), 1000), 10_000);
        nextSlot = Math.max(nextSlot, deps.now() + wait);
        continue;
      }
      // Its servers drop the odd request; the same one usually works a moment later.
      if ([502, 503, 504].includes(res.status) && attempt < 2) {
        await deps.sleep(attempt === 0 ? 700 : 1800);
        continue;
      }
      if (res.status === 404) throw new Error("MangaDex no longer has this title.");
      if (res.status === 429)
        throw new Error("MangaDex is asking for a short break. Try again in a minute.");
      throw new Error(`MangaDex answered with an error (${res.status}).`);
    }
  }

  async function list(extra: Query, offset: number): Promise<MangaSummary[]> {
    if (offset + PAGE_SIZE > 10_000) return [];
    const language = deps.language();
    const json = await get("/manga", [
      ["limit", String(PAGE_SIZE)],
      ["offset", String(offset)],
      ["includes[]", "cover_art"],
      ["includes[]", "author"],
      ...RATINGS.map((rating): [string, string] => ["contentRating[]", rating]),
      ...EXCLUDED.map((tag): [string, string] => ["excludedTags[]", tag]),
      ...mangaDexLanguages(language).map((code): [string, string] => [
        "availableTranslatedLanguage[]",
        code,
      ]),
      ["hasAvailableChapters", "true"],
      ...extra,
    ]);
    return listOf(json.data).flatMap((one) => toMangaDexSummary(one, language) ?? []);
  }

  function tagQuery(tagId?: string): Query {
    const section = SECTIONS.find((one) => one.id === tagId);
    if (section) return section.query;
    const popular: Query = [["order[followedCount]", "desc"]];
    return tagId?.startsWith("md:tag:")
      ? [...popular, ["includedTags[]", tagId.slice(7)]]
      : popular;
  }

  return {
    id: MANGADEX_ID,
    name: MANGADEX_NAME,
    requestTimeoutMs: 30_000,
    popular: (offset, tagId) => list(tagQuery(tagId), offset),
    search: (query, offset, tagId) => {
      const title = query.trim();
      if (!title) return list(tagQuery(tagId), offset);
      return list(
        [
          ["title", title],
          ["order[relevance]", "desc"],
          ...(tagId?.startsWith("md:tag:") ? ([["includedTags[]", tagId.slice(7)]] as Query) : []),
        ],
        offset,
      );
    },
    detail: async (id) => {
      const json = await get(`/manga/${encodeURIComponent(id)}`, [
        ["includes[]", "cover_art"],
        ["includes[]", "author"],
      ]);
      return toMangaDexSummary(json.data ?? {}, deps.language());
    },
    chapters: async (id, opts) => {
      const languages = mangaDexLanguages(deps.language());
      const key = `${id}|${languages.join(",")}`;
      const hit = feeds.get(key);
      if (!opts?.refresh && hit && deps.now() - hit.at < FEED_CACHE_MS) return hit.chapters;
      const rows: Row[] = [];
      for (let offset = 0; offset < 5000; offset += FEED_SIZE) {
        const json = await get(`/manga/${encodeURIComponent(id)}/feed`, [
          ["limit", String(FEED_SIZE)],
          ["offset", String(offset)],
          ["includes[]", "scanlation_group"],
          ["order[chapter]", "asc"],
          ...languages.map((code): [string, string] => ["translatedLanguage[]", code]),
          ...RATINGS.map((rating): [string, string] => ["contentRating[]", rating]),
        ]);
        const data = listOf(json.data);
        rows.push(...data.flatMap((one) => toRow(one) ?? []));
        if (data.length === 0 || offset + FEED_SIZE >= Number(json.total ?? 0)) break;
      }
      const chapters = onePerChapter(rows);
      if (feeds.size > 60) feeds.clear();
      feeds.set(key, { at: deps.now(), chapters });
      return chapters;
    },
    // Handed out per reading session: the addresses stop working after about 15 minutes.
    pageUrls: async (chapterId) => {
      const json = await get(`/at-home/server/${encodeURIComponent(chapterId)}`);
      const small = json.chapter?.dataSaver;
      const saver = deps.dataSaver() && Array.isArray(small) && small.length > 0;
      const files = saver ? small : json.chapter?.data;
      if (typeof json.baseUrl !== "string" || !json.chapter?.hash || !Array.isArray(files))
        throw new Error("MangaDex didn't send this chapter's pages.");
      const folder = saver ? "data-saver" : "data";
      const pages = files.map((file) => `${json.baseUrl}/${folder}/${json.chapter.hash}/${file}`);
      // MangaDex's own servers turn a WebView away, so there the app asks under its own name.
      if (!isMangaDexPage(json.baseUrl))
        for (const page of pages) registerServerPageHeaders(page, { "User-Agent": "Harbor" });
      return pages;
    },
    tags: async () => {
      if (!genres) {
        const json = await get("/manga/tag");
        genres = listOf(json.data)
          .flatMap((raw): MangaTag[] => {
            const a = raw.attributes as Json | undefined;
            const name = a?.name?.en;
            return a?.group === "genre" && typeof name === "string"
              ? [{ id: `md:tag:${raw.id}`, name, group: "Genres" }]
              : [];
          })
          .sort((a, b) => a.name.localeCompare(b.name));
      }
      return [...SECTIONS.map(({ id, name }) => ({ id, name, group: "Sections" })), ...genres];
    },
  };
}

// One provider for the whole app, so every caller waits in the same queue.
let shared: MangaProvider | null = null;
export function mangaDexProvider(): MangaProvider {
  shared ??= createMangaDex();
  return shared;
}

/** A page on one of the volunteer servers, which rely on readers' reports to stay healthy. */
export function isMangaDexPage(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith(".mangadex.network");
  } catch {
    return false;
  }
}

/** Tells MangaDex whether a page arrived. Only the page's own address and its size go out. */
export function reportMangaDexPage(url: string, success: boolean, bytes?: number): void {
  if (!isMangaDexPage(url)) return;
  const timing = globalThis.performance?.getEntriesByName?.(url).at(-1) as
    | PerformanceResourceTiming
    | undefined;
  void safeFetch(REPORT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "Harbor" },
    body: JSON.stringify({
      url,
      success,
      bytes: bytes ?? timing?.encodedBodySize ?? 0,
      duration: Math.round(timing?.duration ?? 0),
      cached: false,
    }),
  }).catch(() => {});
}
