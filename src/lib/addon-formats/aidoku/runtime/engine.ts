import { asText, fromBase64, toBase64 } from "./bytes";
import {
  ModuleHost,
  NeedsNetwork,
  SourceError,
  SourceLimit,
  type NetAnswer,
  type NetRequest,
  type Pace,
  type Setting,
  type Settings,
  type Tape,
} from "./host";
import { imageSize, type Picture } from "./images";
import { Reader, Writer } from "./postcard";
import {
  chapterBytes,
  filterBytes,
  imageResponseBytes,
  listingBytes,
  mangaBytes,
  readFilters,
  readListing,
  readManga,
  readMangaPage,
  readPages,
  type Chapter,
  type Filter,
  type FilterChoice,
  type Listing,
  type Manga,
} from "./shapes";
import { Paging } from "../../shared/paging";
import { refused as whyRefused, siteOf, unanswered } from "../../shared/refusal";

type Http = (
  url: string,
  options: {
    method: string;
    headers: Record<string, string>;
    body?: string;
    responseType: "base64";
    timeoutMs?: number;
  },
) => Promise<{ status: number; headers: Record<string, string>; body: string; url?: string }>;

export type Harbor = { http: Http; register: (provider: Record<string, unknown>) => void };

export type EngineOptions = {
  id: string;
  name: string;
  wasm: string;
  languages: string[];
  listings: Listing[];
  filters: Filter[];
  settings: Record<string, Setting>;
  /** How many requests the source wants open at a time, when it says. */
  atOnce?: number;
};

/** What the reader needs to put a cut-up page back together. Picture 0 is the page itself. */
export type PaintPlan = { pictures: PaintPicture[]; show: number };
export type PaintPicture =
  | { page: true }
  | { data: string }
  | {
      width: number;
      height: number;
      steps: { picture: number; from: number[]; to: number[]; turn?: number[] }[];
    };

const MAX_ROUNDS = 60;
const MAX_REQUESTS = 200;
const MAX_BYTES = 96 * 1024 * 1024;
const AT_ONCE = 5;
const STATUS = ["", "ongoing", "completed", "cancelled", "hiatus"];
const RATING = ["", "safe", "suggestive", "erotica"];

const plain = (n: number) => String(Number(n.toPrecision(7)));
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export class AidokuEngine {
  private module: WebAssembly.Module | null = null;
  private readonly settings: Settings;
  private readonly mangas = new Map<string, Uint8Array>();
  private readonly chapters = new Map<string, { manga: Uint8Array; chapter: Uint8Array }>();
  private readonly paging = new Paging();
  /** Why the last run got nothing, when not one of its requests was answered properly. */
  private refusal = "";
  private readonly sent: number[] = [];
  private pace: Pace | null = null;
  private dynamicFilters: Promise<Filter[]> | null = null;

  constructor(
    private readonly harbor: Harbor,
    private readonly source: EngineOptions,
  ) {
    this.settings = new Map(Object.entries(source.settings));
  }

  // Not WebAssembly.compile: JavaScriptCore finishes that on a run loop, and an app that runs
  // scripts on a dispatch queue has none, so it would wait for ever.
  private compiled(): WebAssembly.Module {
    this.module ??= new WebAssembly.Module(fromBase64(this.source.wasm) as BufferSource);
    return this.module;
  }

  private async offers(name: string): Promise<boolean> {
    return WebAssembly.Module.exports(this.compiled()).some((e) => e.name === name);
  }

  // ---- running the module

  private async fetch(request: NetRequest): Promise<NetAnswer> {
    if (this.pace) {
      const { permits, ms } = this.pace;
      const oldest = this.sent[this.sent.length - permits];
      const left = oldest === undefined ? 0 : oldest + ms - Date.now();
      if (left > 0) await wait(Math.min(left, 10_000));
    }
    this.sent.push(Date.now());
    if (this.sent.length > 500) this.sent.splice(0, 250);
    try {
      const r = await this.harbor.http(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body && asText(request.body),
        responseType: "base64",
        timeoutMs: request.timeoutMs,
      });
      return {
        ok: true,
        status: r.status,
        headers: r.headers,
        url: r.url || request.url,
        body: fromBase64(r.body),
      };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  private async run<T>(
    method: string,
    use: (call: (name: string, ...args: number[]) => number, host: ModuleHost) => T,
  ): Promise<T> {
    const module = this.compiled();
    const tape: Tape = { answers: new Map(), now: Date.now() };
    let requests = 0;
    let size = 0;
    let trouble = "";
    let refused = 0;
    this.refusal = "";
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const host = new ModuleHost(this.settings, tape);
      let wanted: NeedsNetwork["requests"];
      try {
        const instance = new WebAssembly.Instance(module, host.imports(module));
        host.attach(instance);
        const call = (name: string, ...args: number[]) => {
          const fn = instance.exports[name];
          if (typeof fn !== "function") throw new SourceError(-2);
          return Number((fn as (...a: number[]) => unknown)(...args));
        };
        if (instance.exports.start) call("start");
        const out = use(call, host);
        for (const [key, value] of host.changes) this.settings.set(key, value);
        if (refused && refused === requests) this.refusal = trouble;
        return out;
      } catch (e) {
        if (host.pace) this.pace = host.pace;
        if (!(e instanceof NeedsNetwork)) throw this.explain(e, trouble, host, method);
        wanted = e.requests;
      }
      requests += wanted.length;
      if (requests > MAX_REQUESTS) throw new SourceLimit("The source asked for too many pages");
      const answers: NetAnswer[] = Array.from({ length: wanted.length });
      let next = 0;
      const lane = async () => {
        for (let i = next++; i < wanted.length; i = next++)
          answers[i] = await this.fetch(wanted[i]!.request);
      };
      const lanes = Math.min(AT_ONCE, this.source.atOnce ?? AT_ONCE, wanted.length);
      await Promise.all(Array.from({ length: lanes }, lane));
      answers.forEach((answer, i) => {
        const { key, request } = wanted[i]!;
        tape.answers.set(key, [...(tape.answers.get(key) ?? []), answer]);
        if (answer.ok) size += answer.body.length;
        const said = answer.ok ? whyRefused(answer.status, answer.headers) : answer.error;
        if (!said) return;
        refused++;
        trouble = `${siteOf(request.url)}: ${said}`;
      });
      if (size > MAX_BYTES) throw new SourceLimit("The source downloaded too much at once");
    }
    throw new SourceLimit("The source kept asking for more pages");
  }

  private explain(e: unknown, trouble: string, host: ModuleHost, method: string): Error {
    if (e instanceof SourceLimit) return e;
    if (trouble) return unanswered(trouble);
    if (host.missing.size)
      return new Error(
        `This source needs something Harbor doesn't have (${[...host.missing].join(", ")})`,
      );
    if (e instanceof SourceError) return e.code === -1 && e.message ? new Error(e.message) : e;
    const hint = host.messages[host.messages.length - 1];
    const said = e instanceof Error ? e.message : String(e);
    return new Error(`The source stopped while working (${method}): ${hint ?? said}`.slice(0, 400));
  }

  // ---- what Harbor asks for

  private remember(m: Manga): Manga {
    if (this.mangas.size > 5_000) this.mangas.clear();
    this.mangas.set(m.key, m.raw);
    return m;
  }

  private summary = (m: Manga) => ({
    id: m.key,
    title: m.title,
    cover: m.cover,
    description: m.description,
    author: m.authors?.join(", ") || m.artists?.join(", ") || undefined,
    status: STATUS[m.status] || undefined,
    contentRating: RATING[m.contentRating] || undefined,
  });

  private async paged(
    key: string,
    offset: number,
    load: (page: number) => Promise<{ entries: Manga[]; more: boolean }>,
  ) {
    const entries = await this.paging.read(key, offset, async (page) => {
      const got = await load(page);
      // Some sources read a refusal as a page with nothing on it.
      if (page === 1 && !got.entries.length && this.refusal) throw unanswered(this.refusal);
      return got;
    });
    return entries.map((m) => this.summary(this.remember(m)));
  }

  private async listing(): Promise<Listing | null> {
    if (!(await this.offers("get_manga_list"))) return null;
    let all = this.source.listings;
    if (!all.length && (await this.offers("get_listings")))
      all = await this.run("get_listings", (call, host) =>
        host.result(call("get_listings"), (r) => r.list(readListing)),
      );
    return (
      all.find((l) => /popular|hot|trend|top|view/i.test(`${l.id} ${l.name}`)) ?? all[0] ?? null
    );
  }

  private find(query: string, page: number, choices: FilterChoice[]) {
    return this.run("get_search_manga_list", (call, host) =>
      host.result(
        call(
          "get_search_manga_list",
          query ? host.text(query) : -1,
          page,
          host.data(filterBytes(choices)),
        ),
        readMangaPage,
      ),
    );
  }

  async popular(offset = 0, tag?: string) {
    const listing = tag ? null : await this.listing();
    if (!listing) return this.search("", offset, tag);
    const raw = listingBytes(listing);
    return this.paged(`list|${listing.id}`, offset, (page) =>
      this.run("get_manga_list", (call, host) =>
        host.result(call("get_manga_list", host.data(raw), page), readMangaPage),
      ),
    );
  }

  async search(query = "", offset = 0, tag?: string) {
    const choice = tag ? await this.choice(tag) : null;
    return this.paged(`search|${query}|${tag ?? ""}`, offset, (page) =>
      this.find(query.trim(), page, choice ? [choice] : []),
    );
  }

  private async filters(): Promise<Filter[]> {
    if (await this.offers("get_filters")) {
      this.dynamicFilters ??= this.run("get_filters", (call, host) =>
        host.result(call("get_filters"), readFilters),
      );
      try {
        return [...this.source.filters, ...(await this.dynamicFilters)];
      } catch {
        this.dynamicFilters = null;
      }
    }
    return this.source.filters;
  }

  private async genres() {
    const picks = (await this.filters()).filter(
      (f) => (f.type === "select" || f.type === "multi-select") && f.options?.length,
    );
    const marked = picks.filter((f) => f.isGenre);
    return marked.length
      ? marked
      : picks.filter((f) => /genre|tag|categor|theme/i.test(`${f.id} ${f.title ?? ""}`));
  }

  private valueOf = (f: Filter, i: number) => f.ids?.[i] ?? f.options![i]!;

  async tags() {
    return (await this.genres()).flatMap((f) =>
      f.options!.flatMap((name, i) => {
        const value = this.valueOf(f, i);
        // The first entry of a single choice usually means "no choice".
        if (!value || (f.type === "select" && i === 0 && /^(all|any|none|-+|<.*>)$/i.test(name)))
          return [];
        return [{ id: `${f.id}|${value}`, name, group: f.title ?? "" }];
      }),
    );
  }

  private async choice(tag: string): Promise<FilterChoice | null> {
    for (const f of await this.genres())
      for (let i = 0; i < f.options!.length; i++)
        if (`${f.id}|${this.valueOf(f, i)}` === tag)
          return { type: f.type as FilterChoice["type"], id: f.id, value: this.valueOf(f, i) };
    return null;
  }

  private update(key: string, details: boolean, chapters: boolean): Promise<Manga> {
    const raw = this.mangas.get(key) ?? mangaBytes(key);
    return this.run("get_manga_update", (call, host) =>
      host.result(
        call("get_manga_update", host.data(raw), details ? 1 : 0, chapters ? 1 : 0),
        readManga,
      ),
    );
  }

  async detail(id: string) {
    const known = this.mangas.get(id);
    const m = await this.update(id, true, false);
    // A source may leave out what the list already said.
    const before = known && readManga(new Reader(known));
    m.title ||= before?.title || id;
    m.cover ??= before?.cover;
    this.remember(m);
    return { ...this.summary(m), id };
  }

  async chapterList(id: string) {
    const m = await this.update(id, false, true);
    const manga = this.mangas.get(id) ?? (m.title ? m.raw : mangaBytes(id));
    if (this.chapters.size > 20_000) this.chapters.clear();
    return (m.chapters ?? []).map((c: Chapter) => {
      const own = `${id.length}:${id}${c.key}`;
      this.chapters.set(own, { manga, chapter: c.raw });
      const title = c.title?.trim();
      return {
        id: own,
        title: c.locked ? `${title || "Chapter"} (locked)` : title,
        chapter: c.number !== undefined && c.number >= 0 ? plain(c.number) : null,
        volume: c.volume !== undefined && c.volume >= 0 ? plain(c.volume) : null,
        language: c.language || this.source.languages[0] || "en",
        group: c.scanlators?.join(", ") || undefined,
        publishAt:
          c.uploaded && Math.abs(c.uploaded) < 8e12
            ? new Date(c.uploaded * 1000).toISOString()
            : undefined,
      };
    });
  }

  async pages(chapterId: string) {
    const cut = /^(\d+):/.exec(chapterId);
    if (!cut) throw new Error("This chapter's address is damaged");
    const from = cut[0].length;
    const mangaKey = chapterId.slice(from, from + Number(cut[1]));
    const chapterKey = chapterId.slice(from + Number(cut[1]));
    const known = this.chapters.get(chapterId);
    const attempt = (held?: { manga: Uint8Array; chapter: Uint8Array }) =>
      this.run("get_page_list", (call, host) =>
        host.result(
          call(
            "get_page_list",
            host.data(held?.manga ?? this.mangas.get(mangaKey) ?? mangaBytes(mangaKey)),
            host.data(held?.chapter ?? chapterBytes(chapterKey)),
          ),
          readPages,
        ),
      );
    let pages = known ? await attempt(known) : await attempt().catch(() => []);
    if (!known && !pages.length) {
      // A chapter opened from the library carries only its address. Some sources need the rest.
      await this.chapterList(mangaKey);
      pages = await attempt(this.chapters.get(chapterId));
    }
    const urls = pages.flatMap((p) => (p.kind === "url" ? [p] : []));
    if (!urls.length && pages.length) {
      if (pages.some((p) => p.kind === "text"))
        throw new Error("This chapter is text. Harbor's manga reader shows pictures only");
      throw new Error("This chapter comes as a file Harbor can't open yet");
    }
    const process = await this.offers("process_page_image");
    const asks = await this.offers("get_image_request");
    const requests = !asks
      ? urls.map((p) => ({ url: p.url, headers: {} as Record<string, string> }))
      : await this.run("get_image_request", (call, host) =>
          urls.map((p) => {
            const rid = host.result(
              call(
                "get_image_request",
                host.data(new Writer().text(p.url).done()),
                p.context ? host.data(new Writer().map(p.context).done()) : -1,
              ),
              (r) => r.i32(),
            );
            const item = host.get(rid);
            if (item?.t !== "request") return { url: p.url, headers: {} };
            return { url: item.request.url || p.url, headers: item.request.headers };
          }),
        );
    return requests.map((r, i) => ({
      ...r,
      ...(process && { process: { context: urls[i]!.context ?? null } }),
    }));
  }

  /** Lets the source rearrange one page. Null means the page is fine as it is. */
  async pageImage(
    url: string,
    headers: Record<string, string>,
    context: Record<string, string> | null,
    data: string,
  ): Promise<PaintPlan | null> {
    const bytes = fromBase64(data);
    const size = imageSize(bytes);
    const page: Picture = { width: 0, height: 0, ...size, bytes };
    const shown = await this.run("process_page_image", (call, host) => {
      const rid = host.put({ t: "picture", picture: page });
      const answer = { code: 200, headers: {}, url, requestHeaders: headers, rid };
      const out = host.result(
        call(
          "process_page_image",
          host.data(imageResponseBytes(answer)),
          context ? host.data(new Writer().map(context).done()) : -1,
        ),
        (r) => r.i32(),
      );
      const item = host.get(out);
      if (item?.t !== "picture") throw new SourceError(-6);
      return item.picture;
    });
    if (shown === page) return null;
    const pictures: PaintPicture[] = [{ page: true }];
    const numbers = new Map<Picture, number>([[page, 0]]);
    const add = (p: Picture, depth: number): number => {
      const known = numbers.get(p);
      if (known !== undefined) return known;
      if (depth > 8 || pictures.length > 64) throw new SourceError(-6);
      const n = pictures.push({ data: "" }) - 1;
      numbers.set(p, n);
      if (p.canvas)
        pictures[n] = {
          width: p.width,
          height: p.height,
          steps: p.canvas.steps.map((s) => ({
            picture: add(s.picture, depth + 1),
            from: s.from,
            to: s.to,
            ...(s.turn && { turn: s.turn }),
          })),
        };
      else pictures[n] = { data: toBase64(p.bytes!) };
      return n;
    };
    const show = add(shown, 0);
    return { pictures, show };
  }

  /** Loads the module without asking it for anything, to prove that it starts here. */
  async check(): Promise<{ tags: boolean }> {
    for (const name of ["get_search_manga_list", "get_manga_update", "get_page_list"])
      if (!(await this.offers(name)))
        throw new Error("This source is made for an older version of Aidoku");
    await this.run("start", () => {});
    return { tags: (await this.genres()).length > 0 || (await this.offers("get_filters")) };
  }
}
