import assert from "node:assert/strict";
import test from "node:test";
import { addressesToTrust } from "../src/lib/plugins/trust.ts";
import { animeIdentity, animeRefOf } from "../src/lib/streams/plugins/anime.ts";
import { currentForeignEntry, foreignSkip, prepareForeignCode } from "../src/lib/streams/plugins/foreign.ts";
import { looksLikeForeignRepo, normalizeRepoUrl, parseStreamRepoManifest } from "../src/lib/streams/plugins/manifest.ts";
import { PluginError } from "../src/lib/streams/plugins/types.ts";

const URL_ = "https://x.test/list.json";
const item = (type: string, more = {}) => ({
  id: "one",
  name: "One",
  type,
  language: "javascript",
  manifestURI: `https://x.test/${type}.json`,
  ...more,
});

test("a mixed Seanime list becomes one repository, with the rest counted", () => {
  const repo = parseStreamRepoManifest(
    [
      item("onlinestream-provider"),
      item("anime-torrent-provider"),
      item("manga-provider"),
      item("plugin"),
      item("anime-torrent-provider", { id: "go", language: "go" }),
    ],
    URL_,
  );
  assert.equal(repo.skipped, 2);
  assert.deepEqual(
    repo.entries.map((e) => [e.id, e.format]),
    [
      ["stream.one", "seanime-stream"],
      ["torrent.one", "seanime-torrent"],
      ["manga.one", "seanime-manga"],
    ],
  );
});

test("only unsupported entries give one plain sentence", () => {
  for (const raw of [item("plugin"), item("onlinestream-provider", { language: "go" })])
    assert.throws(
      () => parseStreamRepoManifest(raw, URL_),
      (e: unknown) => e instanceof PluginError && e.code === "not-supported" && /can't run/.test(e.message),
    );
});

test("a list of links and a Sora module are recognised", () => {
  const links = parseStreamRepoManifest({ urls: ["https://x.test/a.json", "http://plain.test/b.json"] }, URL_);
  assert.deepEqual(links.manifests, ["https://x.test/a.json"]);
  const sora = parseStreamRepoManifest({ sourceName: "S", scriptUrl: "s.js", type: "anime", version: "2" }, URL_);
  assert.deepEqual([sora.name, sora.format, sora.entries[0].entry], ["S", "sora", "https://x.test/s.js"]);
  assert.equal(normalizeRepoUrl("sora://module?url=https%3A%2F%2Fx.test%2Fm.json"), "https://x.test/m.json");
});

test("the other kinds of repository are still told apart", () => {
  assert.ok(looksLikeForeignRepo([item("onlinestream-provider")], URL_));
  const nuvio = { name: "N", scrapers: [{ id: "n", name: "N", filename: "n.js", version: "1" }] };
  assert.ok(!looksLikeForeignRepo(nuvio, URL_));
  assert.equal(parseStreamRepoManifest(nuvio, URL_).format, "provider-script");
});

test("a listed row is filled in from its own manifest", async () => {
  const [row] = parseStreamRepoManifest([item("onlinestream-provider")], URL_).entries;
  assert.equal(row.version, "");
  const asked: string[] = [];
  const now = await currentForeignEntry(row, async (url) => {
    asked.push(url);
    return item("onlinestream-provider", { version: "3.1", payload: "class Provider { a: string = 'x' }", language: "typescript" });
  });
  assert.deepEqual(asked, ["https://x.test/onlinestream-provider.json"]);
  assert.deepEqual([now.entry.id, now.entry.version], ["stream.one", "3.1"]);
  await assert.rejects(currentForeignEntry(row, async () => item("plugin")), PluginError);
  await assert.rejects(prepareForeignCode(now.entry, now.found, "  "), PluginError);
});

test("an add-on is only asked about titles that suit it", () => {
  const anime = { format: "seanime-stream", foreign: { manifestUrl: URL_, animeOnly: true, fields: [] } } as const;
  const any = { format: "sora", foreign: { manifestUrl: URL_, animeOnly: false, fields: [] } } as const;
  assert.match(foreignSkip(anime, { title: "The Matrix" }, [])!, /Anime only/);
  assert.equal(foreignSkip(anime, { title: "Frieren", anime: {} }, []), null);
  assert.match(foreignSkip(anime, { title: "Frieren", anime: {} }, ["API key"])!, /API key/);
  assert.equal(foreignSkip(any, { title: "The Matrix" }, []), null);
  assert.match(foreignSkip(any, { title: " " }, [])!, /No title/);
  assert.equal(foreignSkip({ format: "provider-script" }, { title: "" }, []), null);
});

test("the anime entry comes only from an id Harbor can stand by", () => {
  assert.deepEqual(animeRefOf({ ids: ["tt1", "kitsu:45857:3"] } as any), { scheme: "kitsu", id: 45857, episode: 3 });
  assert.equal(animeRefOf({ ids: ["tt1:2:3"] } as any), null);
  assert.equal(animeRefOf({ ids: ["kitsu:45857:3"], animeIdUnverified: true } as any), null);
  const mapping = {
    titles: { en: "JUJUTSU KAISEN Season 2", "x-jat": "Jujutsu Kaisen 2nd Season" },
    episodes: { "3": { episode: "3", absoluteEpisodeNumber: 27, anidbEid: 9 } },
    mappings: { anilist_id: 145064, mal_id: 51009, anidb_id: 17516 },
  };
  const known = animeIdentity({ kitsuId: 45857, mapping: mapping as any, detail: null }, 3, null)!;
  assert.deepEqual(
    [known.anilistId, known.episode, known.absoluteOffset, known.anidbEpisodeId, known.titles.romaji],
    [145064, 3, 24, 9, "Jujutsu Kaisen 2nd Season"],
  );
  assert.equal(animeIdentity({ kitsuId: 1, mapping: null, detail: null }, 1, null), null);
});

test("the address shown before adding is the one that will be read", () => {
  assert.deepEqual(
    addressesToTrust(["sora://module?url=https%3A%2F%2Fx.test%2Fm.json", "x.test/m.json", "http://no.test/a.json"]),
    ["https://x.test/m.json"],
  );
});
