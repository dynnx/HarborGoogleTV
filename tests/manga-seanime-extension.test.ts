import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { composeSeanimeSource, stripTypes } from "../src/lib/manga/seanime/compose.ts";
import {
  isNewerVersion,
  parseSeanimeManifest,
  rawFileUrl,
  seanimeProblem,
} from "../src/lib/manga/seanime/manifest.ts";
import { SANDBOX_SOURCE } from "../src/lib/manga/plugins/sandbox.ts";
import { toChapters, toPages, toSummaries } from "../src/lib/manga/plugins/adapter.ts";

const bundle = (name: string) =>
  readFileSync(new URL(`../src/assets/manga-extensions/${name}.js`, import.meta.url), "utf8");
const runtime = bundle("runtime");

type Message = { type: string; id?: string; [key: string]: any };

/** The real sandbox in a bare context, with `web` standing in for the network. */
function start(
  code: string,
  web: (url: string, opts: any) => { status?: number; body: string; headers?: object },
  preferences?: Record<string, string>,
) {
  const waiting = new Map<string, (m: Message) => void>();
  const asked: Array<{ url: string; opts: any }> = [];
  let ready!: (m: Message) => void;
  const started = new Promise<Message>((resolve) => (ready = resolve));
  const self: any = {
    postMessage(raw: Message) {
      const m = structuredClone(raw);
      if (m.type === "ready" || m.type === "initError") ready(m);
      else if (m.type === "result" || m.type === "error") waiting.get(m.id!)?.(m);
      else if (m.type === "http") {
        asked.push(m.payload);
        const got = web(m.payload.url, m.payload.opts);
        setTimeout(() =>
          self.onmessage({
            data: {
              type: "bridgeResult",
              id: m.id,
              ok: true,
              value: {
                status: got.status ?? 200,
                ok: true,
                headers: got.headers ?? {},
                body: Buffer.from(got.body).toString("base64"),
                url: m.payload.url,
              },
            },
          }),
        );
      }
    },
    close() {},
    setTimeout,
    atob,
    btoa,
    TextDecoder,
    crypto: webcrypto,
  };
  self.self = self;
  vm.runInContext(SANDBOX_SOURCE, vm.createContext(self));
  const source = composeSeanimeSource({ id: "sx-test", name: "Test", runtime, code, preferences });
  self.onmessage({ data: { type: "init", source, config: {} } });
  let seq = 0;
  return {
    started,
    asked,
    call: (method: string, ...args: unknown[]) =>
      new Promise<any>((resolve, reject) => {
        const id = `c${++seq}`;
        waiting.set(id, (m) =>
          m.type === "result" ? resolve(m.value) : reject(new Error(m.error)),
        );
        self.onmessage({ data: { type: "call", id, method, args } });
      }),
  };
}

const PROVIDER = `
interface Hit { id: string }
class Provider {
  private base: string = "https://manga.test";
  async search(opts: QueryOptions): Promise<any[]> {
    const res = await fetch(this.base + "/s?q=" + encodeURIComponent(opts.query), { headers: { Referer: this.base } });
    const $ = LoadDoc(res.text());
    return $("a.hit").map((_, el) => ({ id: el.attr("href")!, title: el.text(), synonyms: ["Other {{suffix}}"], year: "2019", image: this.base + "/c.jpg" }));
  }
  async findChapters(id: string) {
    const rows = await (await fetch(this.base + id)).json();
    return rows as any[];
  }
  async findChapterPages(id: string) {
    return [2, 1].map((n) => ({ url: "https://cdn.manga.test/" + n + ".jpg", index: n, headers: { Referer: this.base + "/" } }));
  }
}`;

test("a TypeScript provider searches, lists chapters and lists pages inside the sandbox", async () => {
  const code = stripTypes(bundle("typescript"), PROVIDER);
  assert.doesNotMatch(code, /interface Hit/);
  const plugin = start(
    code,
    (url) =>
      url.includes("/s?")
        ? { body: '<a class="hit" href="/t/1">One Piece</a><a href="/x">Nope</a>' }
        : {
            body: JSON.stringify([
              { id: "c2", title: "Chapter 2 - The Deal", index: 1, language: "en" },
              { id: "c1", chapter: "001", title: "Chapter 1", index: 0, scanlator: "Group" },
              { title: "no id" },
            ]),
          },
    { suffix: "Name's" },
  );
  const ready = await plugin.started;
  assert.equal(ready.type, "ready", ready.error);

  const [hit, ...rest] = toSummaries(await plugin.call("search", "one piece", 0));
  assert.equal(rest.length, 0);
  assert.equal(hit.id, "/t/1");
  assert.equal(hit.title, "One Piece");
  assert.deepEqual(hit.altTitles, ["Other Name's"]);
  assert.equal(hit.year, 2019);
  assert.equal(plugin.asked[0].url, "https://manga.test/s?q=one%20piece");
  assert.equal(plugin.asked[0].opts.headers.Referer, "https://manga.test");

  const chapters = toChapters(await plugin.call("chapters", hit.id));
  assert.deepEqual(
    chapters.map((c) => [c.id, c.chapter, c.title, c.group]),
    [
      ["c1", "1", undefined, "Group"],
      ["c2", "2", "The Deal", undefined],
    ],
  );

  const pages = toPages(await plugin.call("pageUrls", "c1"), "https://manga.test/");
  assert.deepEqual(
    pages.map((p) => [p.url, p.headers?.referer]),
    [
      ["https://cdn.manga.test/1.jpg", "https://manga.test/"],
      ["https://cdn.manga.test/2.jpg", "https://manga.test/"],
    ],
  );
  assert.deepEqual(await plugin.call("popular", 0), []);
  assert.deepEqual(await plugin.call("search", "one piece", 40), []);
});

test("a provider can't reach the worker's own network or messaging", async () => {
  const plugin = start(
    `class Provider {
      search() { return [{ id: "x", title: [typeof postMessage, typeof XMLHttpRequest, typeof importScripts, typeof harbor, typeof env, String(globalThis === self)].join() }]; }
      findChapters() { throw new Error("gone"); }
      findChapterPages() { return null; }
    }`,
    () => ({ body: "" }),
  );
  assert.equal((await plugin.started).type, "ready");
  const [hit] = await plugin.call("search", "x", 0);
  assert.equal(hit.title, "undefined,undefined,undefined,undefined,undefined,true");
  await assert.rejects(plugin.call("chapters", "x"), /gone/);
  assert.deepEqual(await plugin.call("pageUrls", "x"), []);
});

test("code that isn't a manga provider is refused when it starts", async () => {
  const anime = start("class Provider { search() {} }", () => ({ body: "" }));
  const answer = await anime.started;
  assert.equal(answer.type, "initError");
  assert.match(answer.error, /isn't a manga provider/);
  assert.equal((await start("class {", () => ({ body: "" })).started).type, "initError");
});

test("manifests say whether Harbor can run them", () => {
  const raw = {
    id: "chikari",
    name: "Chikari",
    version: "1.2.0",
    type: "manga-provider",
    language: "javascript",
    payloadURI: "https://example.test/p.js",
  };
  const read = (change: object) =>
    parseSeanimeManifest({ ...raw, ...change }, "https://example.test/manifest.json")!;
  assert.equal(seanimeProblem(read({})), null);
  assert.equal(read({}).manifestUrl, "https://example.test/manifest.json");
  assert.equal(read({ payloadURI: "file:///etc/passwd" }).payloadUrl, undefined);
  assert.match(seanimeProblem(read({ type: "anime-torrent-provider" }))!, /manga extensions only/);
  assert.match(seanimeProblem(read({ language: "go" }))!, /language/);
  assert.match(seanimeProblem(read({ id: "../x" }))!, /invalid id/);
  assert.equal(parseSeanimeManifest({ name: "No id" }, ""), null);
  assert.equal(isNewerVersion("1.10.0", "1.9.2"), true);
  assert.equal(isNewerVersion("1.2.0", "1.2.0"), false);
});

test("a link to a file's page on GitHub becomes the file", () => {
  assert.equal(
    rawFileUrl("github.com/a/b/blob/main/x/manifest.json"),
    "https://raw.githubusercontent.com/a/b/main/x/manifest.json",
  );
  assert.throws(() => rawFileUrl("file:///x"));
});
