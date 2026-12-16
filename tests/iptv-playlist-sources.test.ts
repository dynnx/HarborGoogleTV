import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

const data = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    get length() {
      return data.size;
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
  },
});

const store = await import("@/lib/iptv/playlists-store");
const { channelSources, enabledPlaylists, guideOnlySources } =
  await import("@/lib/iptv/playlist-sources");
const { EMPTY_PLAYLIST_FORM, buildXtreamUrls, materializePlaylistEntry, playlistFormFrom } =
  await import("@/lib/iptv/playlist-entry");
const { headersFromChannel } = await import("@/lib/iptv/channel-headers");
const { iptvSourceSignature } = await import("@/lib/iptv/persistent-cache");
const { hasSportsSource } = await import("@/lib/sports/enabled");
const { loadEpg, mergeGuides } = await import("@/lib/iptv/epg-store");

const HOUR = 3_600_000;
const list = (id: string, more = {}) => ({
  id,
  name: id.toUpperCase(),
  url: `https://${id}.example.com/list.m3u`,
  kind: "m3u" as const,
  ...more,
});
const guide = (id: string, more = {}) => ({
  id,
  name: id,
  url: "",
  epgUrl: `https://${id}.example.com/guide.xml`,
  kind: "epg" as const,
  ...more,
});
const channel = (id: string, attrs: Record<string, string> = {}) => ({
  id,
  tvgId: null,
  name: "One",
  logo: null,
  group: null,
  url: "https://a.example.com/1.ts",
  catchupSource: null,
  durationSec: null,
  attrs,
});

beforeEach(() => void store.writePlaylists([]));

test("lists saved before they could be switched off are on", () => {
  const all = [list("a"), list("b")];
  assert.equal(enabledPlaylists(all), all);
  assert.equal(channelSources(all).length, 2);
});

test("a list that is off is kept, and comes back as it was", () => {
  store.writePlaylists([list("a", { userAgent: "Box/1" }), list("b")]);
  store.setPlaylistEnabled("a", false);
  assert.deepEqual(
    store.readEnabledPlaylists().map((p) => p.id),
    ["b"],
  );
  assert.equal(store.readPlaylists().length, 2);
  assert.match(data.get("harbor.iptv.playlists.v1") ?? "", /"enabled":false/);
  store.setPlaylistEnabled("a", true);
  assert.deepEqual(store.readPlaylists()[0], list("a", { userAgent: "Box/1" }));
});

test("a guide on its own gives listings, never channels", () => {
  const all = [guide("g", { userAgent: "Guide/2" }), list("a"), guide("off", { enabled: false })];
  assert.deepEqual(
    channelSources(all).map((p) => p.id),
    ["a"],
  );
  assert.deepEqual(guideOnlySources(all), [
    { url: "https://g.example.com/guide.xml", userAgent: "Guide/2" },
  ]);
});

test("sports needs a list that is on", () => {
  assert.equal(hasSportsSource([list("a")]), true);
  assert.equal(hasSportsSource([list("a", { enabled: false })]), false);
});

test("editing a list keeps it off and drops a cleared User-Agent", () => {
  const before = list("a", { enabled: false, userAgent: "Box/1" });
  const form = playlistFormFrom(before);
  assert.equal(form.userAgent, "Box/1");
  const after = materializePlaylistEntry("a", { ...form, name: "New", userAgent: " " }, before);
  assert.equal(after.name, "New");
  assert.equal(after.enabled, false);
  assert.equal("userAgent" in after, false);
});

test("a User-Agent stays on one line", () => {
  const made = materializePlaylistEntry("a", {
    ...EMPTY_PLAYLIST_FORM,
    url: "https://a.example.com/x.m3u",
    userAgent: "Box/1\r\nCookie: x",
  });
  assert.equal(made.userAgent, "Box/1 Cookie: x");
});

test("a guide typed for an Xtream login is used, and the usual one follows a new password", () => {
  const xtream = { server: "http://x.example.com", username: "u", password: "old" };
  const made = materializePlaylistEntry("x", { ...EMPTY_PLAYLIST_FORM, kind: "xtream", xtream });
  assert.equal(made.epgUrl, buildXtreamUrls("http://x.example.com", "u", "old").epg);
  const changed = materializePlaylistEntry("x", {
    ...playlistFormFrom(made),
    xtream: { ...xtream, password: "new" },
  });
  assert.equal(changed.epgUrl, buildXtreamUrls("http://x.example.com", "u", "new").epg);
  const own = materializePlaylistEntry("x", {
    ...playlistFormFrom(made),
    epgUrl: "https://g.example.com/guide.xml",
  });
  assert.equal(own.epgUrl, "https://g.example.com/guide.xml");
});

test("a channel's own User-Agent wins over its playlist's", () => {
  store.writePlaylists([list("a", { userAgent: "Box/1" }), list("b")]);
  assert.deepEqual(headersFromChannel(channel("a::1")), { "User-Agent": "Box/1" });
  assert.deepEqual(headersFromChannel(channel("a::1", { "http-user-agent": "Own" })), {
    "User-Agent": "Own",
  });
  assert.equal(headersFromChannel(channel("b::1")), undefined);
});

test("only a set User-Agent makes a saved channel list out of date", () => {
  const plain = iptvSourceSignature(list("a"));
  assert.equal(iptvSourceSignature(list("a", { enabled: false })), plain);
  assert.notEqual(iptvSourceSignature(list("a", { userAgent: "Box/1" })), plain);
});

const programs = (id: string, title: string, endMs: number) => [
  {
    channelTvgId: id,
    title,
    description: null,
    startMs: endMs - HOUR,
    endMs,
    category: null,
    iconUrl: null,
  },
];
const index = (channels: Record<string, ReturnType<typeof programs>>) => ({
  byChannel: new Map(Object.entries(channels)),
  fetchedAt: 1,
});

test("added listings fill what is missing or over, and leave the rest", () => {
  const now = 10 * HOUR;
  const own = index({
    has: programs("has", "own", now + HOUR),
    over: programs("over", "own", now - HOUR),
  });
  const extra = index({
    has: programs("has", "extra", now + HOUR),
    over: programs("over", "extra", now + HOUR),
    none: programs("none", "extra", now + HOUR),
  });
  const merged = mergeGuides(own, extra, now);
  assert.deepEqual(
    ["has", "over", "none"].map((id) => merged.byChannel.get(id)?.[0].title),
    ["own", "extra", "extra"],
  );
  assert.equal(own.byChannel.size, 2, "the playlist's own guide is not changed");
});

test("a guide added later is asked for at once, and one that fails spoils nothing", async (t) => {
  const stamp = (ms: number) =>
    `${new Date(ms).toISOString().replace(/[-:T]/g, "").slice(0, 14)} +0000`;
  const xml = (id: string) =>
    `<tv><programme start="${stamp(Date.now() - HOUR)}" stop="${stamp(Date.now() + HOUR)}" channel="${id}"><title>${id} now</title></programme></tv>`;
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    asked.push(new URL(url).hostname.split(".")[0]);
    return url.includes("broken")
      ? new Response("no", { status: 500 })
      : new Response(xml(new URL(url).hostname.split(".")[0]));
  });
  for (const name of ["info", "warn"] as const) t.mock.method(console, name, () => {});
  const urls = ["https://own.example.com/guide.xml"];
  await loadEpg({ playlistId: "p", urls });
  await loadEpg({ playlistId: "p", urls });
  assert.deepEqual(asked, ["own"], "a fresh guide is not asked for twice");
  const guides = [{ url: "https://broken.example.com/x" }, { url: "https://extra.example.com/x" }];
  const merged = await loadEpg({ playlistId: "p", urls, guides });
  assert.deepEqual([...merged.byChannel.keys()], ["own", "extra"]);
  const alone = await loadEpg({ playlistId: "q", urls: [], guides: [guides[1]] });
  assert.deepEqual([...alone.byChannel.keys()], ["extra"]);
  await assert.rejects(loadEpg({ playlistId: "r", urls: [], guides: [guides[0]] }));
});
