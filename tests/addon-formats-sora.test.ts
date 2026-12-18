import assert from "node:assert/strict";
import test from "node:test";
import { composeSora, looksLikeSora, parseSoraListing, soraLinkTarget } from "../src/lib/addon-formats/sora/index.ts";
import { fillSoraSettings, soraFields } from "../src/lib/addon-formats/sora/settings.ts";
import { FRIEREN, inSandbox, JJK2, MATRIX, type Web } from "./addon-formats-harness.ts";

const module = (more = {}) => ({
  sourceName: "Tube",
  version: "1.0.0",
  language: "English",
  type: "anime/movies/shows",
  baseUrl: "https://tube.test",
  searchBaseUrl: "https://tube.test/search?q=%s",
  scriptUrl: "https://mods.test/tube.js",
  asyncJS: true,
  ...more,
});
const boot = (code: string, web: Web, more = {}, settings = {}) =>
  inSandbox(composeSora(code, { id: "tube", name: "Tube", module: module(more), settings }), web);

const ASYNC = `
async function searchResults(keyword) {
  const res = await fetchv2("https://tube.test/api/search?q=" + encodeURIComponent(keyword));
  return JSON.stringify((await res.json()).map(r => ({ title: r.t, href: r.u, image: "" })));
}
async function extractDetails(url) {
  const html = await (await fetchv2(url)).text();
  return JSON.stringify([{ description: "", aliases: "", airdate: "Released: " + /year">(\\d+)/.exec(html)[1] }]);
}
async function extractEpisodes(url) {
  const res = await fetchv2(url + "/episodes");
  return JSON.stringify((await res.json()).map(n => ({ href: url + "/" + n, number: n })));
}
async function extractStreamUrl(url) {
  const res = await fetchv2(url, { Referer: "https://tube.test/" }, "POST", { go: 1 });
  if (res.status !== 200) throw new Error("player said " + res.status);
  return await res.text();
}`;

/** A site whose pages are the given years and whose episodes are the given numbers. */
function tube(
  rows: Array<[string, string, number]>,
  episodes: number[],
  play: (url: string, opts: any) => any,
): Web {
  return (address, opts) => {
    const url = new URL(address);
    if (url.pathname === "/api/search")
      return { body: JSON.stringify(rows.map(([u, t]) => ({ t, u: "https://tube.test" + u }))) };
    if (url.pathname.endsWith("/episodes")) return { body: JSON.stringify(episodes) };
    const page = rows.find(([u]) => u === url.pathname);
    if (page) return { body: `<b class="year">${page[2]}</b>` };
    return play(address, opts);
  };
}

const RICH = JSON.stringify({
  streams: [
    { title: "1080p", streamUrl: "https://cdn.test/a file.m3u8", headers: { Origin: "https://p.test" } },
    { title: "720p", streamUrl: "https://cdn.test/b.m3u8" },
  ],
  subtitles: "https://cdn.test/en.vtt",
});

test("a film is found by name and year, with every stream, its headers and subtitles", async () => {
  const box = boot(
    ASYNC,
    tube(
      [
        ["/movie/old", "The Matrix", 1973],
        ["/movie/matrix", "The Matrix", 1999],
        ["/movie/four", "The Matrix Resurrections", 2021],
      ],
      [1],
      () => ({ body: RICH }),
    ),
  );
  const found = await box.call("streams", MATRIX);
  assert.deepEqual(
    found.map((s: any) => [s.url, s.quality, s.headers.Origin, s.subtitles[0].url]),
    [
      ["https://cdn.test/a%20file.m3u8", "1080p", "https://p.test", "https://cdn.test/en.vtt"],
      ["https://cdn.test/b.m3u8", "720p", "https://tube.test", "https://cdn.test/en.vtt"],
    ],
  );
  const played = box.asked.at(-1)!;
  assert.ok(played.url.includes("/movie/matrix"));
  assert.equal(played.opts.method, "POST");
  assert.equal(played.opts.body, '{"go":1}');
});

test("a later anime season is matched by its entry, or by the running number", async () => {
  const own = boot(
    ASYNC,
    tube([["/jjk-1", "Jujutsu Kaisen", 2020], ["/jjk-2", "Jujutsu Kaisen 2nd Season", 2023]], [1, 2, 3, 4], (u) => ({
      body: u.replace("tube.test", "cdn.test") + ".mp4",
    })),
  );
  assert.deepEqual(
    (await own.call("streams", JJK2)).map((s: any) => s.url),
    ["https://cdn.test/jjk-2/3.mp4"],
  );
  const long = boot(
    ASYNC,
    tube([["/jjk", "JUJUTSU KAISEN", 2020]], Array.from({ length: 47 }, (_, i) => i + 1), (u) => ({
      body: u.replace("tube.test", "cdn.test") + ".mp4",
    })),
  );
  assert.deepEqual(
    (await long.call("streams", JJK2)).map((s: any) => s.url),
    ["https://cdn.test/jjk/27.mp4"],
  );
});

test("wrong show and missing episode are empty answers", async () => {
  const other = boot(ASYNC, tube([["/x", "Frieren Fan Club", 2023]], [5], () => ({ body: RICH })));
  assert.deepEqual(await other.call("streams", FRIEREN), []);
  const short = boot(ASYNC, tube([["/f", "Sousou no Frieren", 2023]], [1, 2], () => ({ body: RICH })));
  assert.deepEqual(await short.call("streams", FRIEREN), []);
});

const SECOND = "https://mirror.test/frieren-beyond-journeys-end-season-2-episode-5-english-subbed/";

test("a module that wanders to another season on its mirror gives nothing", async () => {
  // As the AniDB module does: the right title from AniList, then the mirror's first page for it.
  const found = `
async function searchResults() { return JSON.stringify([{ title: "Frieren: Beyond Journey’s End", href: "https://db.test/anime.php?hime=154587" }]); }
async function extractDetails() { return JSON.stringify([{ airdate: "2023-9-29" }]); }
async function extractStreamUrl(url) { await fetchv2(url.includes("db.test") ? "${SECOND}" : url); return "https://cdn.test/video.mp4?1"; }`;
  const episodes = (href: string) =>
    `${found}\nasync function extractEpisodes() { return JSON.stringify(Array.from({ length: 28 }, (_, i) => ({ number: i + 1, href: ${href} }))); }`;
  const listed = boot(episodes(`"${SECOND}".replace("-5-", "-" + (i + 1) + "-")`), () => ({ body: "" }));
  assert.deepEqual(await listed.call("streams", FRIEREN), []);
  assert.ok(!listed.asked.some((a) => a.url.includes("mirror.test")));
  // The episode's address says nothing here; the page the module opens for it does.
  const opened = boot(episodes(`"https://db.test/episode.php?hime=154587&ep=" + (i + 1)`), () => ({ body: "" }));
  assert.deepEqual(await opened.call("streams", FRIEREN), []);
  const right = boot(
    episodes(`"https://mirror.test/frieren-beyond-journeys-end-episode-" + (i + 1) + "-english-subbed/"`),
    () => ({ body: "" }),
  );
  assert.equal((await right.call("streams", FRIEREN)).length, 1);
  // The same pages when the second season was asked for: no season in the address is the first one.
  const later = {
    ...FRIEREN,
    season: 2,
    anime: {
      ...FRIEREN.anime,
      titles: { english: "Frieren: Beyond Journey’s End Season 2", romaji: "Sousou no Frieren 2nd Season" },
      absoluteOffset: 28,
      episodeCount: 10,
    },
  };
  const first = boot(
    episodes(`"https://mirror.test/frieren-beyond-journeys-end-episode-" + (i + 1) + "-english-subbed/"`).replace(
      "Journey’s End\"",
      "Journey’s End Season 2\"",
    ),
    () => ({ body: "" }),
  );
  assert.deepEqual(await first.call("streams", later), []);
});

test("a lone result whose page gives another year is refused, a page without one is not", async () => {
  const play = (u: string) => ({ body: u.replace("tube.test", "cdn.test") + ".mp4" });
  const years = async (year: any) =>
    (await boot(ASYNC, tube([["/f", "Sousou no Frieren", year]], [1, 2, 3, 4, 5], play)).call("streams", FRIEREN)).length;
  assert.equal(await years(2026), 0);
  assert.equal(await years(2023), 1);
  assert.equal(await years("soon"), 1);
});

test("one long list under a season's name is read by the running number", async () => {
  const all = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const at = async (episodes: number[]) =>
    (
      await boot(ASYNC, tube([["/jjk-2", "Jujutsu Kaisen 2nd Season", 2023]], episodes, (u) => ({
        body: u.replace("tube.test", "cdn.test") + ".mp4",
      }))).call("streams", JJK2)
    ).map((s: any) => s.url);
  assert.deepEqual(await at(all(47)), ["https://cdn.test/jjk-2/27.mp4"]);
  assert.deepEqual(await at(all(23)), ["https://cdn.test/jjk-2/3.mp4"]);
});

test("a module that throws or stalls is an error", async () => {
  const rows: Array<[string, string, number]> = [["/f", "Sousou no Frieren", 2023]];
  const broken = boot(ASYNC, tube(rows, [5], () => ({ status: 403, body: "" })));
  await assert.rejects(broken.call("streams", FRIEREN), /player said 403/);
  const silent = boot(ASYNC, tube(rows, [5], () => new Promise(() => {})));
  await assert.rejects(silent.call("streams", { ...FRIEREN, budgetMs: 1000 }), /timed out/);
});

test("a module without the stream functions is refused", async () => {
  const box = boot("function searchResults() {}", () => ({ body: "" }));
  const up: any = await box.started;
  assert.equal(up.type, "initError");
  assert.match(up.error, /not-stream-plugin/);
});

const NORMAL = `
function searchResults(html) {
  return [...html.matchAll(/<a href="([^"]+)">([^<]+)</g)].map(m => ({ href: m[1], title: m[2], image: "" }));
}
function extractDetails() { return [{ description: "", aliases: "", airdate: "2023" }]; }
function extractEpisodes(html) {
  return [...html.matchAll(/data-ep="(\\d+)" data-to="([^"]+)"/g)].map(m => ({ number: m[1], href: m[2] }));
}
STREAM`;
const pages: Web = (url) => {
  if (url.includes("/search")) return { body: '<a href="/f">Sousou no Frieren</a>' };
  if (url.endsWith("/f")) return { body: '<i data-ep="4" data-to="/w/4"></i><i data-ep="5" data-to="/w/5"></i>' };
  return { body: `<video src="https://cdn.test${new URL(url).pathname}.mp4">` };
};

test("the older kind is handed pages, and may ask for its stream itself", async () => {
  const plain = boot(
    NORMAL.replace("STREAM", 'function extractStreamUrl(html) { return /src="([^"]+)"/.exec(html)[1]; }'),
    pages,
    { asyncJS: false, searchBaseUrl: "https://tube.test/search?q=%s" },
  );
  assert.deepEqual((await plain.call("streams", FRIEREN)).map((s: any) => s.url), ["https://cdn.test/w/5.mp4"]);
  assert.ok(plain.asked[0].url.startsWith("https://tube.test/search?q=Frieren"));
  const half = boot(
    NORMAL.replace(
      "STREAM",
      `async function extractStreamUrl(page) {
        const html = await fetch("https://tube.test/again" + /\\/w\\/\\d/.exec(page)[0]);
        return JSON.stringify({ stream: /src="([^"]+)"/.exec(html)[1], subtitles: "https://cdn.test/s.srt" });
      }`,
    ),
    pages,
    { asyncJS: false, streamAsyncJS: true, softsub: true },
  );
  const [found] = await half.call("streams", FRIEREN);
  assert.equal(found.url, "https://cdn.test/again/w/5.mp4");
  assert.equal(found.subtitles[0].url, "https://cdn.test/s.srt");
});

const WITH_SETTINGS = `
// Settings start
const serverUrl = "http://"; // Address of your server
const apiToken = '';
const dubbed = false;
const limit = 5;
// Settings end
const other = "kept";`;

test("settings in a module's code are read and written back safely", () => {
  assert.deepEqual(
    soraFields(WITH_SETTINGS).map((f) => [f.key, f.label, f.type, f.defaultValue, !!f.isPassword]),
    [
      ["serverUrl", "Server url", "text", "http://", false],
      ["apiToken", "Api token", "text", "", true],
      ["dubbed", "Dubbed", "toggle", false, false],
      ["limit", "Limit", "text", "5", false],
    ],
  );
  const filled = fillSoraSettings(WITH_SETTINGS, {
    serverUrl: '"; throw 1; $& //',
    dubbed: true,
    limit: "9); evil(",
    other: "changed",
  });
  const values = Function(`${filled}; return { serverUrl, dubbed, limit, other }`)();
  assert.deepEqual(values, { serverUrl: '"; throw 1; $& //', dubbed: true, limit: 5, other: "kept" });
});

test("modules, libraries and add links are recognised", () => {
  const url = "https://mods.test/tube.json";
  const [one] = parseSoraListing(module({ scriptUrl: "tube.js" }), url);
  assert.equal(one.codeUrl, "https://mods.test/tube.js");
  assert.deepEqual([one.animeOnly, one.types], [false, ["movie", "series"]]);
  assert.equal(parseSoraListing(module({ type: "anime" }), url)[0].animeOnly, true);
  assert.match(parseSoraListing(module({ type: "manga" }), url)[0].problem!, /for manga/);
  assert.match(parseSoraListing(module({ type: "novels" }), url)[0].problem!, /for novels/);
  const library = { modules: [{ id: "a", name: "A", category: "anime", manifestUrl: "https://mods.test/a.json" }] };
  assert.ok(looksLikeSora(library) && looksLikeSora(module()));
  assert.equal(parseSoraListing(library, url)[0].manifestUrl, "https://mods.test/a.json");
  assert.ok(!looksLikeSora({ scrapers: [] }) && !looksLikeSora(null) && !looksLikeSora([{ id: 1 }]));
  assert.equal(soraLinkTarget(`sora://module?url=${encodeURIComponent(url)}`), url);
  assert.equal(soraLinkTarget(`luna://module?url=${url}`), url);
  assert.equal(soraLinkTarget("sora://module?url=file%3A%2F%2F%2Fetc"), null);
  assert.equal(soraLinkTarget(url), null);
});
