import assert from "node:assert/strict";
import { after, test } from "node:test";
import vm from "node:vm";
import {
  compose,
  type SiteAnswer,
  type SiteDetails,
  type SitePage,
} from "../src/lib/addon-formats/grayjay/index.ts";
import type { SiteFetch } from "../src/lib/video-sites/http.ts";
import { SiteError, SiteRunner } from "../src/lib/video-sites/site-runner.ts";
import { useSandboxWorker } from "./fixtures/sandbox-worker.mjs";

after(useSandboxWorker());

// A plugin written for this test, in the way published ones are: HTTP answers are used at once.
const PLUGIN = `
let settings = {}, config = {}, starts = 0;
const id = (v) => new PlatformID("Test", String(v), config.id);
const video = (v) => new PlatformVideo({
  id: id(v.id), name: v.name, url: "https://api.example/watch/" + v.id,
  thumbnails: new Thumbnails([new Thumbnail("https://img.example/" + v.id, 480)]),
  author: new PlatformAuthorLink(id("c"), "Maker", "https://api.example/c/1", ""),
  uploadDate: 1700000000, duration: 61, viewCount: 5, isLive: false,
});
class Feed extends VideoPager {
  constructor(page) {
    const got = JSON.parse(http.GET("https://api.example/feed?p=" + page + "&r=" + Math.random(), {}).body);
    super(got.items.map(video), got.more, { page });
  }
  nextPage() { return new Feed(this.context.page + 1); }
}
source.enable = function (conf, set, saved) { config = conf; settings = set; starts++; };
source.saveState = function () { return "kept"; };
source.getHome = () => new Feed(1);
source.search = function (query) {
  const answers = http.batch()
    .GET("https://api.example/s/" + query + "/a", {}, false)
    .GET("https://api.example/s/" + query + "/b", {}, false)
    .execute();
  const extra = http.POST("https://api.example/after", answers.map((a) => a.body).join("+"), {}).body;
  return new VideoPager(answers.map((a) => video({ id: a.body, name: extra })), false, {});
};
source.isContentDetailsUrl = (u) => u.includes("/watch/");
source.getContentDetails = function (url) {
  if (url.endsWith("gone")) throw new UnavailableException("Taken down");
  if (url.endsWith("login")) throw new ScriptLoginRequiredException("Sign in");
  if (url.endsWith("loop")) while (true) {}
  if (url.endsWith("outside")) return http.GET("https://evil.net/", {});
  const page = domParser.parseFromString(http.GET(url, {}).body);
  return new PlatformVideoDetails({
    id: id(1), name: page.querySelector("h1").textContent, url, description: settings.hd ? "hd" : "sd",
    thumbnails: new Thumbnails([]), author: new PlatformAuthorLink(id("c"), "Maker", "https://api.example/c/1"),
    video: new UnMuxVideoSourceDescriptor(
      [new VideoUrlSource({ name: "1080", url: "https://v.example/v.mp4", width: 1920, height: 1080, container: "video/mp4", codec: "avc1", duration: 61, bitrate: 1 })],
      [new AudioUrlSource({ name: "a", url: "https://v.example/a.m4a", container: "audio/mp4", codec: "mp4a", duration: 61, bitrate: 1, language: "en" })]
    ),
    subtitles: [{ name: "English", format: "text/vtt", language: "en", getSubtitles: () => http.GET("https://api.example/en.vtt", {}).body }],
    rating: new RatingLikes(7),
  });
};
source.getChannel = () => typeof fetch + typeof XMLHttpRequest + typeof process + typeof require;
`;

const bodies: Record<string, (body?: string) => string> = {
  "https://api.example/s/cats/a": () => "A",
  "https://api.example/s/cats/b": () => "B",
  "https://api.example/s/marked/a": () => "X",
  "https://api.example/s/marked/b": () => "Y",
  "https://api.example/after": (body) =>
    body === "X+Y"
      ? '&lt;em class="keyword"&gt;Cats&lt;/em&gt; &amp; <em>dogs</em> I <3'
      : `after ${body}`,
  "https://api.example/watch/1": () => "<html><body><h1>Title</h1></body></html>",
  "https://api.example/en.vtt": () => "WEBVTT",
};

function start(settings: Record<string, string> = { hd: "true" }) {
  const asked: string[] = [];
  let state = "";
  const net: SiteFetch = async ({ url, body }) => {
    asked.push(url);
    const page = /\/feed\?p=(\d)/.exec(url)?.[1];
    const text = page
      ? JSON.stringify({ items: [{ id: page, name: `Video ${page}` }], more: page !== "3" })
      : bodies[url]?.(body);
    if (text === undefined) throw new Error("offline");
    return { status: 200, headers: {}, bodyBase64: Buffer.from(text).toString("base64") };
  };
  const runner = new SiteRunner(
    {
      id: "t",
      name: "Test",
      config: { id: "t", name: "Test", settings: [{ variable: "hd", type: "Boolean", default: "false" }] },
      allowUrls: ["api.example"],
      script: PLUGIN,
      settings,
      savedState: null,
    },
    net,
    { onState: (s) => (state = s) },
  );
  return { runner, asked, state: () => state };
}

const fails = (type: string, message = /./) => (error: unknown) =>
  error instanceof SiteError && error.type === type && message.test(error.message);

test("home pages follow each other, and each address is fetched once", async () => {
  const { runner, asked, state } = start();
  const names: string[] = [];
  let page = await runner.call<SitePage>("home");
  for (;;) {
    names.push(...page.items.map((item) => item.name));
    if (!page.more) break;
    page = await runner.call<SitePage>("next", { pager: page.pager });
  }
  assert.deepEqual(names, ["Video 1", "Video 2", "Video 3"]);
  assert.equal(asked.length, 3, "random numbers in an address stay the same when a call runs again");
  assert.equal(state(), "kept");
  assert.equal(page.pager, "");
  runner.dispose();
});

test("a title that marks the searched word reads as plain words", async () => {
  const { runner } = start();
  const page = await runner.call<SitePage>("search", { query: "marked" });
  assert.equal((page.items[0] as { name: string }).name, "Cats & dogs I <3");
  runner.dispose();
});

test("a batch and the request that depends on it both answer", async () => {
  const { runner, asked } = start();
  const page = await runner.call<SitePage>("search", { query: "cats" });
  assert.deepEqual(
    page.items.map((item) => [item.url.split("/").at(-1), item.name]),
    [
      ["A", "after A+B"],
      ["B", "after A+B"],
    ],
  );
  assert.equal(asked.length, 3);
  runner.dispose();
});

test("details carry settings, streams, sound and subtitles", async () => {
  const { runner } = start();
  const got = await runner.call<SiteDetails>("details", { url: "https://api.example/watch/1" });
  assert.equal(got.name, "Title");
  assert.equal(got.description, "hd");
  assert.deepEqual([got.streams[0].kind, got.streams[0].height], ["video", 1080]);
  assert.equal(got.audio[0].url, "https://v.example/a.m4a");
  assert.equal(got.rating?.likes, 7);
  assert.equal(got.subtitles[0].inside, true);
  assert.equal(await runner.call("subtitle", { session: got.session, index: 0 }), "WEBVTT");
  runner.dispose();
});

test("what a plugin throws keeps its kind", async () => {
  const { runner } = start();
  const details = (end: string) => runner.call("details", { url: `https://api.example/watch/${end}` });
  await assert.rejects(details("gone"), fails("UnavailableException", /Taken down/));
  await assert.rejects(details("login"), fails("ScriptLoginRequiredException"));
  await assert.rejects(runner.call("playlist", { url: "x" }), fails("NotSupported"));
  await assert.rejects(runner.call("next", { pager: "old" }), fails("Expired"));
  runner.dispose();
});

test("an address that was not listed is never asked", async () => {
  const { runner, asked } = start();
  await assert.rejects(
    runner.call("details", { url: "https://api.example/watch/outside" }),
    fails("ScriptImplementationException", /not-allowed/),
  );
  assert.deepEqual(asked, []);
  runner.dispose();
});

test("a loop that never ends is stopped, and the next call works", async () => {
  const { runner } = start();
  await runner.call("info");
  await assert.rejects(
    runner.call("details", { url: "https://api.example/watch/loop" }, { timeoutMs: 1500 }),
    fails("TooSlow"),
  );
  const page = await runner.call<SitePage>("home");
  assert.equal(page.items[0].name, "Video 1");
  runner.dispose();
});

test("a host that answers at once needs only `harbor` and runs a call once", async () => {
  const context = vm.createContext(Object.create(null));
  const asked: string[] = [];
  let provider: Record<string, (request: object) => Promise<SiteAnswer<SitePage>>> | null = null;
  const harbor = {
    register: (value: typeof provider) => (provider = value),
    log() {},
    http: () => assert.fail("the waiting way was not needed"),
    httpSync: (url: string, options: { body?: string }) => {
      asked.push(url);
      return { status: 200, headers: {}, body: bodies[url](options.body), url };
    },
  };
  vm.runInContext(
    `(function (harbor) { ${compose(PLUGIN, { config: { id: "t", name: "Test" } })} })`,
    context,
  )(harbor);
  const got = await provider!.search({ query: "cats" });
  assert.equal(got.ok && got.value.items[0].name, "after A+B");
  assert.equal(asked.length, 3);
});
