import { parseDate } from "./dates";
import { absolute, escapeHtml, Html, HtmlDoc, unescapeHtml, type HtmlItem } from "./html";
import { imageSize, type Canvas, type Picture } from "./images";
import { Reader, Writer } from "./postcard";
import { createScriptContext, type ScriptContext } from "./scripts";

// What one Aidoku module can call while it runs. A host belongs to a single run of a single call:
// the module asks for a page and expects the answer at once, which a sandbox without blocking
// network can't give. So the run stops at the first request without an answer (NeedsNetwork), the
// page is fetched, and the call starts over with a new host and everything learned so far.

export type NetRequest = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: Uint8Array;
  timeoutMs?: number;
};

export type NetAnswer =
  | { ok: true; status: number; url: string; headers: Record<string, string>; body: Uint8Array }
  | { ok: false; error: string };

export type SettingValue = boolean | number | string | string[] | Uint8Array;
/** Whole numbers and decimals travel differently, so a decimal is marked. */
export type Setting = {
  kind: "bool" | "int" | "float" | "text" | "list" | "data";
  value: SettingValue;
};
export type Settings = Map<string, Setting>;

export class NeedsNetwork extends Error {
  constructor(readonly requests: { key: string; request: NetRequest }[]) {
    super("waiting for the network");
  }
}

export class SourceLimit extends Error {}

export type Pace = { permits: number; ms: number };

export type Tape = {
  /** Answers by request, in the order the same request was made. */
  answers: Map<string, NetAnswer[]>;
  now: number;
};

type Request = NetRequest & { answer?: NetAnswer & { ok: true }; failed?: boolean };

type Item =
  | { t: "bytes"; bytes: Uint8Array }
  | { t: "text"; text: string }
  | { t: "request"; request: Request }
  | { t: "html"; html: HtmlItem }
  | { t: "list"; list: HtmlItem[] }
  | { t: "picture"; picture: Picture }
  | { t: "canvas"; canvas: Canvas }
  | { t: "script"; script: ScriptContext };

const METHODS = ["GET", "POST", "PUT", "HEAD", "DELETE", "PATCH", "OPTIONS", "CONNECT", "TRACE"];
const MAX_ITEMS = 400_000;
const MAX_MEMORY = 512 * 1024 * 1024;
const MAX_CANVAS = 20_000;

const NET = {
  descriptor: -1,
  text: -2,
  method: -3,
  url: -4,
  data: -7,
  response: -8,
  failed: -10,
  memory: -11,
  image: -12,
};
const HTML = { descriptor: -1, text: -2, query: -4, none: -5 };

export function requestKey(r: NetRequest): string {
  const headers = Object.entries(r.headers)
    .map(([k, v]) => `${k.toLowerCase()}:${v}`)
    .sort();
  return [r.method, r.url, ...headers, r.body ? Array.from(r.body).join() : ""].join("\n");
}

export class ModuleHost {
  private readonly items = new Map<number, Item>();
  private nextId = 1;
  private readonly used = new Map<string, number>();
  private exports: WebAssembly.Exports = {};
  /** Values the module stored during this run, kept only if the call succeeds. */
  readonly changes: Settings = new Map();
  readonly messages: string[] = [];
  /** How many requests the source allows itself in a stretch of time. */
  pace: Pace | null = null;
  /** Imports the module reached for that this host doesn't have. */
  readonly missing = new Set<string>();

  constructor(
    private readonly settings: Settings,
    private readonly tape: Tape,
  ) {}

  attach(instance: WebAssembly.Instance): void {
    this.exports = instance.exports;
  }

  private get memory(): Uint8Array {
    const buffer = (this.exports.memory as WebAssembly.Memory).buffer;
    if (buffer.byteLength > MAX_MEMORY) throw new SourceLimit("The source used too much memory");
    return new Uint8Array(buffer);
  }

  private bytes(at: number, length: number): Uint8Array {
    const m = this.memory;
    at >>>= 0;
    length >>>= 0;
    if (length === 0) return new Uint8Array(0);
    if (at + length > m.length) throw new SourceLimit("The source pointed outside its memory");
    return m.slice(at, at + length);
  }

  private str(at: number, length: number): string {
    return new TextDecoder().decode(this.bytes(at, length));
  }

  private write(at: number, data: Uint8Array): boolean {
    const m = this.memory;
    at >>>= 0;
    if (at + data.length > m.length) return false;
    m.set(data, at);
    return true;
  }

  private i32(at: number): number {
    return new DataView(this.bytes(at, 4).buffer).getInt32(0, true);
  }

  put(item: Item): number {
    if (this.items.size >= MAX_ITEMS) throw new SourceLimit("The source opened too many things");
    const id = this.nextId++;
    this.items.set(id, item);
    return id;
  }

  get = (id: number): Item | undefined => this.items.get(id);
  data = (bytes: Uint8Array): number => this.put({ t: "bytes", bytes });
  text = (text: string): number => this.put({ t: "text", text });

  /** Reads what an export handed back: a pointer to [length][capacity][value], or a bare error. */
  result<T>(pointer: number, read: (r: Reader) => T): T {
    if (pointer < 0) throw new SourceError(pointer);
    const length = this.i32(pointer);
    if (length === -1) {
      const total = this.i32(pointer + 8);
      if (total < 12 || total > 100_000) throw new SourceError(-1);
      throw new SourceError(-1, this.str(pointer + 12, total - 12));
    }
    if (length < 8) throw new SourceError(-9);
    return read(new Reader(this.bytes(pointer + 8, length - 8)));
  }

  private blob(pointer: number): Uint8Array {
    const length = this.i32(pointer);
    if (length < 8) throw new SourceLimit("The source wrote a bad value");
    return this.bytes(pointer + 8, length - 8);
  }

  // ---- network

  private request(id: number): Request | null {
    const item = this.get(id);
    return item?.t === "request" ? item.request : null;
  }

  private answered(id: number): (NetAnswer & { ok: true }) | number {
    const r = this.request(id);
    if (!r) return NET.descriptor;
    return r.answer ?? NET.response;
  }

  /** Fills in recorded answers; returns the requests nobody has answered yet. */
  private play(ids: number[]): { codes: number[]; wanted: { key: string; request: NetRequest }[] } {
    const wanted: { key: string; request: NetRequest }[] = [];
    const codes = ids.map((id) => {
      const r = this.request(id);
      if (!r) return NET.descriptor;
      if (!r.url) return NET.url;
      const key = requestKey(r);
      const turn = this.used.get(key) ?? 0;
      this.used.set(key, turn + 1);
      const answer = this.tape.answers.get(key)?.[turn];
      if (!answer) {
        const { method, url, headers, body, timeoutMs } = r;
        wanted.push({ key, request: { method, url, headers, body, timeoutMs } });
        return 0;
      }
      if (!answer.ok) return NET.failed;
      r.answer = answer;
      return 0;
    });
    return { codes, wanted };
  }

  private net() {
    const header = (a: NetAnswer & { ok: true }, name: string) =>
      Object.entries(a.headers).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
    return {
      init: (method: number) =>
        METHODS[method]
          ? this.put({ t: "request", request: { method: METHODS[method]!, url: "", headers: {} } })
          : NET.method,
      send: (id: number) => {
        const { codes, wanted } = this.play([id]);
        if (wanted.length) throw new NeedsNetwork(wanted);
        return codes[0]!;
      },
      send_all: (at: number, count: number) => {
        if (count > 1_000) throw new SourceLimit("The source asked for too many pages at once");
        const raw = this.bytes(at, count * 4);
        const view = new DataView(raw.buffer, raw.byteOffset, raw.length);
        const ids = Array.from({ length: count }, (_, i) => view.getInt32(i * 4, true));
        const { codes, wanted } = this.play(ids);
        if (wanted.length) throw new NeedsNetwork(wanted);
        codes.forEach((c, i) => view.setInt32(i * 4, c, true));
        if (!this.write(at, raw)) return NET.memory;
        return codes.some((c) => c !== 0) ? NET.failed : 0;
      },
      set_url: (id: number, p: number, l: number) => {
        const r = this.request(id);
        if (!r) return NET.descriptor;
        const url = absolute(this.str(p, l), "");
        if (!/^https?:/i.test(url)) return NET.url;
        r.url = url;
        return 0;
      },
      set_header: (id: number, kp: number, kl: number, vp: number, vl: number) => {
        const r = this.request(id);
        if (!r) return NET.descriptor;
        const name = this.str(kp, kl);
        const value = this.str(vp, vl);
        if (!/^[\w!#$%&'*+.^`|~-]+$/.test(name) || /[\r\n\0]/.test(value)) return NET.text;
        for (const k of Object.keys(r.headers))
          if (k.toLowerCase() === name.toLowerCase()) delete r.headers[k];
        r.headers[name] = value;
        return 0;
      },
      set_body: (id: number, p: number, l: number) => {
        const r = this.request(id);
        if (!r) return NET.descriptor;
        r.body = this.bytes(p, l);
        return 0;
      },
      set_timeout: (id: number, seconds: number) => {
        const r = this.request(id);
        if (!r) return NET.descriptor;
        r.timeoutMs = Math.max(1, seconds) * 1000;
        return 0;
      },
      data_len: (id: number) => {
        const a = this.answered(id);
        return typeof a === "number" ? a : a.body.length;
      },
      read_data: (id: number, p: number, size: number) => {
        const a = this.answered(id);
        if (typeof a === "number") return a;
        if (size >>> 0 > a.body.length) return NET.memory;
        return this.write(p, a.body.subarray(0, size)) ? 0 : NET.memory;
      },
      get_image: (id: number) => {
        const a = this.answered(id);
        if (typeof a === "number") return a;
        const size = imageSize(a.body);
        return size ? this.put({ t: "picture", picture: { ...size, bytes: a.body } }) : NET.image;
      },
      get_status_code: (id: number) => {
        const a = this.answered(id);
        return typeof a === "number" ? a : a.status;
      },
      get_url: (id: number) => {
        const a = this.answered(id);
        return typeof a === "number" ? a : this.text(a.url);
      },
      get_header: (id: number, p: number, l: number) => {
        const a = this.answered(id);
        if (typeof a === "number") return a;
        const value = header(a, this.str(p, l));
        return value ? this.text(value) : NET.data;
      },
      html: (id: number) => {
        const a = this.answered(id);
        if (typeof a === "number") return a;
        return this.put({ t: "html", html: new HtmlDoc(decode(a), a.url).root() });
      },
      set_rate_limit: (permits: number, period: number, unit: number) => {
        const ms = period * ([1_000, 60_000, 3_600_000][unit] ?? 1_000);
        if (permits > 0 && ms > 0) this.pace = { permits, ms };
      },
    };
  }

  // ---- web pages

  private node(id: number): HtmlItem | null {
    const item = this.get(id);
    return item?.t === "html" ? item.html : null;
  }

  private html() {
    const on = (id: number, use: (i: HtmlItem) => number): number => {
      const node = this.node(id);
      return node ? use(node) : HTML.descriptor;
    };
    const item = (html: HtmlItem | null | undefined) =>
      html ? this.put({ t: "html", html }) : HTML.none;
    const list = (l: HtmlItem[]) => this.put({ t: "list", list: l });
    const maybe = (s: string | undefined) => (s === undefined ? HTML.none : this.text(s));
    const run = (id: number, p: number, l: number, use: (found: HtmlItem[]) => number) => {
      const from = this.get(id);
      const query = this.str(p, l);
      try {
        if (from?.t === "html") return use(Html.select(from.html, query));
        if (from?.t !== "list") return HTML.descriptor;
        const seen = new Set<unknown>();
        return use(
          from.list
            .flatMap((i) => Html.select(i, query))
            .filter((i) => !seen.has(i.node) && seen.add(i.node)),
        );
      } catch (e) {
        if (e instanceof SourceLimit) throw e;
        this.messages.push(`This selector was not understood: ${query.slice(0, 120)}`);
        return HTML.query;
      }
    };
    const change = (id: number, use: (i: HtmlItem) => void) =>
      on(id, (i) => {
        use(i);
        return 0;
      });
    const parse = (fragment: boolean) => (p: number, l: number, bp: number, bl: number) =>
      this.put({
        t: "html",
        html: new HtmlDoc(this.str(p, l), this.str(bp, bl), fragment).root(),
      });
    const texts = (l: HtmlItem[], use: (i: HtmlItem) => string) =>
      l.map(use).filter(Boolean).join(" ");
    const each = (use: (i: HtmlItem) => string, glue?: string) => (id: number) => {
      const from = this.get(id);
      if (from?.t === "list")
        return this.text(
          glue === undefined ? texts(from.list, use) : from.list.map(use).join(glue),
        );
      return on(id, (i) => this.text(use(i)));
    };
    return {
      parse: parse(false),
      parse_fragment: parse(true),
      escape: (p: number, l: number) => this.text(escapeHtml(this.str(p, l))),
      unescape: (p: number, l: number) => this.text(unescapeHtml(this.str(p, l))),
      kind: (id: number) => {
        const i = this.get(id);
        if (!i) return HTML.descriptor;
        return i.t === "html" ? Html.kind(i.html) : i.t === "list" ? 6 : 0;
      },
      child_nodes: (id: number) => on(id, (i) => list(Html.childNodes(i))),
      children: (id: number) => on(id, (i) => list(Html.children(i))),
      siblings: (id: number) => on(id, (i) => list(Html.siblings(i))),
      parent: (id: number) => on(id, (i) => item(Html.parent(i))),
      next: (id: number) => on(id, (i) => item(Html.beside(i, 1))),
      previous: (id: number) => on(id, (i) => item(Html.beside(i, -1))),
      select: (id: number, p: number, l: number) => run(id, p, l, list),
      select_first: (id: number, p: number, l: number) => run(id, p, l, (f) => item(f[0])),
      first: (id: number) => {
        const l = this.get(id);
        return l?.t === "list" ? item(l.list[0]) : HTML.descriptor;
      },
      last: (id: number) => {
        const l = this.get(id);
        return l?.t === "list" ? item(l.list[l.list.length - 1]) : HTML.descriptor;
      },
      get: (id: number, index: number) => {
        const l = this.get(id);
        return l?.t === "list" ? item(l.list[index]) : HTML.descriptor;
      },
      size: (id: number) => {
        const l = this.get(id);
        return l?.t === "list" ? l.list.length : HTML.descriptor;
      },
      attr: (id: number, p: number, l: number) => {
        const name = this.str(p, l);
        const from = this.get(id);
        if (from?.t === "list")
          return maybe(from.list.map((i) => Html.attr(i, name)).find((v) => v !== undefined));
        return on(id, (i) => maybe(Html.attr(i, name)));
      },
      has_attr: (id: number, p: number, l: number) => {
        const node = this.node(id);
        return node && Html.attr(node, this.str(p, l)) !== undefined ? 1 : 0;
      },
      has_class: (id: number, p: number, l: number) => {
        const node = this.node(id);
        return node && Html.hasClass(node, this.str(p, l)) ? 1 : 0;
      },
      base_uri: (id: number) => on(id, (i) => this.text(i.doc.base)),
      id: (id: number) => on(id, (i) => maybe(Html.attr(i, "id"))),
      tag_name: (id: number) => on(id, (i) => maybe(Html.isElement(i) ? Html.tag(i) : undefined)),
      class_name: (id: number) => on(id, (i) => maybe(Html.attr(i, "class"))),
      text: each(Html.text),
      untrimmed_text: each(Html.rawText),
      own_text: each(Html.ownText),
      data: each(Html.data, ""),
      html: each(Html.inner, "\n"),
      outer_html: each(Html.outer, "\n"),
      set_attr: (id: number, kp: number, kl: number, vp: number, vl: number) =>
        change(id, (i) => Html.setAttr(i, this.str(kp, kl), this.str(vp, vl))),
      remove_attr: (id: number, p: number, l: number) =>
        change(id, (i) => Html.setAttr(i, this.str(p, l), null)),
      add_class: (id: number, p: number, l: number) =>
        change(id, (i) => Html.setClass(i, this.str(p, l), true)),
      remove_class: (id: number, p: number, l: number) =>
        change(id, (i) => Html.setClass(i, this.str(p, l), false)),
      set_text: (id: number, p: number, l: number) =>
        change(id, (i) => Html.setText(i, this.str(p, l))),
      set_html: (id: number, p: number, l: number) =>
        change(id, (i) => Html.setHtml(i, this.str(p, l))),
      prepend: (id: number, p: number, l: number) =>
        change(id, (i) => Html.prepend(i, this.str(p, l))),
      append: (id: number, p: number, l: number) =>
        change(id, (i) => Html.append(i, this.str(p, l))),
      remove: (id: number) => {
        const from = this.get(id);
        if (from?.t === "list") from.list.forEach(Html.remove);
        else return change(id, Html.remove);
        return 0;
      },
    };
  }

  // ---- everything else

  private std() {
    return {
      destroy: (id: number) => void this.items.delete(id),
      buffer_len: (id: number) => {
        const bytes = this.buffer(id);
        return bytes ? bytes.length : -1;
      },
      read_buffer: (id: number, p: number, size: number) => {
        const bytes = this.buffer(id);
        if (!bytes) return -1;
        if (size >>> 0 > bytes.length) return -2;
        return this.write(p, bytes.subarray(0, size)) ? 0 : -3;
      },
      current_date: () => this.tape.now / 1000,
      utc_offset: () => BigInt(new Date(this.tape.now).getTimezoneOffset() * 60),
      parse_date: (
        sp: number,
        sl: number,
        fp: number,
        fl: number,
        lp: number,
        ll: number,
        zp: number,
        zl: number,
      ) => parseDate(this.str(sp, sl), this.str(fp, fl), this.str(lp, ll), this.str(zp, zl)) ?? -5,
    };
  }

  private buffer(id: number): Uint8Array | null {
    const item = this.get(id);
    if (item?.t === "bytes") return item.bytes;
    return item?.t === "text" ? new TextEncoder().encode(item.text) : null;
  }

  private env() {
    return {
      abort: () => {
        throw new SourceError(-1, "The source stopped unexpectedly");
      },
      print: (p: number, l: number) => {
        if (this.messages.length < 50) this.messages.push(this.str(p, Math.min(l >>> 0, 600)));
      },
      // Every wait would be repeated each time the call starts over.
      sleep: () => {},
      send_partial_result: () => {},
    };
  }

  private defaults() {
    return {
      get: (p: number, l: number) => {
        const key = this.str(p, l);
        const s = this.changes.get(key) ?? this.settings.get(key);
        if (!s) return -2;
        const w = new Writer();
        if (s.kind === "data") return this.data(s.value as Uint8Array);
        if (s.kind === "bool") w.bool(s.value === true);
        else if (s.kind === "int") w.i32(Number(s.value));
        else if (s.kind === "float") w.f32(Number(s.value));
        else if (s.kind === "text") w.text(String(s.value));
        else w.texts(s.value as string[]);
        return this.data(w.done());
      },
      set: (p: number, l: number, kind: number, at: number) => {
        const key = this.str(p, l);
        if (kind === 6) {
          this.changes.delete(key);
          return 0;
        }
        const raw = this.blob(at);
        const r = new Reader(raw);
        const value: Setting | null =
          kind === 0
            ? { kind: "data", value: raw }
            : kind === 1
              ? { kind: "bool", value: r.bool() }
              : kind === 2
                ? { kind: "int", value: r.i32() }
                : kind === 3
                  ? { kind: "float", value: r.f32() }
                  : kind === 4
                    ? { kind: "text", value: r.text() }
                    : kind === 5
                      ? { kind: "list", value: r.texts() }
                      : null;
        if (!value) return -2;
        this.changes.set(key, value);
        return 0;
      },
    };
  }

  private js() {
    const script = (id: number) => {
      const item = this.get(id);
      return item?.t === "script" ? item.script : null;
    };
    const run = (id: number, use: (c: ScriptContext) => unknown) => {
      const context = script(id);
      if (!context) return -2;
      try {
        return this.text(String(use(context)));
      } catch {
        return -1;
      }
    };
    return {
      context_create: () => this.put({ t: "script", script: createScriptContext() }),
      context_eval: (id: number, p: number, l: number) => run(id, (c) => c.run(this.str(p, l))),
      context_get: (id: number, p: number, l: number) => run(id, (c) => c.read(this.str(p, l))),
    };
  }

  private canvas() {
    const canvas = (id: number) => {
      const item = this.get(id);
      return item?.t === "canvas" ? item.canvas : null;
    };
    const picture = (id: number) => {
      const item = this.get(id);
      return item?.t === "picture" ? item.picture : null;
    };
    const draw = (id: number, image: number, from: number[] | null, to: number[]) => {
      const c = canvas(id);
      if (!c) return -1;
      const p = picture(image);
      if (!p) return -2;
      if (c.steps.length >= 20_000) throw new SourceLimit("The source drew too much");
      const whole = [0, 0, p.width, p.height];
      c.steps.push({ picture: p, from: (from ?? whole) as never, to: to as never, turn: c.turn });
      return 0;
    };
    return {
      new_context: (width: number, height: number) => {
        if (!(width >= 1 && height >= 1 && width <= MAX_CANVAS && height <= MAX_CANVAS)) return -11;
        return this.put({
          t: "canvas",
          canvas: { width: Math.trunc(width), height: Math.trunc(height), steps: [] },
        });
      },
      set_transform: (id: number, ...turn: [number, number, number, number, number]) => {
        const c = canvas(id);
        if (!c) return -1;
        c.turn = turn;
        return 0;
      },
      copy_image: (id: number, image: number, ...r: number[]) =>
        draw(id, image, r.slice(0, 4), r.slice(4, 8)),
      draw_image: (id: number, image: number, ...r: number[]) =>
        draw(id, image, null, r.slice(0, 4)),
      get_image: (id: number) => {
        const c = canvas(id);
        if (!c) return -1;
        const { width, height } = c;
        return this.put({
          t: "picture",
          picture: { width, height, canvas: { ...c, steps: [...c.steps] } },
        });
      },
      new_image: (p: number, l: number) => {
        const bytes = this.bytes(p, l);
        const size = imageSize(bytes);
        // Sources also use this for a page they decoded themselves, whose header says nothing.
        return bytes.length
          ? this.put({ t: "picture", picture: { width: 0, height: 0, ...size, bytes } })
          : -11;
      },
      get_image_data: (id: number) => {
        const p = picture(id);
        if (!p) return -2;
        return p.bytes ? this.data(p.bytes) : -3;
      },
      get_image_width: (id: number) => picture(id)?.width ?? -2,
      get_image_height: (id: number) => picture(id)?.height ?? -2,
    };
  }

  imports(module: WebAssembly.Module): WebAssembly.Imports {
    const have: Record<string, Record<string, unknown>> = {
      env: this.env(),
      std: this.std(),
      net: this.net(),
      html: this.html(),
      defaults: this.defaults(),
      js: this.js(),
      canvas: this.canvas(),
    };
    const out: Record<string, Record<string, never>> = {};
    for (const { module: group, name, kind } of WebAssembly.Module.imports(module)) {
      if (kind !== "function") throw new SourceLimit(`The source wants ${group}.${name}`);
      const given = Object.hasOwn(have, group) && Object.hasOwn(have[group]!, name);
      (out[group] ??= Object.create(null) as Record<string, never>)[name] = (
        given
          ? have[group]![name]
          : () => {
              this.missing.add(`${group}.${name}`);
              return -1;
            }
      ) as never;
    }
    return out;
  }
}

/** An error the source reported about itself. */
export class SourceError extends Error {
  constructor(
    readonly code: number,
    message?: string,
  ) {
    super(message || PLAIN[code] || "The source gave an error");
  }
}

const PLAIN: Record<number, string> = {
  [-2]: "This source does not offer that",
  [-3]: "The source's website did not answer",
  [-4]: "The source could not read its website. The site may have changed",
  [-5]: "The source's own script failed",
  [-6]: "The source could not draw the page",
  [-8]: "The source could not read its website. The site may have changed",
};

const charsetOf = (type: string) => /charset=["']?([\w-]+)/i.exec(type)?.[1];

function decode(a: NetAnswer & { ok: true }): string {
  const type = Object.entries(a.headers).find(([k]) => k.toLowerCase() === "content-type")?.[1];
  const label = charsetOf(type ?? "");
  try {
    return new TextDecoder(label || "utf-8").decode(a.body);
  } catch {
    return new TextDecoder().decode(a.body);
  }
}
