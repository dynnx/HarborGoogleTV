import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { composeHarborEbook } from "../src/lib/addon-formats/harbor-ebook/compose.ts";
import { parseHarborEbookListing } from "../src/lib/addon-formats/harbor-ebook/listing.ts";
import { compose, detect, parseListing } from "../src/lib/addon-formats/bundle.ts";
import { runnable } from "../src/lib/addon-formats/shared/runnable.ts";
import { inBareContext, inSandbox, type Web } from "./addon-formats-harness.ts";

const RUNTIME = readFileSync(
  new URL("../src/assets/addon-formats/harbor-ebook-runtime.js", import.meta.url),
  "utf8",
);
const script = (code: string, settings: Record<string, unknown> = {}) =>
  composeHarborEbook(code, { id: "books-t", name: "Test Books", settings }, RUNTIME);

/** Runs the way the iPhone and Apple TV run it: `runnable` in a bare context. */
const onPhone = (code: string, web: Web = () => ({ body: "" }), settings = {}) =>
  inBareContext(runnable(script(code, settings)), web);

const SMALL = String.raw`
harbor.register({
  id: "small",
  name: "Small",
  async search(query, offset) {
    if (offset > 0) return [];
    const found = await harbor.http("https://books.test/find?q=" + encodeURIComponent(query), { responseType: "json" });
    return found.map((b) => ({ id: b.key, title: b.name, authors: b.by, cover: b.img, tags: [{ name: "Classic" }] }));
  },
  async content(id) {
    return { html: "<h1>" + id + "</h1><p>One &amp; two<br>three</p><script>x()</script><img src='/p.png'><p>Four&nbsp;five\nsix</p><pre>a\n  b</pre>", url: "https://books.test/read/" };
  },
});`;

const web: Web = (url) => {
  if (url.startsWith("https://books.test/find"))
    return {
      body: JSON.stringify([
        { key: 7, name: " Dracula ", by: ["Bram Stoker"], img: "https://books.test/c.jpg" },
        { key: 8, name: "" },
        { key: 7, name: "Again" },
      ]),
    };
  return { status: 404, body: "" };
};

test("a repo of Harbor book extensions is read into entries", () => {
  const url = "https://example.test/repo/index.json";
  const entries = parseHarborEbookListing(
    {
      type: "ebook",
      name: "Mine",
      plugins: [
        { id: "a", name: "A", version: "1.2.0", entry: "a.js", lang: "EN", site: "https://a.test" },
        { id: "b", name: "B", entry: "https://cdn.test/b.js", nsfw: true, icon: "b.png" },
        { id: "c", name: "C" },
        { id: "d", name: "D", entry: "d.js", format: "lnreader" },
      ],
    },
    url,
  );
  assert.deepEqual(
    entries.map((e) => [
      e.format,
      e.id,
      e.version,
      e.codeUrl,
      e.lang[0],
      e.nsfw,
      e.description,
      e.icon,
    ]),
    [
      [
        "harbor-ebook",
        "a",
        "1.2.0",
        "https://example.test/repo/a.js",
        "en",
        false,
        "https://a.test",
        undefined,
      ],
      [
        "harbor-ebook",
        "b",
        "0",
        "https://cdn.test/b.js",
        "en",
        true,
        undefined,
        "https://example.test/repo/b.png",
      ],
    ],
  );
  assert.deepEqual(
    parseHarborEbookListing(
      { type: "manga", plugins: [{ id: "a", name: "A", entry: "a.js" }] },
      url,
    ),
    [],
  );
  assert.deepEqual(parseHarborEbookListing([{ id: "a" }], url), []);
});

test("the bundle detects a book repo and composes its extensions", () => {
  const text = JSON.stringify({
    type: "books",
    extensions: [{ id: "x", name: "X", entry: "x.js" }],
  });
  assert.equal(detect(text, "https://h.test/index.json"), "harbor-ebook");
  assert.equal(
    JSON.parse(parseListing("harbor-ebook", text, "https://h.test/index.json"))[0].codeUrl,
    "https://h.test/x.js",
  );
  const composed = compose("harbor-ebook", SMALL, JSON.stringify({ id: "x", name: "X" }));
  const run = inBareContext(composed, web);
  assert.equal(run.plugin().id, "x");
});

test("a source with only search and content gets every method, with answers read one way", async () => {
  const run = onPhone(SMALL, web);
  assert.equal(run.plugin().id, "books-t");
  assert.equal(run.plugin().name, "Test Books");
  assert.equal(typeof run.plugin().tags, "undefined");
  assert.deepEqual(await run.call("popular", 0), []);
  assert.deepEqual(await run.call("settings"), []);
  const found = await run.call("search", "dracula", 0);
  assert.deepEqual(found, [
    {
      id: "7",
      title: "Dracula",
      authors: ["Bram Stoker"],
      author: "Bram Stoker",
      cover: "https://books.test/c.jpg",
      genres: ["Classic"],
    },
  ]);
  assert.equal(run.asked[0].url, "https://books.test/find?q=dracula");
  assert.equal((await run.call("detail", "7")).title, "Dracula");
  assert.deepEqual(await run.call("chapters", "7"), [
    { id: "7", title: "Dracula", chapter: "1", position: 0 },
  ]);
  assert.deepEqual(await run.call("content", "7"), {
    text: "7\n\nOne & two\nthree\n\nFour five six\n\na\nb",
    images: ["https://books.test/p.png"],
    imageHeaders: {},
  });
});

test("settings have defaults, saved values win, and detail is merged over what search found", async () => {
  const code = String.raw`
  harbor.register({
    id: "s", name: "S",
    settings() {
      return [
        { key: "server", label: "Server", type: "text", defaultValue: "https://lib.test" },
        { key: "big", label: "Big", type: "toggle", defaultValue: false },
        { key: "sort", label: "Sort", type: "select", options: ["new", { value: "old", label: "Oldest" }], defaultValue: "new" },
      ];
    },
    async popular() { return [{ id: "1", title: harbor.setting("server") + "|" + harbor.setting("big") + "|" + harbor.settings().sort, author: "A" }]; },
    async detail(id) { return { title: "", description: "About " + id, year: "1897" }; },
    async content() { return "  plain text  "; },
  });`;
  const plain = onPhone(code);
  assert.equal((await plain.call("popular", 0))[0].title, "https://lib.test|false|new");
  const fields = await plain.call("settings");
  assert.deepEqual(fields[2].options, [
    { value: "new", label: "new" },
    { value: "old", label: "Oldest" },
  ]);
  const set = onPhone(code, undefined, { server: "https://mine.test", big: true });
  assert.equal((await set.call("popular", 0))[0].title, "https://mine.test|true|new");
  assert.deepEqual(await set.call("detail", "1"), {
    id: "1",
    title: "https://mine.test|true|new",
    author: "A",
    authors: ["A"],
    description: "About 1",
    year: 1897,
  });
  assert.deepEqual(await set.call("content", "c"), {
    text: "plain text",
    images: [],
    imageHeaders: {},
  });
});

test("chapters come flat and in reading order", async () => {
  const code = String.raw`
  harbor.register({
    id: "c", name: "C",
    async search() { return []; },
    async chapters(id) {
      if (id === "nested") return [
        { volume: "2", volumeTitle: "Two", chapters: [{ id: "c3", chapter: 3, position: 2 }] },
        { volume: "1", chapters: [{ id: "c2", chapter: "2", position: 1 }, { id: "c1", title: "Start", position: 0 }] },
      ];
      if (id === "numbers") return [{ id: "b", chapter: "10" }, { id: "a", chapter: "2" }, { id: "a", chapter: "2" }];
      return [{ id: "z", title: "Prologue" }, { id: "y", chapter: "1" }];
    },
    async content() { return { text: "" }; },
  });`;
  const run = onPhone(code);
  assert.deepEqual(
    (await run.call("chapters", "nested")).map((c: any) => [c.id, c.volume, c.volumeTitle ?? null]),
    [
      ["c1", "1", null],
      ["c2", "1", null],
      ["c3", "2", "Two"],
    ],
  );
  assert.deepEqual(
    (await run.call("chapters", "numbers")).map((c: any) => c.id),
    ["a", "b"],
  );
  assert.deepEqual(
    (await run.call("chapters", "mixed")).map((c: any) => c.id),
    ["z", "y"],
  );
  await assert.rejects(run.call("content", "z"), /sent nothing/);
});

test("an extension that never registers, or can't read books, is refused when it starts", () => {
  assert.throws(() => onPhone("var x = 1;"), /never called harbor.register/);
  assert.throws(
    () => onPhone('harbor.register({ id: "n", name: "N", async content() {} });'),
    /search or a popular/,
  );
  assert.throws(
    () => onPhone('harbor.register({ id: "n", name: "N", async search() { return []; } });'),
    /content method/,
  );
  // The browser's own network objects stay out of reach.
  const run = onPhone(String.raw`harbor.register({ id: "h", name: "H",
    async search() { return [{ id: typeof fetch + typeof self + typeof globalThis, title: typeof harbor.http }]; },
    async content() { return "x"; } });`);
  return run
    .call("search", "q", 0)
    .then((found) =>
      assert.deepEqual(found[0].id + found[0].title, "undefinedundefinedundefinedfunction"),
    );
});

test("the Mac's worker runs the same composed extension", async () => {
  const run = inSandbox(script(SMALL), web);
  const ready = await run.started;
  assert.equal(ready.type, "ready");
  assert.deepEqual([...ready.meta.methods].sort(), [
    "chapters",
    "content",
    "detail",
    "popular",
    "search",
    "settings",
  ]);
  assert.equal((await run.call("search", "dracula", 0))[0].author, "Bram Stoker");
  assert.deepEqual((await run.call("content", "7")).images, ["https://books.test/p.png"]);
});
