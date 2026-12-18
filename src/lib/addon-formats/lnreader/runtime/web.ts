import { asText, fromBase64, toBase64 } from "../../aidoku/runtime/bytes";
import { refused, siteOf } from "../../shared/refusal";

// The browser's request pieces, written over Harbor's own client. A plugin gets these and never the
// real ones.

export type Harbor = {
  http: (
    url: string,
    options: {
      method: string;
      headers: Record<string, string>;
      body?: string;
      responseType: "base64";
    },
  ) => Promise<{ status: number; headers: Record<string, string>; body: string; url?: string }>;
  register: (provider: Record<string, unknown>) => void;
  log?: (...args: unknown[]) => void;
};

type Pairs = Iterable<[string, string]> | Record<string, unknown> | Headers | null | undefined;

export class Headers {
  private readonly held = new Map<string, string>();

  constructor(init?: Pairs) {
    if (!init) return;
    if (init instanceof Headers) init.forEach((value, name) => this.set(name, value));
    else if (Symbol.iterator in init)
      for (const [name, value] of init as Iterable<[string, string]>) this.append(name, value);
    else
      for (const [name, value] of Object.entries(init))
        if (value !== undefined && value !== null) this.set(name, String(value));
  }

  get = (name: string): string | null => this.held.get(String(name).toLowerCase()) ?? null;
  has = (name: string): boolean => this.held.has(String(name).toLowerCase());
  set(name: string, value: string): void {
    this.held.set(String(name).toLowerCase(), String(value));
  }
  append(name: string, value: string): void {
    const old = this.get(name);
    this.set(name, old === null ? value : `${old}, ${value}`);
  }
  delete(name: string): void {
    this.held.delete(String(name).toLowerCase());
  }
  forEach(each: (value: string, name: string) => void): void {
    this.held.forEach((value, name) => each(value, name));
  }
  getSetCookie = (): string[] => [this.get("set-cookie") ?? ""].filter(Boolean);
  entries = () => this.held.entries();
  keys = () => this.held.keys();
  values = () => this.held.values();
  [Symbol.iterator] = () => this.held.entries();
}

export class FormData {
  private readonly rows: [string, string][] = [];

  append(name: string, value: unknown): void {
    this.rows.push([String(name), String(value)]);
  }
  set(name: string, value: unknown): void {
    this.delete(name);
    this.append(name, value);
  }
  delete(name: string): void {
    for (let i = this.rows.length - 1; i >= 0; i--)
      if (this.rows[i]![0] === String(name)) this.rows.splice(i, 1);
  }
  get = (name: string) => this.rows.find(([n]) => n === String(name))?.[1] ?? null;
  getAll = (name: string) => this.rows.filter(([n]) => n === String(name)).map(([, v]) => v);
  has = (name: string) => this.rows.some(([n]) => n === String(name));
  forEach(each: (value: string, name: string) => void): void {
    this.rows.forEach(([name, value]) => each(value, name));
  }
  entries = () => this.rows[Symbol.iterator]();
  [Symbol.iterator] = () => this.rows[Symbol.iterator]();

  body(boundary: string): string {
    const name = (s: string) => s.replace(/"/g, "%22").replace(/[\r\n]+/g, " ");
    return (
      this.rows
        .map(
          ([key, value]) =>
            `--${boundary}\r\nContent-Disposition: form-data; name="${name(key)}"\r\n\r\n${value}\r\n`,
        )
        .join("") + `--${boundary}--\r\n`
    );
  }
}

class AbortSignal {
  aborted = false;
  reason: unknown;
  onabort: (() => void) | null = null;
  private readonly waiting: (() => void)[] = [];

  addEventListener(_: string, fn: () => void): void {
    this.waiting.push(fn);
  }
  removeEventListener(_: string, fn: () => void): void {
    const at = this.waiting.indexOf(fn);
    if (at >= 0) this.waiting.splice(at, 1);
  }
  throwIfAborted(): void {
    if (this.aborted) throw this.reason;
  }
  stop(reason?: unknown): void {
    if (this.aborted) return;
    this.aborted = true;
    this.reason = reason ?? Object.assign(new Error("Aborted"), { name: "AbortError" });
    this.onabort?.();
    for (const fn of this.waiting.splice(0)) fn();
  }
}

export class AbortController {
  readonly signal = new AbortSignal();
  abort = (reason?: unknown) => this.signal.stop(reason);
}

export class Blob {
  private readonly bytes: Uint8Array;
  readonly type: string;

  constructor(parts: unknown[] = [], options: { type?: string } = {}) {
    const all = parts.map((part) =>
      part instanceof Blob
        ? part.bytes
        : part instanceof Uint8Array
          ? part
          : part instanceof ArrayBuffer
            ? new Uint8Array(part)
            : new TextEncoder().encode(String(part)),
    );
    this.bytes = new Uint8Array(all.reduce((n, b) => n + b.length, 0));
    let at = 0;
    for (const b of all) {
      this.bytes.set(b, at);
      at += b.length;
    }
    this.type = options.type ?? "";
  }

  get size(): number {
    return this.bytes.length;
  }
  text = async () => new TextDecoder().decode(this.bytes);
  arrayBuffer = async () => this.bytes.slice().buffer;
  link = () => `data:${this.type || "application/octet-stream"};base64,${toBase64(this.bytes)}`;
}

export class FileReader {
  result: unknown = null;
  error: unknown = null;
  onload: ((event: unknown) => void) | null = null;
  onloadend: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  private finish(work: Promise<unknown>): void {
    work
      .then((value) => {
        this.result = value;
        this.onload?.({ target: this });
      })
      .catch((e: unknown) => {
        this.error = e;
        this.onerror?.({ target: this });
      })
      .then(() => this.onloadend?.({ target: this }));
  }
  readAsDataURL = (blob: Blob) => this.finish(Promise.resolve().then(() => blob.link()));
  readAsText = (blob: Blob) => this.finish(blob.text());
  readAsArrayBuffer = (blob: Blob) => this.finish(blob.arrayBuffer());
}

/** The little of Node's Buffer plugins reach for: turning text into bytes and back. */
export const Buffer = {
  from(value: unknown, encoding = "utf8") {
    const text = String(value);
    const bytes =
      value instanceof Uint8Array
        ? value.slice()
        : Array.isArray(value)
          ? Uint8Array.from(value as number[])
          : /^base64/i.test(encoding)
            ? fromBase64(
                text
                  .replace(/-/g, "+")
                  .replace(/_/g, "/")
                  .replace(/[^A-Za-z0-9+/]/g, ""),
              )
            : encoding === "hex"
              ? Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16))
              : new TextEncoder().encode(text);
    return Object.assign(bytes, {
      toString(to = "utf8") {
        if (/^base64/i.test(to)) return toBase64(bytes);
        if (to === "hex") return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
        return new TextDecoder(/^(latin1|binary)$/.test(to) ? "latin1" : "utf-8").decode(bytes);
      },
    });
  },
  isBuffer: (value: unknown) => value instanceof Uint8Array,
};

function decode(bytes: Uint8Array, label: string | undefined): string {
  try {
    return new TextDecoder(label || "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

export class Response {
  readonly ok: boolean;
  readonly statusText = "";
  readonly type = "basic";
  bodyUsed = false;

  constructor(
    private readonly bytes: Uint8Array,
    readonly status: number,
    readonly url: string,
    readonly headers: Headers,
    readonly redirected: boolean,
  ) {
    this.ok = status >= 200 && status < 300;
  }

  text = async () => this.read();
  json = async () => JSON.parse(this.read()) as unknown;
  arrayBuffer = async () => this.bytes.slice().buffer;
  blob = async () =>
    new Blob([this.bytes], { type: (this.headers.get("content-type") ?? "").split(";")[0] });
  clone = () => new Response(this.bytes, this.status, this.url, this.headers, this.redirected);

  read(encoding?: string): string {
    const type = this.headers.get("content-type") ?? "";
    return decode(this.bytes, encoding || /charset=["']?([\w-]+)/i.exec(type)?.[1]);
  }
}

export type Init = {
  method?: string;
  headers?: Pairs;
  body?: unknown;
  referrer?: string;
  signal?: AbortSignal;
};

const MAX_REQUESTS = 400;
const MAX_WAITING = 8;

/** One per plugin. Counts what each call asks for, and whether anything came back. */
export class Web {
  private asked = 0;
  private turnedAway = 0;
  private missing = 0;
  private why = "";
  private open = 0;
  private readonly queue: (() => void)[] = [];

  constructor(private readonly harbor: Harbor) {}

  begin(): void {
    this.asked = 0;
    this.turnedAway = 0;
    this.missing = 0;
    this.why = "";
  }

  /** Set when not one request was answered properly. */
  get refusal(): string {
    return this.asked && this.asked === this.turnedAway ? this.why : "";
  }

  /** The same for a call that failed: there a missing page explains it too. */
  get failure(): string {
    if (!this.asked || this.asked > this.turnedAway + this.missing) return "";
    return this.why || "the page is not there any more";
  }

  private turnAway(url: string, why: string): void {
    this.turnedAway++;
    this.why = `${siteOf(url)}: ${why}`;
  }

  readonly fetch = async (input: unknown, init: Init = {}): Promise<Response> => {
    const url = String((input as { url?: string } | null)?.url ?? input);
    // Sources for a server of your own build addresses from a setting that starts out empty.
    if (/^(undefined|null|\/|$)/.test(url))
      throw new Error("This source needs its settings filled in first");
    if (!/^https?:\/\//i.test(url)) throw new TypeError(`Not a web address: ${url.slice(0, 200)}`);
    if (++this.asked > MAX_REQUESTS) throw new Error("The source asked for too many pages");
    const headers: Record<string, string> = { accept: "*/*", "accept-language": "*" };
    new Headers(init.headers).forEach((value, name) => {
      headers[name] = value;
    });
    if (init.referrer && !headers.referer) headers.referer = init.referrer;
    let body: string | undefined;
    const given = init.body;
    if (given instanceof FormData) {
      const boundary = `----HarborForm${Math.random().toString(16).slice(2)}`;
      body = given.body(boundary);
      headers["content-type"] = `multipart/form-data; boundary=${boundary}`;
    } else if (given instanceof URLSearchParams) {
      body = given.toString();
      headers["content-type"] ??= "application/x-www-form-urlencoded;charset=UTF-8";
    } else if (given instanceof Uint8Array) body = asText(given);
    else if (given !== undefined && given !== null) {
      body = String(given);
      headers["content-type"] ??= "text/plain;charset=UTF-8";
    }
    const { signal } = init;
    signal?.throwIfAborted();
    const work = this.send(url, String(init.method ?? "GET").toUpperCase(), headers, body);
    if (!signal) return work;
    return new Promise((yes, no) => {
      signal.addEventListener("abort", () => no(signal.reason));
      work.then(yes, no);
    });
  };

  private async send(
    url: string,
    method: string,
    headers: Record<string, string>,
    body: string | undefined,
  ): Promise<Response> {
    if (this.open >= MAX_WAITING) await new Promise<void>((go) => this.queue.push(go));
    this.open++;
    try {
      const r = await this.harbor.http(url, { method, headers, body, responseType: "base64" });
      const why = refused(r.status, r.headers);
      if (why) this.turnAway(url, why);
      else if (r.status === 404) this.missing++;
      const final = r.url || url;
      return new Response(
        fromBase64(r.body),
        r.status,
        final,
        new Headers(r.headers),
        final !== url,
      );
    } catch (e) {
      this.turnAway(url, e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      this.open--;
      this.queue.shift()?.();
    }
  }
}
