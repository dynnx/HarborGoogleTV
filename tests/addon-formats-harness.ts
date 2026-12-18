import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { SANDBOX_SOURCE } from "../src/lib/manga/plugins/sandbox.ts";

export const asset = (name: string) =>
  readFileSync(new URL(`../src/assets/manga-extensions/${name}.js`, import.meta.url), "utf8");

export type Reply = { status?: number; body: string | Buffer; headers?: Record<string, string>; url?: string };
export type Web = (url: string, opts: any) => Reply | Promise<Reply>;
type Message = { type: string; id?: string; [key: string]: any };

function answer(got: Reply, url: string, kind: string) {
  const bytes = Buffer.isBuffer(got.body) ? got.body : Buffer.from(got.body);
  const status = got.status ?? 200;
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: got.headers ?? {},
    body:
      kind === "base64"
        ? bytes.toString("base64")
        : kind === "json"
          ? JSON.parse(bytes.toString("utf8"))
          : bytes.toString("utf8"),
    url: got.url ?? url,
  };
}

/** Harbor's real sandbox in an empty context, with `web` standing in for the network. */
export function inSandbox(source: string, web: Web) {
  const waiting = new Map<string, (m: Message) => void>();
  const asked: Array<{ url: string; opts: any }> = [];
  const logs: string[] = [];
  let ready!: (m: Message) => void;
  const started = new Promise<Message>((resolve) => (ready = resolve));
  const self: any = {
    postMessage(raw: Message) {
      const m = structuredClone(raw);
      if (m.type === "ready" || m.type === "initError") ready(m);
      else if (m.type === "log") logs.push(JSON.stringify(m));
      else if (m.type === "result" || m.type === "error") waiting.get(m.id!)?.(m);
      else if (m.type === "http") {
        const { url, opts } = m.payload;
        asked.push({ url, opts });
        const reply = (data: object) =>
          self.onmessage({ data: { type: "bridgeResult", id: m.id, ...data } });
        Promise.resolve()
          .then(() => web(url, opts))
          .then(
            (got) => reply({ ok: true, value: answer(got, url, opts?.responseType ?? "text") }),
            (e) => reply({ ok: false, error: String(e?.message ?? e) }),
          );
      }
    },
    close() {},
    setTimeout,
    atob,
    btoa,
    TextDecoder,
    TextEncoder,
    URL,
    URLSearchParams,
    crypto: webcrypto,
  };
  self.self = self;
  vm.runInContext(SANDBOX_SOURCE, vm.createContext(self));
  self.onmessage({ data: { type: "init", source, config: {} } });
  let seq = 0;
  return {
    started,
    asked,
    logs,
    async call(method: string, ...args: unknown[]): Promise<any> {
      const up = await started;
      if (up.type === "initError") throw new Error(up.error);
      return new Promise((resolve, reject) => {
        const id = `c${++seq}`;
        waiting.set(id, (m) => (m.type === "result" ? resolve(m.value) : reject(new Error(m.error))));
        self.onmessage({ data: { type: "call", id, method, args } });
      });
    },
  };
}

/** Only the JavaScript language, as JavaScriptCore gives it, plus whatever `globals` adds. */
export function bareContext(globals: Record<string, unknown> = {}) {
  return vm.createContext(Object.assign(Object.create(null), globals));
}

/** The bundle's compose output run the way the Swift apps run it: one context, one `harbor`. */
export function inBareContext(script: string, web: Web, options: { sleep?: boolean; globals?: Record<string, unknown> } = { sleep: true }) {
  const asked: Array<{ url: string; opts: any }> = [];
  const logs: string[] = [];
  let plugin: any = null;
  const harbor: any = {
    http: async (url: string, opts: any = {}) => {
      asked.push({ url, opts });
      return answer(await web(url, opts), url, opts.responseType ?? "text");
    },
    parseHtml: async () => {
      throw new Error("not supplied in this test");
    },
    register: (p: unknown) => (plugin = p),
    log: (...args: unknown[]) => logs.push(args.join(" ")),
  };
  if (options.sleep) harbor.sleep = (ms: number) => new Promise<void>((yes) => setTimeout(yes, ms));
  const context = bareContext(options.globals);
  (vm.runInContext(`(function (harbor) {\n${script}\n})`, context) as (h: unknown) => void)(harbor);
  return {
    plugin: () => plugin,
    asked,
    logs,
    call: async (method: string, ...args: unknown[]) =>
      structuredClone(await plugin[method](...args.map((a) => structuredClone(a)))),
  };
}

/** Frieren, a first season whose AniList entry and season agree. */
export const FRIEREN = {
  type: "series",
  id: "kitsu:46474:5",
  ids: ["kitsu:46474:5"],
  imdbId: "tt22248376",
  tmdb: { id: 209867, kind: "tv" },
  title: "Frieren: Beyond Journey's End",
  year: 2023,
  season: 1,
  episode: 5,
  absoluteEpisode: null,
  settings: {},
  budgetMs: 20000,
  anime: {
    anilistId: 154587,
    malId: 52991,
    kitsuId: 46474,
    anidbId: 17617,
    titles: {
      english: "Frieren: Beyond Journey’s End",
      romaji: "Sousou no Frieren",
      native: "葬送のフリーレン",
    },
    synonyms: ["Frieren at the Funeral"],
    format: "TV",
    status: "FINISHED",
    episodeCount: 28,
    absoluteOffset: 0,
    startDate: { year: 2023, month: 9, day: 29 },
    isAdult: false,
    episode: 5,
    anidbEpisodeId: 271708,
  },
};

/** Jujutsu Kaisen season 2, episode 3: running number 27. */
export const JJK2 = {
  ...FRIEREN,
  id: "kitsu:45857:3",
  ids: ["kitsu:45857:3"],
  imdbId: "tt12343534",
  tmdb: { id: 95479, kind: "tv" },
  title: "JUJUTSU KAISEN",
  year: 2020,
  season: 2,
  episode: 3,
  absoluteEpisode: 27,
  anime: {
    ...FRIEREN.anime,
    anilistId: 145064,
    malId: 51009,
    kitsuId: 45857,
    anidbId: 17516,
    titles: { english: "JUJUTSU KAISEN Season 2", romaji: "Jujutsu Kaisen 2nd Season", native: "呪術廻戦 第2期" },
    synonyms: ["JJK 2"],
    episodeCount: 23,
    absoluteOffset: 24,
    startDate: { year: 2023, month: 7, day: 6 },
    episode: 3,
    anidbEpisodeId: 0,
  },
};

export const MATRIX = {
  type: "movie",
  id: "tt0133093",
  ids: ["tt0133093", "tmdb:603"],
  imdbId: "tt0133093",
  tmdb: { id: 603, kind: "movie" },
  title: "The Matrix",
  year: 1999,
  season: null,
  episode: null,
  absoluteEpisode: null,
  settings: {},
  budgetMs: 20000,
};
