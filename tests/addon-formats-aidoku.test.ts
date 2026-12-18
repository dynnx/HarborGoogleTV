import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { strToU8, zipSync } from "fflate";
import { MAX_ARCHIVE, openAix } from "../src/lib/addon-formats/aidoku/archive.ts";
import { composeAidoku } from "../src/lib/addon-formats/aidoku/compose.ts";
import { parseAidokuListing } from "../src/lib/addon-formats/aidoku/listing.ts";
import { PostcardError, Reader, Writer } from "../src/lib/addon-formats/aidoku/runtime/postcard.ts";
import {
  readManga,
  readMangaPage,
  readPages,
} from "../src/lib/addon-formats/aidoku/runtime/shapes.ts";
import { aidokuFields, aidokuSettings } from "../src/lib/addon-formats/aidoku/settings.ts";
import { PluginWorker } from "../src/lib/manga/plugins/worker-host.ts";
import { inSandbox, type Web } from "./addon-formats-harness.ts";
import { aidokuModule, FOREVER, OUTSIDE, SOURCE_JSON } from "./fixtures/aidoku-module.ts";
import { SandboxWorker, useSandboxWorker } from "./fixtures/sandbox-worker.mjs";

SandboxWorker.wasm = true;
after(useSandboxWorker());

const RUNTIME = readFileSync(
  new URL("../src/assets/addon-formats/aidoku-runtime.js", import.meta.url),
  "utf8",
);

const aix = (files: Record<string, Uint8Array | string>) =>
  zipSync(
    Object.fromEntries(
      Object.entries(files).map(([k, v]) => [
        `Payload/${k}`,
        typeof v === "string" ? strToU8(v) : v,
      ]),
    ),
  );
const pack = (wasm = aidokuModule(), json: object = SOURCE_JSON, more = {}) =>
  openAix(aix({ "source.json": JSON.stringify(json), "main.wasm": wasm, ...more }));
const script = (wasm?: Uint8Array) =>
  composeAidoku(pack(wasm).source, { id: "ad-en.comics", name: "Comics" }, RUNTIME);

const chapter = (w: Writer, key: string, number: number) =>
  w
    .text(key)
    .byte(0)
    .byte(1)
    .f32(number)
    .byte(0)
    .byte(0)
    .byte(0)
    .byte(0)
    .byte(0)
    .byte(0)
    .bool(false);
function manga(w: Writer, key: string, title: string, chapters?: number[]): Writer {
  w.text(key).text(title).byte(1).text(`https://img.test/${key}.jpg`);
  w.byte(0).byte(1).texts(["An Author"]).byte(0).byte(0).byte(0);
  w.u32(1).u32(1).u32(0).u32(0).byte(0);
  return w.option(chapters, (x, all) => x.list(all, (y, n) => void chapter(y, `c${n}`, n)));
}
const searchPage = () =>
  new Writer()
    .list(["one", "two"], (w, key) => void manga(w, key, `Title ${key}`))
    .bool(false)
    .done();
const pageList = () =>
  new Writer()
    .list(
      [1, 2],
      (w, n) => void w.u32(0).text(`https://img.test/p${n}.png`).byte(0).byte(0).byte(0).byte(0),
    )
    .done();

const site: Web = (url) => {
  const body = url.endsWith("/search")
    ? searchPage()
    : url.endsWith("/update")
      ? manga(new Writer(), "one", "Title one", [2, 1.5]).done()
      : pageList();
  return { body: Buffer.from(body) };
};

test("a source list gives its sources, and leaves out rows it can't use", () => {
  const url = "https://list.test/repo/index.json";
  const rows = [
    {
      id: "a",
      name: "A",
      version: 4,
      iconURL: "icons/a.png",
      downloadURL: "sources/a.aix",
      languages: ["en", "ja"],
      contentRating: 2,
    },
    { id: "a", name: "Again", downloadURL: "sources/b.aix" },
    { id: "c", name: "Script", downloadURL: "javascript:alert(1)//.aix" },
    { id: "d", name: "No file" },
    null,
  ];
  const found = parseAidokuListing({ name: "List", sources: rows }, url);
  assert.deepEqual(
    found.map((e) => [e.id, e.version, e.codeUrl, e.icon, e.lang, e.nsfw]),
    [
      [
        "a",
        "4",
        "https://list.test/repo/sources/a.aix",
        "https://list.test/repo/icons/a.png",
        ["en", "ja"],
        true,
      ],
    ],
  );
  const old = parseAidokuListing(
    [{ id: "b", name: "B", file: "b-v1.aix", icon: "b.png", lang: "fr", version: 1 }],
    url,
  );
  assert.equal(old[0]!.codeUrl, "https://list.test/repo/sources/b-v1.aix");
  assert.deepEqual(old[0]!.lang, ["fr"]);
  for (const junk of [null, 1, "x", {}, { sources: "no" }, []])
    assert.deepEqual(parseAidokuListing(junk, url), []);
});

test("a source searches, lists chapters and gives pages, one answered request at a time", async () => {
  const box = inSandbox(script(), site);
  const found = await box.call("search", "title", 0);
  assert.deepEqual(
    found.map((m: any) => [m.id, m.title, m.cover, m.author, m.status]),
    [
      ["one", "Title one", "https://img.test/one.jpg", "An Author", "ongoing"],
      ["two", "Title two", "https://img.test/two.jpg", "An Author", "ongoing"],
    ],
  );
  const chapters = await box.call("chapters", "one");
  assert.deepEqual(
    chapters.map((c: any) => c.chapter),
    ["2", "1.5"],
  );
  const pages = await box.call("pageUrls", chapters[0].id);
  assert.deepEqual(
    pages.map((p: any) => p.url),
    ["https://img.test/p1.png", "https://img.test/p2.png"],
  );
  // Every call starts over once its request is answered, yet asks the website only once.
  assert.deepEqual(
    box.asked.map((a) => a.url),
    ["https://comic.test/search", "https://comic.test/update", "https://comic.test/pages"],
  );
});

test("a chapter opened from the library works without browsing to it first", async () => {
  const pages = await inSandbox(script(), site).call("pageUrls", "3:onec2");
  assert.equal(pages.length, 2);
});

test("an answer cut short at any point is refused, never half read", async () => {
  const whole = searchPage();
  for (let cut = 0; cut < whole.length; cut++)
    assert.throws(() => readMangaPage(new Reader(whole.subarray(0, cut))), PostcardError);
  const box = inSandbox(script(), () => ({ body: Buffer.from(whole.subarray(0, 40)) }));
  await assert.rejects(box.call("search", "title", 0));
  // The sandbox is still fine afterwards.
  await assert.rejects(box.call("search", "other", 0));
});

test("answers that lie about their size are refused before anything is set aside for them", () => {
  const huge = new Writer().u32(4_000_000_000).done();
  assert.throws(() => readPages(new Reader(huge)), PostcardError);
  assert.throws(() => new Reader(huge).text(), PostcardError);
  assert.throws(
    () => new Reader(Uint8Array.from([0xff, 0xff, 0xff, 0xff, 0xff, 1])).u32(),
    PostcardError,
  );
  assert.throws(() => new Reader(Uint8Array.from([7])).bool(), PostcardError);
  const key = new Writer()
    .list([["__proto__", "x"]], (w, [k, v]) => void w.text(k!).text(v!))
    .done();
  const map = new Reader(key).map();
  assert.equal(Object.getPrototypeOf(map), null);
  assert.equal(({} as any).x, undefined);
});

test("numbers and whole manga survive the trip there and back", () => {
  for (const n of [0, 1, -1, 127, 128, -2147483648, 2147483647])
    assert.equal(new Reader(new Writer().i32(n).done()).i32(), n);
  const m = readManga(new Reader(manga(new Writer(), "k", "T", [1]).done()));
  assert.equal(m.chapters!.length, 1);
  const again = readManga(new Reader(m.raw));
  assert.deepEqual([again.key, again.title, again.chapters], ["k", "T", undefined]);
});

test("a pointer outside the module's memory is an error, not a read", async () => {
  await assert.rejects(
    inSandbox(script(aidokuModule({ search: OUTSIDE })), site).call("search", "x", 0),
  );
});

test("a site that refuses is what the person is told about", async () => {
  const box = inSandbox(script(), () => ({
    status: 403,
    body: "no",
    headers: { "cf-mitigated": "challenge" },
  }));
  await assert.rejects(box.call("search", "x", 0), /comic\.test/);
  const down = inSandbox(script(), () => Promise.reject(new Error("connection lost")));
  await assert.rejects(down.call("search", "x", 0), /comic\.test/);
});

test("a source that never finishes is stopped, and the next call gets a fresh start", async () => {
  const worker = new PluginWorker(
    { id: "ad-loop", name: "Loop", source: "", config: {} } as never,
    {
      source: async () => script(aidokuModule({ search: FOREVER })),
      http: async (url) => {
        const { body } = (await site(url, {})) as { body: Buffer };
        return { status: 200, ok: true, headers: {}, body: body.toString("base64"), url } as never;
      },
    },
  );
  await worker.meta();
  await assert.rejects(worker.call("search", ["x", 0], 1_500), /timed out/);
  assert.equal(((await worker.call("chapters", ["one"], 20_000)) as unknown[]).length, 2);
  worker.dispose();
});

test("archives that are too large are refused before and while they unpack", () => {
  assert.throws(() => openAix(new Uint8Array(MAX_ARCHIVE + 1)), /more than Harbor allows/);
  const bomb = aix({
    "source.json": JSON.stringify(SOURCE_JSON),
    "main.wasm": new Uint8Array(40_000_000),
  });
  assert.ok(bomb.length < 100_000);
  assert.throws(() => openAix(bomb), /more than Harbor allows/);
  // The same file claiming to be tiny.
  const view = new DataView(bomb.buffer, bomb.byteOffset);
  for (let i = 0; i < bomb.length - 4; i++)
    if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 10, true);
  assert.throws(() => openAix(bomb), /more than Harbor allows/);
});

test("damaged archives and other files are refused", () => {
  const good = aix({ "source.json": JSON.stringify(SOURCE_JSON), "main.wasm": aidokuModule() });
  for (let cut = 0; cut < good.length; cut += 37)
    assert.throws(() => openAix(good.subarray(0, cut)));
  assert.throws(() => openAix(strToU8("<html>not found</html>".repeat(20))));
  assert.throws(() => openAix(aix({ "source.json": "{", "main.wasm": aidokuModule() })));
  assert.throws(() => pack(strToU8("not a program")));
});

test("sources that can't work here are named and refused in a sentence", () => {
  const noExports = Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);
  assert.match(pack(noExports).problem!, /^Comics .*older version/);
  assert.match(pack(aidokuModule({}, ["js", "webview_create"])).problem!, /^Comics .*browser/);
  assert.match(
    pack(aidokuModule(), { ...SOURCE_JSON, config: { requiresAuth: true } }).problem!,
    /^Comics /,
  );
  assert.equal(pack().problem, null);
});

test("settings start at the source's own values and follow the person's choice", () => {
  const settings = [
    {
      type: "group",
      items: [
        { type: "switch", key: "saver", title: "Data saver", default: true },
        {
          type: "select",
          key: "quality",
          title: "Quality",
          values: ["hi", "lo"],
          titles: ["High", "Low"],
          default: "lo",
        },
      ],
    },
  ];
  const { source } = pack(aidokuModule(), SOURCE_JSON, {
    "settings.json": JSON.stringify(settings),
  });
  assert.deepEqual(
    aidokuFields(source).map((f) => [f.key, f.type, f.defaultValue]),
    [
      ["languages", "select", "en"],
      ["saver", "toggle", true],
      ["quality", "select", "lo"],
    ],
  );
  assert.deepEqual(aidokuSettings(source).saver, { kind: "bool", value: true });
  const chosen = aidokuSettings(source, { saver: false, languages: "fr", quality: "hi" });
  assert.deepEqual(chosen.saver, { kind: "bool", value: false });
  assert.deepEqual(chosen.languages, { kind: "list", value: ["fr"] });
  assert.deepEqual(chosen.quality, { kind: "text", value: "hi" });
});
