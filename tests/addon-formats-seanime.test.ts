import assert from "node:assert/strict";
import test from "node:test";
import { composeSeanimeStream, parseSeanimeStreamListing } from "../src/lib/addon-formats/seanime-stream/index.ts";
import {
  composeSeanimeTorrent,
  parseSeanimeTorrentListing,
} from "../src/lib/addon-formats/seanime-torrent/index.ts";
import { missingSettings, parseSeanimeListing } from "../src/lib/addon-formats/shared/seanime.ts";
import { stripTypes } from "../src/lib/manga/seanime/compose.ts";
import { asset, FRIEREN, inSandbox, JJK2, MATRIX, type Web } from "./addon-formats-harness.ts";

const runtime = asset("runtime");
const meta = { id: "site", name: "Site" };

const STREAMER = `
class Provider {
  base = "https://site.test";
  getSettings(): Settings { return { episodeServers: ["alpha", "beta"], supportsDub: true }; }
  async search(opts: SearchOptions): Promise<SearchResult[]> {
    const res = await fetch(this.base + "/search?q=" + encodeURIComponent(opts.query) + (opts.dub ? "&dub=1" : ""));
    const $ = LoadDoc(await res.text());
    const out: SearchResult[] = [];
    $("a.show").each((_, el) => {
      out.push({ id: el.attr("href")!, title: el.text().trim(), url: el.attr("href")!, subOrDub: opts.dub ? "dub" : "sub" });
    });
    return out;
  }
  async findEpisodes(id: string): Promise<EpisodeDetails[]> {
    const res = await fetch(this.base + id);
    return (await res.json()).map((n: number) => ({ id: id + "/" + n, number: n, url: id + "/" + n }));
  }
  async findEpisodeServer(episode: EpisodeDetails, server: string): Promise<EpisodeServer> {
    const res = await fetch(this.base + "/play" + episode.id + "?server=" + server);
    if (!res.ok) throw new Error("server " + server + " said " + res.status);
    return {
      server, headers: { Referer: this.base + "/" },
      videoSources: [{ url: await res.text(), type: "m3u8", quality: "1080p", subtitles: [{ id: "en", language: "English", url: "https://cdn.test/en.vtt", isDefault: true }] }],
    };
  }
}`;

const shows = (rows: Array<[string, string]>) =>
  `<html><body><script>var x = "<a class='show'>";</script>${rows
    .map(([href, title]) => `<div class="card"><a class="show" href="${href}">\n ${title}\n</a></div>`)
    .join("")}</body></html>`;

/** A streaming site with a page for each language and two servers. */
function site(
  over: { rows?: Array<[string, string]>; episodes?: number[]; play?: (url: string) => any } = {},
): Web {
  return (address) => {
    const url = new URL(address);
    if (url.pathname === "/search") {
      const dub = url.searchParams.has("dub");
      const rows = over.rows ?? [
        ["/frieren-mini", "Sousou no Frieren: Marumaru no Mahou"],
        [dub ? "/frieren-dub" : "/frieren", dub ? "Sousou no Frieren (Dub)" : "Sousou no Frieren"],
      ];
      return { body: shows(rows as Array<[string, string]>) };
    }
    if (url.pathname.startsWith("/play"))
      return (
        over.play?.(address) ?? {
          body: `https://cdn.test${url.pathname}/${url.searchParams.get("server")}.m3u8`,
        }
      );
    return { body: JSON.stringify(over.episodes ?? [1, 2, 3, 4, 5, 6]) };
  };
}

const streamer = (web: Web, extra = {}) =>
  inSandbox(
    composeSeanimeStream(stripTypes(asset("typescript"), STREAMER), { ...meta, ...extra }, runtime),
    web,
  );

test("a streaming extension gives the right episode, sub and dub, from every server", async () => {
  const box = streamer(site());
  const found = await box.call("streams", FRIEREN);
  assert.deepEqual(found.map((s: any) => s.url).sort(), [
    "https://cdn.test/play/frieren-dub/5/alpha.m3u8",
    "https://cdn.test/play/frieren-dub/5/beta.m3u8",
    "https://cdn.test/play/frieren/5/alpha.m3u8",
    "https://cdn.test/play/frieren/5/beta.m3u8",
  ]);
  const sub = found.find((s: any) => s.url.includes("/frieren/"));
  assert.equal(sub.language, "Sub");
  assert.equal(sub.quality, "1080p");
  assert.equal(sub.headers.Referer, "https://site.test/");
  assert.deepEqual(sub.subtitles, [{ url: "https://cdn.test/en.vtt", lang: "English", id: "en" }]);
  assert.equal(found.find((s: any) => s.url.includes("dub")).language, "Dub");
});

test("another show with a similar name is not used", async () => {
  const box = streamer(site({ rows: [["/mini", "Sousou no Frieren: Marumaru no Mahou"], ["/x", "Freezing"]] }));
  assert.deepEqual(await box.call("streams", FRIEREN), []);
  assert.ok(!box.asked.some((a) => a.url.includes("/mini") || a.url.includes("/play")));
});

test("the first season is not used for the second, and running numbers are understood", async () => {
  const first = streamer(site({ rows: [["/jjk", "Jujutsu Kaisen"]] }));
  assert.deepEqual(await first.call("streams", JJK2), []);
  const running = streamer(
    site({ rows: [["/jjk2", "Jujutsu Kaisen 2nd Season"]], episodes: [25, 26, 27, 28] }),
  );
  const found = await running.call("streams", JJK2);
  assert.ok(found.length > 0 && found.every((s: any) => s.url.includes("/jjk2/27/")));
});

test("a season in the title, the other name or the address is never mistaken for the first", async () => {
  const wrong: Array<[string, string]> = [
    ["/a", "Sousou no Frieren 2nd Season"],
    ["/b", "Frieren: Beyond Journey's End Season 2"],
    ["/c", "Frieren: Beyond Journey’s End Season II"],
    ["/d", "Sousou no Frieren II"],
    ["/e", "Sousou no Frieren Part 2"],
    ["/f", "Sousou no Frieren 2nd Season (Frieren: Beyond Journey's End)"],
    ["/g", "Frieren: Beyond Journey's End (Sousou no Frieren 2nd Season)"],
    ["/frieren-beyond-journeys-end-season-2", "Frieren: Beyond Journey's End"],
    ["/sousou-no-frieren-2nd-season-19543", "Sousou no Frieren"],
    ["/sousou-no-frieren-ii", "Sousou no Frieren"],
  ];
  for (const row of wrong) assert.deepEqual(await streamer(site({ rows: [row] })).call("streams", FRIEREN), [], row.join(" "));
  const right: Array<[string, string]> = [
    ["/series/sousou-no-frieren", "Sousou no Frieren"],
    ["/frieren-18542", "Frieren: Beyond Journey's End (Sousou no Frieren)"],
    ["/frieren-season-1", "Frieren: Beyond Journey’s End (TV)"],
    ["/frieren-2", "Frieren: Beyond Journey's End Season 1"],
  ];
  for (const row of right) assert.ok((await streamer(site({ rows: [row] })).call("streams", FRIEREN)).length, row.join(" "));
  const second = streamer(site({ rows: [["/jujutsu-kaisen-tv", "Jujutsu Kaisen (TV)"], ["/series/jujutsu-kaisen-2nd-season", "Jujutsu Kaisen 2nd Season"]] }));
  const found = await second.call("streams", JJK2);
  assert.ok(found.length && found.every((s: any) => s.url.includes("2nd-season/3/")));
});

test("of two pages with the same name, the one with far too few episodes is passed over", async () => {
  const rows: Array<[string, string]> = [["/new", "Sousou no Frieren"], ["/old", "Sousou no Frieren"]];
  const web = site({ rows });
  const list = (n: number) => ({ body: JSON.stringify(Array.from({ length: n }, (_, i) => i + 1)) });
  const box = streamer((url, opts) => (url.endsWith("/new") ? list(10) : url.endsWith("/old") ? list(28) : web(url, opts)));
  const found = await box.call("streams", FRIEREN);
  assert.ok(found.some((s: any) => s.language === "Sub" && s.url.includes("/old/5/")));
  assert.ok(!found.some((s: any) => s.language === "Sub" && s.url.includes("/new/")));
});

test("an episode that isn't there is an empty answer, not a fault", async () => {
  assert.deepEqual(await streamer(site({ episodes: [1, 2, 3] })).call("streams", FRIEREN), []);
});

test("one broken server leaves the others, all broken is an error", async () => {
  const half = streamer(
    site({ play: (u) => (u.includes("alpha") ? { status: 500, body: "no" } : undefined) }),
  );
  const found = await half.call("streams", FRIEREN);
  assert.ok(found.length > 0 && found.every((s: any) => s.url.includes("beta")));
  const none = streamer(site({ play: () => ({ status: 500, body: "no" }) }));
  await assert.rejects(none.call("streams", FRIEREN), /said 500/);
});

test("a slow server can't hold back what was found, and a silent site times out", async () => {
  const slow = streamer(
    site({ play: (u) => (u.includes("alpha") ? new Promise(() => {}) : undefined) }),
  );
  const began = Date.now();
  const found = await slow.call("streams", { ...FRIEREN, budgetMs: 1500 });
  assert.ok(found.length > 0 && found.every((s: any) => s.url.includes("beta")));
  assert.ok(Date.now() - began < 4000);
  const silent = streamer(() => new Promise(() => {}));
  await assert.rejects(silent.call("streams", { ...FRIEREN, budgetMs: 1000 }), /timed out/);
});

test("titles that aren't anime are never searched", async () => {
  const box = streamer(site());
  assert.deepEqual(await box.call("streams", MATRIX), []);
  assert.equal(box.asked.length, 0);
});

const TORRENTS = `
class Provider {
  getSettings() { return { canSmartSearch: SMART, smartSearchFilters: ["batch", "episodeNumber"], supportsAdult: false, type: "main" }; }
  async search(o) { const res = await fetch("https://nt.test/s?q=" + encodeURIComponent(o.query)); if (!res.ok) throw new Error("index said " + res.status); return res.json(); }
  async smartSearch(o) {
    if (!o.media || !o.media.romajiTitle) throw new Error("no media");
    const res = await fetch("https://nt.test/smart?ep=" + o.episodeNumber + "&batch=" + o.batch + "&aid=" + o.anidbAID);
    if (!res.ok) throw new Error("index said " + res.status);
    return res.json();
  }
  async getTorrentInfoHash(t) { return t.infoHash || ""; }
  async getTorrentMagnetLink(t) { return (await fetch(t.link)).text(); }
}`;
const hash = (n: number) => n.toString(16).padStart(40, "a");
const row = (name: string, n: number, more = {}) => ({
  name,
  infoHash: hash(n),
  link: "",
  size: 1400000000,
  seeders: n,
  resolution: "1080p",
  isBatch: false,
  episodeNumber: -1,
  ...more,
});
const torrents = (smart: boolean, web: Web) =>
  inSandbox(composeSeanimeTorrent(TORRENTS.replace("SMART", String(smart)), meta, runtime), web);

test("a torrent extension's smart search keeps the episode and the batches that hold it", async () => {
  const box = torrents(true, (url) => ({
    body: JSON.stringify(
      url.includes("batch=true")
        ? [row("[Group] Sousou no Frieren (01-28) (1080p) [Batch]", 90, { isBatch: true })]
        : [
            row("[Other] Sousou no Frieren - 06 (1080p)", 80),
            row("[Group] Sousou no Frieren - 05 (1080p) [ABCD1234].mkv", 12),
            row("[Group] Some Other Show - 05 (1080p).mkv", 70),
            row("Frieren.Beyond.Journeys.End.S01E05.2160p.WEB-DL-NOGRP", 30, { resolution: "" }),
          ],
    ),
  }));
  const found = await box.call("streams", FRIEREN);
  assert.deepEqual(
    found.map((s: any) => [s.infoHash, s.isBatch, s.quality, s.seeders]),
    [
      [hash(30), false, "2160p", 30],
      [hash(12), false, "1080p", 12],
      [hash(90), true, "1080p", 90],
    ],
  );
  assert.equal(found[1].size, 1400000000);
  assert.match(found[1].title, /Frieren - 05/);
  assert.ok(box.asked.every((a) => a.url.includes("aid=17617")));
});

test("plain search, the running number, and a hash looked up through the magnet link", async () => {
  const box = torrents(false, (url) => {
    if (url.endsWith("/t/7"))
      return { body: `magnet:?xt=urn:btih:${hash(7).toUpperCase()}&dn=x&tr=udp%3A%2F%2Ftracker.test%3A80` };
    return {
      body: JSON.stringify([
        row("[SubsPlease] Jujutsu Kaisen - 27 (1080p) [AAAA1111].mkv", 5, {
          infoHash: "",
          link: "https://nt.test/t/7",
        }),
        row("[SubsPlease] Jujutsu Kaisen - 03 (1080p) [BBBB1111].mkv", 99),
        row("[G] Jujutsu Kaisen S01E03 1080p", 98),
      ]),
    };
  });
  const found = await box.call("streams", JJK2);
  assert.deepEqual(
    found.map((s: any) => [s.infoHash, s.sources]),
    [[hash(7), ["tracker:udp://tracker.test:80"]]],
  );
});

test("torrents of another season are left out, however the release says it", async () => {
  const names = (req: any, list: string[]) =>
    torrents(false, () => ({ body: JSON.stringify(list.map((name, i) => row(name, i + 1))) }))
      .call("streams", req)
      .then((found: any[]) => list.filter((_, i) => found.some((s) => s.infoHash === hash(i + 1))));
  const first = [
    "[SubsPlease] Sousou no Frieren - 05 (1080p) [AAAA1111].mkv",
    "[Group] Sousou no Frieren (2023) - 05 (1080p).mkv",
    "Frieren.Beyond.Journeys.End.S01E05.1080p.WEB-DL-NOGRP",
    "[Group] Sousou no Frieren (01-28) (1080p) [Batch]",
  ];
  const second = [
    "[SubsPlease] Sousou no Frieren S2 - 05 (1080p) [BBBB1111].mkv",
    "[Group] Sousou no Frieren 2nd Season - 05 (1080p).mkv",
    "Frieren.Beyond.Journeys.End.S02E05.1080p.WEB-DL-NOGRP",
    "[Group] Sousou no Frieren II - 05 (1080p).mkv",
    "[Group] Sousou no Frieren Part 2 - 05 (1080p).mkv",
    "[Group] Sousou no Frieren 2nd Season S01E05 (1080p).mkv",
    "[Group] Sousou no Frieren (2026) - 05 (1080p).mkv",
    "[Group] Sousou no Frieren Season 2 (01-10) (1080p) [Batch]",
  ];
  assert.deepEqual(await names(FRIEREN, [...second, ...first]), first);
  const jjk = [
    "[SubsPlease] Jujutsu Kaisen - 27 (1080p) [CCCC1111].mkv",
    "[Group] Jujutsu Kaisen 2nd Season - 03 (1080p).mkv",
    "JUJUTSU.KAISEN.S02E03.1080p.WEB-DL-NOGRP",
  ];
  assert.deepEqual(await names(JJK2, ["[Group] Jujutsu Kaisen - 03 (1080p).mkv", "Jujutsu.Kaisen.S03E03.1080p", ...jjk]), jjk);
});

test("an extension that vouches for everything can't bring another season in", async () => {
  // SubsPlease searches by name, keeps the rows with the right number and calls them all confirmed.
  const said = (req: any, list: string[], episodeNumber: number) =>
    torrents(true, () => ({ body: JSON.stringify(list.map((name, i) => row(name, i + 1, { confirmed: true, episodeNumber }))) }))
      .call("streams", req)
      .then((found: any[]) => list.filter((_, i) => found.some((s) => s.infoHash === hash(i + 1))));
  const first = [
    "[SubsPlease] Sousou no Frieren - 05 (1080p) [8E3F8FA5].mkv",
    "[Group] Soso no Furiren - 05 (1080p).mkv",
    "Frieren.Beyond.Journeys.End.S01E05.Phantoms.of.the.Dead.1080p.WEB-DL-NOGRP",
  ];
  const second = [
    "[SubsPlease] Sousou no Frieren S2 - 05 (480p) [RG7OVGOCTIXFTVMTQNDBFHP6P56DVER5].mkv",
    "[SubsPlease] Sousou no Frieren S2 - 05 (1080p) [63B2RCXTKKCG5CRLNTYLQBJLLRTETMJB].mkv",
    "[Group] Sousou no Frieren 2nd Season - 05 (1080p).mkv",
    "[Group] Sousou no Frieren II - 05 (1080p).mkv",
    "[Group] Sousou no Frieren Part 2 - 05 (1080p).mkv",
    "[Group] Sousou no Frieren (2026) - 05 (1080p).mkv",
  ];
  assert.deepEqual(await said(FRIEREN, [...second, ...first], 5), first);
  const kaiju = { ...FRIEREN, title: "Kaiju No. 8", year: 2024, episode: 11, anime: { ...FRIEREN.anime, episode: 11, episodeCount: 12, titles: { romaji: "Kaijuu 8-gou", english: "Kaiju No. 8", native: "" }, synonyms: [] } };
  const eleven = "[SubsPlease] Kaiju No. 8 - 11 (1080p).mkv";
  assert.deepEqual(await said(kaiju, ["[SubsPlease] Kaiju No. 8 S2 - 11 (1080p).mkv", eleven], 11), [eleven]);
  const jjk = ["[SubsPlease] Jujutsu Kaisen S2 - 03 (1080p).mkv", "Jujutsu.Kaisen.S02E03.1080p.WEB-DL-NOGRP"];
  const wrong = ["[SubsPlease] Jujutsu Kaisen - 03 (1080p).mkv", "Jujutsu.Kaisen.S01E03.1080p", "[SubsPlease] Jujutsu Kaisen S3 - 03 (1080p).mkv"];
  assert.deepEqual(await said(JJK2, [...wrong, ...jjk], 3), jjk);
  assert.equal((await said(JJK2, ["[SubsPlease] Jujutsu Kaisen - 27 (1080p).mkv"], 27)).length, 1);
  // Found by their AniDB number: the second part of an arc that has a name of its own.
  const bleach = {
    ...FRIEREN, title: "Bleach", year: 2004, season: 17, episode: 18, absoluteEpisode: 384,
    anime: {
      ...FRIEREN.anime, episode: 5, episodeCount: 13, absoluteOffset: 379, startDate: { year: 2023, month: 7, day: 8 },
      titles: { romaji: "Bleach: Sennen Kessen-hen - Ketsubetsu-tan", english: "Bleach: Thousand-Year Blood War - The Separation", native: "" }, synonyms: [],
    },
  };
  const arc = [
    "Bleach Thousand-Year Blood War S01E18 Rages at Ringside 1080p NF WEB-DL AAC2.0 H 264-VARYG (Multi-Subs)",
    "[ASW] Bleach Thousand-Year Blood War - 18v2 [1080p HEVC x265 10Bit][AAC]",
    "[Group] Bleach - 384 (1080p).mkv",
    "Bleach.S17E18.1080p.WEB-DL-NOGRP",
  ];
  assert.deepEqual(await said(bleach, ["Bleach.S12E05.1080p", "[Group] Bleach - 05 (1080p).mkv", "[Group] Bleach Sennen Kessen-hen - 05 (1080p).mkv", ...arc], 5), arc);
});

test("a torrent extension that throws or stalls says so", async () => {
  const broken = torrents(true, () => ({ status: 500, body: "<html>down</html>" }));
  await assert.rejects(broken.call("streams", FRIEREN), /index said 500/);
  const silent = torrents(true, () => new Promise(() => {}));
  await assert.rejects(silent.call("streams", { ...FRIEREN, budgetMs: 1000 }), /timed out/);
  const empty = torrents(true, () => ({ body: "[]" }));
  assert.deepEqual(await empty.call("streams", FRIEREN), []);
});

test("a stalled batch search doesn't hold back the episode's own torrents", async () => {
  const box = torrents(true, (url) =>
    url.includes("batch=true")
      ? new Promise(() => {})
      : { body: JSON.stringify([row("[G] Sousou no Frieren - 05 (1080p)", 4)]) },
  );
  const found = await box.call("streams", { ...FRIEREN, budgetMs: 1200 });
  assert.deepEqual(found.map((s: any) => [s.infoHash, s.seeders]), [[hash(4), 4]]);
});

const manifest = (type: string, more = {}) => ({
  id: type,
  name: type,
  type,
  language: "typescript",
  version: "1.2.0",
  manifestURI: "https://x.test/m.json",
  payloadURI: "./code.ts",
  ...more,
});

test("a list is sorted by kind, with a reason for what can't run", () => {
  const list = [
    manifest("onlinestream-provider"),
    manifest("anime-torrent-provider", { payloadURI: "", payload: "class Provider {}" }),
    manifest("manga-provider"),
    manifest("plugin"),
    manifest("onlinestream-provider", { id: "go", language: "go" }),
    { id: "broken" },
    null,
  ];
  const url = "https://x.test/lists/all.json";
  const all = parseSeanimeListing(list, url);
  assert.deepEqual(
    all.map((e) => [e.format, !!e.problem]),
    [
      ["seanime-stream", false],
      ["seanime-torrent", false],
      ["seanime-manga", false],
      ["seanime-plugin", true],
      ["seanime-stream", true],
    ],
  );
  assert.equal(all[0].codeUrl, "https://x.test/lists/code.ts");
  assert.equal(all[1].code, "class Provider {}");
  assert.equal(parseSeanimeStreamListing(list, url).length, 2);
  assert.equal(parseSeanimeTorrentListing(list, url).length, 1);
  for (const junk of [null, 4, "x", {}, [], [[]]]) assert.deepEqual(parseSeanimeListing(junk, url), []);
});

test("userConfig becomes settings and is written into the code", async () => {
  const [entry] = parseSeanimeListing(
    manifest("onlinestream-provider", {
      userConfig: {
        requiresConfig: true,
        fields: [
          { type: "text", name: "apiKey", label: "API key" },
          { type: "select", name: "lang", label: "Language", default: "en", options: [{ value: "en", label: "English" }] },
          { type: "switch", name: "fast", label: "Fast", default: "true" },
        ],
      },
    }),
    "https://x.test/m.json",
  );
  assert.deepEqual(
    entry.fields.map((f) => [f.key, f.type, f.defaultValue, !!f.isPassword]),
    [
      ["apiKey", "text", "", true],
      ["lang", "select", "en", false],
      ["fast", "toggle", true, false],
    ],
  );
  const given = { ...meta, fields: entry.fields, requiresConfig: true };
  assert.deepEqual(missingSettings(given), ["API key"]);
  const code = `class Provider {
    getSettings() { return { episodeServers: ["s"], supportsDub: false }; }
    async search() { return [{ id: "1", title: "Sousou no Frieren", url: "", subOrDub: "sub" }]; }
    async findEpisodes() { return [{ id: "e", number: 5, url: "" }]; }
    async findEpisodeServer() { return { server: "s", headers: {}, videoSources: [{ url: "https://v.test/{{apiKey}}/{{lang}}/{{fast}}", type: "mp4", quality: "", subtitles: [] }] }; }
  }`;
  const unset = inSandbox(composeSeanimeStream(code, given, runtime), () => ({ body: "" }));
  assert.deepEqual(await unset.call("streams", FRIEREN), []);
  const set = inSandbox(
    composeSeanimeStream(code, { ...given, settings: { apiKey: "k1", fast: false } }, runtime),
    () => ({ body: "" }),
  );
  assert.equal((await set.call("streams", FRIEREN))[0].url, "https://v.test/k1/en/false");
  assert.equal((await set.call("settings")).length, 3);
});
