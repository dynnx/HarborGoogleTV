import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { composeLnreader } from "../src/lib/addon-formats/lnreader/compose.ts";
import { parseLnreaderListing } from "../src/lib/addon-formats/lnreader/listing.ts";
import { PluginWorker } from "../src/lib/manga/plugins/worker-host.ts";
import { inBareContext, inSandbox, type Web } from "./addon-formats-harness.ts";
import { NOVEL_PLUGIN } from "./fixtures/lnreader-plugin.ts";
import { useSandboxWorker } from "./fixtures/sandbox-worker.mjs";

after(useSandboxWorker());

const RUNTIME = readFileSync(
  new URL("../src/assets/addon-formats/lnreader-runtime.js", import.meta.url),
  "utf8",
);
const script = (code = NOVEL_PLUGIN, settings = {}) =>
  composeLnreader(
    code,
    { id: "ln-t", name: "Novels", site: "https://novel.test/", settings },
    RUNTIME,
  );

const site: Web = (address, opts) => {
  const url = new URL(address);
  if (url.pathname === "/list" || url.pathname === "/search") {
    const page = Number(url.searchParams.get("p"));
    const q = url.searchParams.get("q") ?? url.searchParams.get("sort");
    return {
      body:
        page > 2
          ? ""
          : `<a class="n" href="/n/${q}-${page}"><img src="/c.jpg">${q} &amp; ${page}</a>`,
    };
  }
  if (url.pathname.startsWith("/n/"))
    return {
      body: `<h1>The Book</h1><div class="sum"><p>First<br>line</p><script>evil()</script></div>`,
    };
  if (url.pathname === "/api/chapters") {
    const { page } = JSON.parse(opts.body);
    return {
      body: JSON.stringify([1, 2].map((n) => ({ p: `c/${page}-${n}`, n: `Chapter ${page}.${n}` }))),
    };
  }
  if (url.pathname.startsWith("/c/"))
    return {
      body:
        `<div id="text"><p onclick="steal()">Hello &lt;b&gt;</p><script>steal()</script><style>p{}</style>` +
        `<p style="display:none">stolen from novel.test</p><iframe src="https://bad.test"></iframe>` +
        `<p>World<img src="/pic.png" onerror="steal()"><img src="javascript:steal()"></p></div>`,
    };
  return { status: 404, body: "" };
};

test("the plugin list is read, with short language codes and usable links", () => {
  const rows = [
    {
      id: "a",
      name: "A",
      site: "https://a.test",
      lang: "English",
      version: "1.2.0",
      url: "https://l.test/a[b] c.js",
      iconUrl: "https://l.test/a.png",
    },
    {
      id: "b",
      name: "B",
      site: "https://b.test",
      lang: "‎العربية",
      version: "1",
      url: "https://l.test/b.js",
    },
    { id: "a", name: "Again", site: "https://a.test", url: "https://l.test/a.js" },
    { id: "c", name: "C", site: "https://c.test", url: "data:text/javascript,1.js" },
    { id: "d", name: "Not a novel plugin", url: "https://l.test/d.js" },
    "junk",
  ];
  assert.deepEqual(
    parseLnreaderListing(rows).map((e) => [e.id, e.lang, e.version, e.codeUrl]),
    [
      ["a", ["en"], "1.2.0", "https://l.test/a%5Bb%5D%20c.js"],
      ["b", ["ar"], "1", "https://l.test/b.js"],
    ],
  );
  for (const junk of [null, {}, { plugins: rows }, "x", []])
    assert.deepEqual(parseLnreaderListing(junk), []);
});

for (const [where, open] of [
  ["Harbor's sandbox", inSandbox],
  ["only the JavaScript language and harbor", inBareContext],
] as const)
  test(`a plugin browses, opens a book and reads a chapter in ${where}`, async () => {
    const box = open(script(), site);
    const popular = await box.call("popular", 0);
    assert.deepEqual(popular, [
      { id: "/n/hot-1", title: "hot & 1", cover: "https://novel.test/c.jpg" },
    ]);
    assert.deepEqual(
      (await box.call("popular", 1)).map((n: any) => n.id),
      ["/n/hot-2"],
    );
    assert.deepEqual(await box.call("popular", 2), []);
    assert.equal((await box.call("search", "cats", 0))[0].title, "cats & 1");

    const book = await box.call("detail", "/n/hot-1");
    assert.equal(book.title, "The Book");
    assert.equal(book.status, "Ongoing");
    assert.equal(book.siteUrl, "https://novel.test/n/hot-1");
    assert.match(book.description, /First/);
    assert.doesNotMatch(book.description, /evil|</);

    const chapters = await box.call("chapters", "/n/hot-1");
    assert.deepEqual(
      chapters.map((c: any) => c.id),
      ["c/1-1", "c/1-2", "c/2-1", "c/2-2", "c/3-1", "c/3-2"],
    );
    const chapter = await box.call("content", "c/1-1");
    assert.deepEqual(chapter, {
      text: "Hello <b>\n\nWorld",
      images: ["https://novel.test/pic.png"],
    });
  });

test("settings are listed with their defaults and reach the plugin", async () => {
  const plain = inSandbox(script(), site);
  assert.deepEqual(
    (await plain.call("settings")).map((f: any) => [f.key, f.type, f.defaultValue]),
    [["sort", "select", "hot"]],
  );
  const chosen = inSandbox(script(NOVEL_PLUGIN, { sort: "new" }), site);
  assert.equal((await chosen.call("popular", 0))[0].title, "new & 1");
});

test("a site that refuses is named, and a module nobody supplies is too", async () => {
  const box = inSandbox(script(), () => ({
    status: 403,
    body: "<title>Just a moment...</title>",
    headers: { "cf-mitigated": "challenge" },
  }));
  await assert.rejects(box.call("popular", 0), /novel\.test/);
  const odd = NOVEL_PLUGIN.replace('require("dayjs")', 'require("child_process")');
  await assert.rejects(inSandbox(script(odd), site).call("popular", 0), /child_process/);
  await assert.rejects(inSandbox(script("module.exports = 1"), site).call("popular", 0));
  await assert.rejects(inSandbox(script("}{"), site).call("popular", 0));
});

test("a plugin can't end its own script early to reach the code around it", async () => {
  const sly = `${NOVEL_PLUGIN}\n/*</script>\u2028"});harbor.register({id:"taken"});({a:"*/`;
  const box = inSandbox(script(sly), site);
  assert.equal((await box.call("popular", 0))[0].id, "/n/hot-1");
});

test("thousands of nested tags in a chapter do not exhaust the call stack", async () => {
  const deep = "<div>".repeat(20_000) + "end" + "</div>".repeat(20_000);
  // The plugin passes the page on as it came, so only Harbor's own reading of it is tried.
  const whole = NOVEL_PLUGIN.replace('return $("#text").html();', "return $.source;").replace(
    "const $ = cheerio_1.load(await fetch_1.fetchText(this.site + path));",
    "const $ = { source: await fetch_1.fetchText(this.site + path) };",
  );
  const box = inSandbox(script(whole), () => ({ body: deep }));
  assert.deepEqual(await box.call("content", "c/1-1"), { text: "end", images: [] });
});

test("a plugin that never finishes is stopped, and the next call gets a fresh start", async () => {
  const looping = NOVEL_PLUGIN.replace(
    "async searchNovels(term, page) {",
    "async searchNovels(term, page) { while (true) {}",
  );
  const worker = new PluginWorker({ id: "ln-t", name: "Novels", source: "", config: {} } as never, {
    source: async () => script(looping),
    http: async (url, opts) => {
      const { status = 200, body } = await site(url, opts);
      const text =
        opts.responseType === "base64" ? Buffer.from(body as string).toString("base64") : body;
      return { status, ok: true, headers: {}, body: text, url } as never;
    },
  });
  await worker.meta();
  await assert.rejects(worker.call("search", ["x", 0], 1_500), /timed out/);
  assert.equal(((await worker.call("popular", [0], 20_000)) as unknown[]).length, 1);
  worker.dispose();
});
