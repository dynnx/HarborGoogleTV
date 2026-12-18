import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { buildAddonFormats } from "../scripts/build-addon-formats.mjs";
import { NOVEL_PLUGIN } from "./fixtures/lnreader-plugin.ts";
import { bareContext, FRIEREN, inBareContext, MATRIX } from "./addon-formats-harness.ts";

const bundle: string = await buildAddonFormats();

/** The bundle in a context with nothing but the language. */
function load(): any {
  const context = bareContext();
  for (const name of ["URL", "fetch", "process", "require", "setTimeout", "atob", "document"])
    assert.equal(vm.runInContext(`typeof ${name}`, context), "undefined", name);
  vm.runInContext(bundle, context);
  return vm.runInContext("HarborFormats", context);
}
const formats = load();

test("the bundle loads in a bare context and knows its formats", () => {
  assert.deepEqual(
    [...formats.formats],
    ["seanime-stream", "seanime-torrent", "sora", "nuvio", "mangayomi", "lnreader", "harbor-ebook"],
  );
  assert.throws(() => formats.compose("nope", "", "{}"), /unknown format/);
  assert.equal(formats.detect("<html>", "https://x.test/"), "");
  assert.equal(formats.detect("{}", "https://x.test/"), "");
  assert.equal(
    formats.linkTarget("sora://module?url=https%3A%2F%2Fx.test%2Fa.json"),
    "https://x.test/a.json",
  );
  assert.equal(formats.linkTarget("https://x.test/"), "");
});

test("every kind of list is told apart", () => {
  const url = "https://x.test/list.json";
  const seanime = (type: string) => ({
    id: type,
    name: type,
    type,
    language: "typescript",
    manifestURI: url,
    payloadURI: "a.ts",
  });
  const sora = { sourceName: "S", scriptUrl: "s.js", type: "movies", baseUrl: "https://s.test" };
  const nuvio = {
    name: "N",
    scrapers: [
      { id: "n", name: "N", filename: "n.js", version: "1.0.0", supportedTypes: ["movie"] },
    ],
  };
  const yomi = [
    {
      name: "M",
      id: 1,
      lang: "en",
      baseUrl: "https://m.test",
      sourceCodeUrl: "https://x.test/m.js",
      sourceCodeLanguage: 1,
      itemType: 0,
      version: "0.1.0",
    },
  ];
  const novels = [
    {
      id: "n",
      name: "N",
      site: "https://n.test",
      lang: "English",
      version: "1.0.0",
      url: "https://x.test/n.js",
      iconUrl: "https://x.test/n.png",
    },
  ];
  const both = [seanime("onlinestream-provider"), seanime("anime-torrent-provider")];
  assert.equal(formats.detect(JSON.stringify(both), url), "seanime-stream,seanime-torrent");
  assert.equal(formats.detect("﻿" + JSON.stringify(sora), url), "sora");
  assert.equal(formats.detect(JSON.stringify(nuvio), url), "nuvio");
  assert.equal(formats.detect(JSON.stringify(yomi), url), "mangayomi");
  assert.equal(formats.detect(JSON.stringify(novels), url), "lnreader");
  assert.equal(
    JSON.parse(formats.parseListing("sora", JSON.stringify(sora), url))[0].codeUrl,
    "https://x.test/s.js",
  );
  assert.equal(
    JSON.parse(formats.parseListing("nuvio", JSON.stringify(nuvio), url))[0].codeUrl,
    "https://x.test/n.js",
  );
});

const STREAMER = `class Provider {
  getSettings(): Settings { return { episodeServers: ["s"], supportsDub: false } }
  async search(o: SearchOptions): Promise<SearchResult[]> {
    const $ = LoadDoc(await (await fetch(new URL("/s?q=" + o.query, "https://a.test").href)).text());
    return $("a").map((_, e) => ({ id: e.attr("href")!, title: e.text(), url: "", subOrDub: "sub" }));
  }
  async findEpisodes(id: string) { return [{ id, number: 5, url: "" }]; }
  async findEpisodeServer(e: any, s: string) {
    await new Promise(r => setTimeout(r, 5));
    return { server: s, headers: {}, videoSources: [{ url: "https://v.test" + e.id + btoa("é".length + ""), type: "mp4", quality: "720p", subtitles: [] }] };
  }
}`;
const TORRENT = `class Provider {
  getSettings() { return { canSmartSearch: false, smartSearchFilters: [] } }
  async search(o) { return [{ name: "[G] Sousou no Frieren - 05 [1080p]", infoHash: "a".repeat(40), seeders: 3, size: 9, episodeNumber: 5 }] }
}`;
const SORA = `async function searchResults(q) { const r = await fetchv2("https://s.test/q"); return JSON.stringify((await r.json()).map(t => ({ title: t, href: "https://s.test/m" }))); }
async function extractDetails() { return JSON.stringify([{ airdate: "1999" }]); }
async function extractEpisodes(u) { return JSON.stringify([{ href: u, number: 1 }]); }
async function extractStreamUrl(u) { return "https://v.test/m.m3u8?" + new URLSearchParams({ a: "b c" }); }`;

for (const sleep of [true, false]) {
  test(`composed stream plugins run with harbor alone, ${sleep ? "with" : "without"} a timer`, async () => {
    const ts = formats.compose(
      "seanime-stream",
      STREAMER,
      JSON.stringify({ id: "a", name: "A", codeLanguage: "typescript" }),
    );
    const a = inBareContext(ts, () => ({ body: '<a href="/f">Sousou no Frieren</a>' }), { sleep });
    const [video] = await a.call("streams", FRIEREN);
    assert.equal(video.url, "https://v.test/fMQ==");
    assert.equal(video.quality, "720p");

    const b = inBareContext(
      formats.compose("seanime-torrent", TORRENT, '{"id":"b","name":"B"}'),
      () => ({ body: "" }),
      { sleep },
    );
    assert.equal((await b.call("streams", FRIEREN))[0].infoHash, "a".repeat(40));

    const meta = JSON.stringify({
      id: "c",
      name: "C",
      module: { type: "movies", asyncJS: true, baseUrl: "https://s.test" },
    });
    const c = inBareContext(
      formats.compose("sora", SORA, meta),
      () => ({ body: '["The Matrix"]' }),
      { sleep },
    );
    assert.equal((await c.call("streams", MATRIX))[0].url, "https://v.test/m.m3u8?a=b+c");
  });
}

test("the Nuvio and Mangayomi composers work from the bundle too", async () => {
  const nuvio = `async function getStreams(id, type) {
    const r = await fetch("https://n.test/" + type + "/" + id); const j = await r.json();
    return [{ name: "N", title: "T", url: j.url, quality: "1080p" }];
  }
  module.exports = { getStreams };`;
  const n = inBareContext(formats.compose("nuvio", nuvio, '{"id":"n","name":"N"}'), (url) => ({
    body: JSON.stringify({ url: url.replace("n.test", "v.test") }),
  }));
  assert.equal((await n.call("streams", MATRIX))[0].url, "https://v.test/movie/603");

  const yomi = `class DefaultExtension extends MProvider {
    async search(q) { const r = await new Client().get(this.source.baseUrl + "/s?q=" + q); const d = new Document(r.body);
      return { list: d.select("a").map(e => ({ name: e.text, link: e.attr("href"), imageUrl: "" })), hasNextPage: false }; }
    async getPageList(u) { return [this.source.baseUrl + u + "/1.jpg"]; }
  }`;
  const meta = {
    id: "m",
    name: "M",
    lang: "en",
    baseUrl: "https://m.test",
    apiUrl: "",
    version: "1",
  };
  const m = inBareContext(formats.compose("mangayomi", yomi, JSON.stringify(meta)), () => ({
    body: '<a href="/x">X</a>',
  }));
  const [item] = await m.call("search", "x", 0);
  assert.deepEqual([item.id, item.title], ["/x", "X"]);
  assert.equal((await m.call("pageUrls", "/x"))[0].url, "https://m.test/x/1.jpg");
});

test("an LNReader plugin runs from the bundle, with the site its list gave", async () => {
  const plugin = NOVEL_PLUGIN.replace(
    "exports.default = new Novels();",
    `
    Novels.prototype.resolveUrl = undefined;
    exports.default = new Novels();
    exports.default.imageRequestInit = { method: "POST", headers: { Referer: "https://novel.test/", Host: "a", "x-harbor-a": "b" } };`,
  );
  const meta = { id: "n", name: "N", description: "https://novel.test/" };
  const n = inBareContext(formats.compose("lnreader", plugin, JSON.stringify(meta)), (url) => ({
    body: url.includes("/c/")
      ? '<div id="text"><p>Hi</p><img src="/p.png"></div>'
      : '<a class="n" href="/n/1"><img src="/c.jpg">One</a>',
  }));
  assert.equal((await n.call("popular", 0))[0].title, "One");
  assert.deepEqual(await n.call("content", "c/1"), {
    text: "Hi",
    images: ["https://novel.test/p.png"],
    imageHeaders: { referer: "https://novel.test/" },
  });
});

test("a time limit works in a bare context when there is a timer", async () => {
  const meta = JSON.stringify({
    id: "c",
    name: "C",
    module: { type: "movies", asyncJS: true, baseUrl: "https://s.test" },
  });
  const box = inBareContext(formats.compose("sora", SORA, meta), () => new Promise(() => {}));
  await assert.rejects(box.call("streams", { ...MATRIX, budgetMs: 1000 }), /timed out/);
});

test("the README names what the bundle offers", () => {
  const readme = readFileSync(
    new URL("../src/lib/addon-formats/README.md", import.meta.url),
    "utf8",
  );
  for (const name of Object.keys(formats))
    assert.ok(readme.includes(`HarborFormats.${name}`), name);
  for (const name of formats.formats) assert.ok(readme.includes(`\`${name}\``), name);
});
