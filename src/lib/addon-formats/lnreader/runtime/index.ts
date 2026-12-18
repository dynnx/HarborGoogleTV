// Packed by scripts/build-reader-runtimes.mjs into src/assets/addon-formats/lnreader-runtime.js.
import { Paging } from "../../shared/paging";
import { unanswered } from "../../shared/refusal";
import type { AddonField } from "../../shared/text";
import { plainText, readChapter } from "./chapter";
import { makeRequire } from "./modules";
import * as web from "./web";

type Row = Record<string, unknown>;
type Options = {
  id: string;
  name: string;
  site: string;
  code: string;
  settings: Record<string, unknown>;
};
type Plugin = Row & {
  popularNovels(page: number, options: Row): Promise<unknown>;
  searchNovels(term: string, page: number): Promise<unknown>;
  parseNovel(path: string): Promise<unknown>;
  parsePage?(path: string, page: string): Promise<unknown>;
  parseChapter(path: string): Promise<unknown>;
  resolveUrl?(path: string, isNovel?: boolean): unknown;
};

const NEEDED = ["popularNovels", "searchNovels", "parseNovel", "parseChapter"] as const;
const MAX_PAGES = 300;
const PAGES_AT_ONCE = 4;
const MAX_CHAPTERS = 30_000;
const KEEP_NOVEL_MS = 60_000;

const row = (v: unknown): Row => (v && typeof v === "object" ? (v as Row) : {});
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.map(row) : []);
const words = (v: unknown): string =>
  typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

function whenOf(value: unknown): string | undefined {
  const text = words(value);
  if (!text) return undefined;
  const at = /^\d{4}-\d{2}-\d{2}T/.test(text) ? Date.parse(text) : Number.NaN;
  return Number.isNaN(at) ? text.slice(0, 60) : new Date(at).toISOString();
}

function defaultsOf(filters: unknown): Row {
  return Object.fromEntries(
    Object.entries(row(filters)).map(([key, filter]) => [
      key,
      { type: row(filter).type, value: row(filter).value },
    ]),
  );
}

/** What the plugin says to send with a picture. Only the headers: Harbor always uses GET. */
function pictureHeaders(init: unknown): Record<string, string> | undefined {
  const found = [...new web.Headers(row(init).headers as Record<string, string>).entries()].filter(
    ([name, value]) =>
      /^[\w-]{1,60}$/.test(name) &&
      !/^(host|connection|content-.*|accept-encoding|x-harbor.*)$/.test(name) &&
      value.length <= 2_000 &&
      !/[^\t\x20-\x7e]/.test(value),
  );
  return found.length ? Object.fromEntries(found.slice(0, 20)) : undefined;
}

/** The settings a plugin declares, as rows Harbor can show. */
function fieldsOf(settings: unknown): AddonField[] {
  return Object.entries(row(settings))
    .slice(0, 60)
    .flatMap(([key, raw]): AddonField[] => {
      const s = row(raw);
      const label = words(s.label) || key;
      const options = rows(s.options)
        .map((o) => ({ label: words(o.label) || words(o.value), value: words(o.value) }))
        .slice(0, 300);
      if (s.type === "Switch")
        return [
          { key, label, type: "toggle", defaultValue: s.value === true || s.value === "true" },
        ];
      if (s.type === "Select" && options.length)
        return [{ key, label, type: "select", defaultValue: words(s.value), options }];
      if (s.type === "CheckboxGroup") {
        const on = Array.isArray(s.value) ? s.value.map(words) : [];
        return options.map((o) => ({
          key: `${key}::${o.value}`,
          label: `${label}: ${o.label}`,
          type: "toggle",
          defaultValue: on.includes(o.value),
        }));
      }
      return [
        {
          key,
          label,
          type: "text",
          defaultValue: words(s.value),
          ...(/pass(word)?|token|secret/i.test(key) && { isPassword: true }),
        },
      ];
    });
}

/** Choices kept one by one ("genres::fantasy") go back to the list the plugin reads. */
function storedOf(settings: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(settings)) {
    const cut = key.indexOf("::");
    if (cut < 0) {
      out[key] = value;
      continue;
    }
    const list = (out[key.slice(0, cut)] ??= []) as string[];
    if (value === true || value === "true") list.push(key.slice(cut + 2));
  }
  return out;
}

function run(
  code: string,
  net: web.Web,
  settings: Record<string, unknown>,
  harbor: web.Harbor,
): Plugin {
  const module = { exports: {} as Row };
  const note = (...args: unknown[]) => harbor.log?.(...args.map((a) => reason(a).slice(0, 300)));
  const scope: Row = {
    fetch: net.fetch,
    Headers: web.Headers,
    FormData: web.FormData,
    Response: web.Response,
    AbortController: web.AbortController,
    Blob: web.Blob,
    FileReader: web.FileReader,
    Buffer: web.Buffer,
    console: { log: note, info: note, warn: note, error: note, debug: note },
    process: { env: {} },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    setTimeout,
    clearTimeout,
    atob,
    btoa,
  };
  for (const name of ["globalThis", "window", "self", "global"]) scope[name] = scope;
  const given: Row = {
    ...scope,
    module,
    exports: module.exports,
    require: makeRequire(net, settings),
    document: undefined,
  };
  const start = new Function(...Object.keys(given), code) as (...args: unknown[]) => void;
  start.call(scope, ...Object.values(given));
  const plugin = row(module.exports.default ?? module.exports) as Plugin;
  const missing = NEEDED.filter((name) => typeof plugin[name] !== "function");
  if (missing.length) throw new Error("This link does not hold an LNReader plugin");
  return plugin;
}

export function start(harbor: web.Harbor, options: Options): Row {
  const net = new web.Web(harbor);
  const plugin = run(options.code, net, storedOf(options.settings), harbor);
  const site = words(plugin.site) || options.site;
  const paging = new Paging();
  const endings = new Map<string, { page: number; mark: string }>();
  const novels = new Map<string, { at: number; novel: Promise<Row> }>();
  const filters = defaultsOf(plugin.filters);

  const address = (path: string, isNovel = false): string => {
    try {
      const made = words(plugin.resolveUrl?.(path, isNovel));
      if (/^https?:\/\//i.test(made)) return made;
    } catch {
      // Falls through to the plain rule every plugin follows.
    }
    if (/^https?:\/\//i.test(path)) return path;
    return `${site.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
  };
  const cover = (value: unknown): string | undefined => {
    const raw = words(value);
    if (!raw || /^data:/i.test(raw)) return undefined;
    try {
      return new URL(raw, site).href;
    } catch {
      return undefined;
    }
  };

  /** Runs one request. When the site answered nothing at all, that is what the person is told. */
  const ask = async <T>(work: () => Promise<T>, isEmpty: (got: T) => boolean): Promise<T> => {
    net.begin();
    let got: T;
    try {
      got = await work();
    } catch (e) {
      const kind = (e as Row | null)?.name;
      if (net.failure && kind !== "PluginError") throw unanswered(net.failure);
      throw new Error(
        kind === "SyntaxError"
          ? "The website sent something the source could not read"
          : reason(e).slice(0, 400),
      );
    }
    if (net.refusal && isEmpty(got)) throw unanswered(net.refusal);
    return got;
  };

  const list = (key: string, offset: number, load: (page: number) => Promise<unknown>) => {
    return ask(
      () =>
        paging.read(key, Number(offset) || 0, async (page) => {
          const seen = new Set<string>();
          const entries = rows(await load(page)).filter((n) => {
            const path = words(n.path);
            return path && words(n.name) && !seen.has(path) && seen.add(path);
          });
          // A source without pages answers every page with the same titles.
          const last = endings.get(key);
          const mark = entries.map((n) => n.path).join("\n");
          if (endings.size > 200) endings.clear();
          endings.set(key, { page, mark });
          if (last && last.page === page - 1 && last.mark === mark)
            return { entries: [], more: false };
          return { entries, more: entries.length > 0 };
        }),
      (found) => !found.length,
    ).then((found) =>
      found.map((n) => ({ id: words(n.path), title: words(n.name), cover: cover(n.cover) })),
    );
  };

  const novelOf = (path: string): Promise<Row> => {
    const held = novels.get(path);
    if (held && Date.now() - held.at < KEEP_NOVEL_MS) return held.novel;
    if (novels.size > 20) novels.clear();
    const novel = ask(
      async () => row(await plugin.parseNovel(path)),
      (n) => !words(n.name) && !rows(n.chapters).length,
    );
    novels.set(path, { at: Date.now(), novel });
    novel.catch(() => novels.delete(path));
    return novel;
  };

  const chaptersOf = async (path: string): Promise<Row[]> => {
    const novel = await novelOf(path);
    const first = rows(novel.chapters);
    const pages = Math.min(Math.floor(Number(novel.totalPages)) || 0, MAX_PAGES);
    if (!plugin.parsePage || pages < 1 || (pages === 1 && first.length)) return first;
    const found: Row[][] = first.length ? [first] : [];
    let next = found.length + 1;
    const lane = async () => {
      for (let page = next++; page <= pages; page = next++)
        found[page - 1] = rows(row(await plugin.parsePage!(path, String(page))).chapters);
    };
    await ask(
      () => Promise.all(Array.from({ length: PAGES_AT_ONCE }, lane)),
      () => !found.some((page) => page?.length),
    );
    return found.flat();
  };

  const provider = {
    id: options.id,
    name: options.name,
    popular: (offset = 0) =>
      list("popular", offset, (page) =>
        plugin.popularNovels(page, { showLatestNovels: false, filters }),
      ),
    search: (query = "", offset = 0) =>
      words(query)
        ? list(`search|${query}`, offset, (page) => plugin.searchNovels(words(query), page))
        : provider.popular(offset),
    async detail(path: string) {
      const n = await novelOf(path);
      return {
        id: path,
        title: words(n.name),
        cover: cover(n.cover),
        author: words(n.author) || words(n.artist) || undefined,
        description: plainText(n.summary),
        genres: words(n.genres)
          .split(",")
          .map((g) => g.trim())
          .filter(Boolean)
          .slice(0, 60),
        status: words(n.status) === "Unknown" ? undefined : words(n.status) || undefined,
        siteUrl: address(path, true),
      };
    },
    async chapters(path: string) {
      const seen = new Set<string>();
      return (await chaptersOf(path)).slice(0, MAX_CHAPTERS).flatMap((c, i) => {
        const id = words(c.path);
        if (!id || seen.has(id)) return [];
        seen.add(id);
        const part = words(c.page);
        return [
          {
            id,
            title: words(c.name) || undefined,
            chapter: words(c.chapterNumber) || undefined,
            position: i,
            // "page" names the part of the book a chapter is in. A bare number is only a list page.
            volumeTitle: part && !/^\d+$/.test(part) ? part : undefined,
            volume: part && !/^\d+$/.test(part) ? part : undefined,
            publishAt: whenOf(c.releaseTime),
          },
        ];
      });
    },
    async content(path: string) {
      const got = await ask(
        async () => readChapter(words(await plugin.parseChapter(path)), address(path)),
        (c) => !c.text && !c.images.length,
      );
      if (!got.text && !got.images.length)
        throw new Error("The source found no text in this chapter");
      const imageHeaders = got.images.length ? pictureHeaders(plugin.imageRequestInit) : undefined;
      return { ...got, ...(imageHeaders && { imageHeaders }) };
    },
    settings: () => fieldsOf(plugin.pluginSettings),
  };
  harbor.register(provider);
  return provider;
}
