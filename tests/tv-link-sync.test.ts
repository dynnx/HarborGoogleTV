import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT } from "../src/lib/settings/defaults";
import type { Settings } from "../src/lib/settings/types";
import { playlistIdentity, playlistKey } from "../src/lib/tv-link/playlist-key";
import {
  canonical,
  emptyBook,
  look,
  merge,
  one,
  readBook,
  readItems,
  syncAnswer,
  type Json,
  type SyncBook,
  type SyncHost,
  type SyncItems,
  type SyncLine,
} from "../src/lib/tv-link/sync";
import { channelKey, languageCode, syncLines, type SyncStores } from "../src/lib/tv-link/sync-lines";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

/** A store that holds a family of values, the way a list of teams does. */
function family(key: string, held: Record<string, Json> = {}) {
  const writes: Array<Record<string, Json>> = [];
  const line: SyncLine = {
    key,
    read: () => ({ ...held }),
    write: (changes) => {
      writes.push(changes);
      for (const [name, value] of Object.entries(changes))
        if (value === null) delete held[name];
        else held[name] = value;
    },
  };
  return { line, held, writes };
}

const host = (book: SyncBook, lines: SyncLine[], stremio = false): SyncHost => ({
  book,
  lines,
  stremio,
  save: () => {},
});

const reply = (given: ReturnType<typeof syncAnswer>) =>
  given.body as unknown as {
    items: SyncItems;
    want: string[];
    more: boolean;
    stremio: boolean;
  };

test("what was there before the first sync adds up, and nothing is lost", () => {
  const teams = family("team|", { "team|NHL|1": { name: "Here" } });
  const book = emptyBook();
  const given = syncAnswer(
    host(book, [teams.line]),
    { v: 1, items: { "team|NBA|2": { at: 1, v: { name: "There" } } } },
    NOW,
  );
  assert.equal(given.status, 200);
  assert.deepEqual(Object.keys(teams.held).sort(), ["team|NBA|2", "team|NHL|1"]);
  assert.deepEqual(reply(given).items, { "team|NHL|1": { at: 1, v: { name: "Here" } } });
});

test("the newest change wins, whichever side it comes from", () => {
  const teams = family("team|", { "team|A|1": 1 });
  const book = emptyBook();
  look(book, [teams.line], NOW);
  teams.held["team|A|1"] = 2;
  look(book, [teams.line], NOW + 10);
  assert.deepEqual(book.items["team|A|1"], { at: NOW + 10, v: 2 });

  merge(book, [teams.line], { "team|A|1": { at: NOW + 5, v: 3 } }, NOW + 20);
  assert.equal(teams.held["team|A|1"], 2, "older loses");
  merge(book, [teams.line], { "team|A|1": { at: NOW + 10, v: 3 } }, NOW + 20);
  assert.equal(teams.held["team|A|1"], 2, "the same moment keeps this side's own");
  merge(book, [teams.line], { "team|A|1": { at: NOW + 15, v: 3 } }, NOW + 20);
  assert.equal(teams.held["team|A|1"], 3);
  // Taking a value in is not a change made here.
  assert.equal(look(book, [teams.line], NOW + 30), false);
  assert.equal(book.items["team|A|1"].at, NOW + 15);
});

test("what is taken off stays off, and is forgotten after 90 days", () => {
  const teams = family("team|", { "team|A|1": 1 });
  const book = emptyBook();
  look(book, [teams.line], NOW);
  delete teams.held["team|A|1"];
  look(book, [teams.line], NOW + 10);
  assert.deepEqual(book.items["team|A|1"], { at: NOW + 10, v: null });

  const stale = syncAnswer(
    host(book, [teams.line]),
    { v: 1, items: { "team|A|1": { at: 1, v: 1 } } },
    NOW + 20,
  );
  assert.deepEqual(teams.held, {}, "an older copy does not bring it back");
  assert.deepEqual(reply(stale).items["team|A|1"], { at: NOW + 10, v: null });

  merge(book, [teams.line], {}, NOW + 89 * DAY);
  assert.ok(book.items["team|A|1"]);
  merge(book, [teams.line], {}, NOW + 91 * DAY);
  assert.equal(book.items["team|A|1"], undefined);
});

test("a removal from the phone reaches the store", () => {
  const teams = family("team|", { "team|A|1": 1 });
  const book = emptyBook();
  syncAnswer(
    host(book, [teams.line]),
    { v: 1, items: { "team|A|1": { at: NOW - 5, v: null } } },
    NOW,
  );
  assert.deepEqual(teams.held, {});
});

test("values nobody here understands are kept and passed on untouched", () => {
  const book = emptyBook();
  const value = { deep: [1, { a: null }], text: "é" };
  merge(book, [], { "later|thing": { at: 50, v: value } }, NOW);
  const given = reply(syncAnswer(host(book, []), { v: 1, items: {} }, NOW));
  assert.deepEqual(given.items["later|thing"], { at: 50, v: value });
  // A look never takes them for something removed here.
  assert.equal(look(book, [family("team|").line], NOW + 5) && !!book.items["later|thing"].v, true);

  // An update that does know the value takes up what was passed on.
  let shown: Json = "own";
  const line = one(
    "later|thing",
    "own",
    () => shown,
    (next) => void (shown = next),
  );
  look(book, [line], NOW + 10);
  assert.deepEqual(shown, value);
  assert.equal(book.items["later|thing"].at, 50);
});

test("a setting is only sent once it was changed, also back to how it started", () => {
  let on: Json = false;
  const line = one(
    "pref|x",
    false,
    () => on,
    (value) => void (on = value === true),
  );
  const book = emptyBook();
  look(book, [line], NOW);
  assert.deepEqual(book.items, {});
  on = true;
  look(book, [line], NOW + 1);
  on = false;
  look(book, [line], NOW + 2);
  assert.deepEqual(book.items["pref|x"], { at: NOW + 2, v: false });
});

test("a store that can't answer yet, or keeps a value its own way, is not a change", () => {
  let ready = false;
  const held: Record<string, Json> = { "live.fav|a|1": 1 };
  const loading: SyncLine = {
    key: "live.fav|",
    read: () => (ready ? held : null),
    write: () => {},
  };
  let mode: Json = "paged";
  const lossy = one(
    "mode",
    "paged",
    () => mode,
    (value) => void (mode = value === "strip" ? "long" : "paged"),
  );
  const book = emptyBook();
  look(book, [loading, lossy], NOW);
  assert.deepEqual(book.lines, ["mode"]);
  merge(book, [loading, lossy], { mode: { at: 9, v: "strip" } }, NOW);
  assert.equal(mode, "long");
  look(book, [loading, lossy], NOW + 5);
  assert.deepEqual(book.items.mode, { at: 9, v: "strip" });
  ready = true;
  look(book, [loading, lossy], NOW + 6);
  ready = false;
  look(book, [loading, lossy], NOW + 7);
  assert.equal(book.items["live.fav|a|1"].v, 1);
});

test("what could not be placed is offered again, and one broken store harms no other", () => {
  const channels = new Set<string>();
  const held: Record<string, Json> = {};
  const line: SyncLine = {
    key: "live.fav|",
    retry: true,
    read: () => ({ ...held }),
    write: (changes) => {
      for (const [key, value] of Object.entries(changes)) if (channels.has(key)) held[key] = value;
    },
  };
  const broken: SyncLine = {
    key: "bad|",
    read: () => ({}),
    write: () => {
      throw new Error("no room");
    },
  };
  const book = emptyBook();
  const warn = console.warn;
  console.warn = () => {};
  merge(
    book,
    [broken, line],
    { "bad|1": { at: 5, v: 1 }, "live.fav|a": { at: 5, v: 1 } },
    NOW,
  );
  console.warn = warn;
  assert.deepEqual(held, {});
  channels.add("live.fav|a");
  look(book, [line], NOW + 1);
  assert.deepEqual(held, { "live.fav|a": 1 });
  assert.equal(book.items["live.fav|a"].at, 5);
});

test("a clock ahead can't win for ever, and odd items are left out", () => {
  const items = readItems(
    {
      ok: { at: NOW + DAY, v: 1 },
      "": { at: 1, v: 1 },
      ["k".repeat(301)]: { at: 1, v: 1 },
      "line\nbreak": { at: 1, v: 1 },
      bare: 4,
      late: { at: "1", v: 1 },
      negative: { at: -1, v: 1 },
      none: { at: 1 },
      huge: { at: 1, v: "x".repeat(65 * 1024) },
    },
    NOW,
  );
  assert.deepEqual(items, { ok: { at: NOW, v: 1 } });
  assert.deepEqual(readBook("not json", NOW), emptyBook());
  assert.equal(canonical({ b: 1, a: [null, "x"] }), canonical({ a: [null, "x"], b: 1 }));
});

test("the request is checked, and the book never grows past 2,000 values", () => {
  const ask = (body: Record<string, unknown>) =>
    syncAnswer(host(emptyBook(), []), body, NOW).status;
  assert.equal(ask({ items: {} }), 400);
  assert.equal(ask({ v: 1 }), 400);
  assert.equal(ask({ v: 1, items: [] }), 400);
  const many = Object.fromEntries(
    Array.from({ length: 2001 }, (_, i) => [`k|${i}`, { at: 1, v: 1 }]),
  );
  assert.equal(ask({ v: 1, items: many }), 400);

  const book = emptyBook();
  const teams = family("team|", { "team|A|1": 1 });
  look(book, [teams.line], NOW);
  delete many["k|0"];
  merge(book, [teams.line], readItems(many, NOW), NOW);
  assert.equal(Object.keys(book.items).length, 2000);
  assert.ok(book.items["team|A|1"], "what is in use here stays");
});

test("two devices signed in to Stremio leave progress and the watchlist to it", () => {
  const watch = family("watch|", { "watch|tt1|tt1": 1 });
  const body = { v: 1, stremio: true, items: { "watch|tt2|tt2": { at: 5, v: 2 } } };
  const both = reply(syncAnswer(host(emptyBook(), [watch.line], true), body, NOW));
  assert.deepEqual(both.items, {});
  assert.equal(both.stremio, true);
  assert.deepEqual(Object.keys(watch.held), ["watch|tt1|tt1"]);
  const single = reply(syncAnswer(host(emptyBook(), [watch.line]), body, NOW));
  assert.deepEqual(Object.keys(single.items), ["watch|tt1|tt1"]);
  assert.ok(watch.held["watch|tt2|tt2"]);
});

test("a phone can ask for part of it, and names what it holds instead of sending it", () => {
  const teams = family("team|", { "team|A|1": 1, "team|A|2": 2 });
  const lists = family("list|", { "list|x": 1 });
  const book = emptyBook();
  const given = reply(
    syncAnswer(
      host(book, [teams.line, lists.line]),
      {
        v: 1,
        items: { "list|y": { at: 3, v: 1 } },
        only: ["team|"],
        have: { "team|A|1": 1, "team|A|3": 9, "theme.art|user:x": 9, "list|z": 9 },
      },
      NOW,
    ),
  );
  assert.deepEqual(Object.keys(given.items), ["team|A|2"]);
  assert.deepEqual(given.want, ["team|A|3"]);
  assert.equal(lists.held["list|y"], undefined);
});

test("large pictures travel one at a time and stay out of the book", () => {
  const art = new Map([
    ["theme.art|a", "A".repeat(300_000)],
    ["theme.art|b", "B".repeat(300_000)],
  ]);
  const line: SyncLine = {
    key: "theme.art|",
    read: () => Object.fromEntries([...art].map(([key, text]) => [key, text.slice(0, 4)])),
    load: (key) => art.get(key),
    write: (changes) => {
      for (const [key, value] of Object.entries(changes)) art.set(key, String(value));
    },
  };
  const book = emptyBook();
  const first = reply(syncAnswer(host(book, [line]), { v: 1, items: {} }, NOW));
  assert.deepEqual(Object.keys(first.items), ["theme.art|a"]);
  assert.equal(first.more, true);
  const next = reply(
    syncAnswer(host(book, [line]), { v: 1, items: {}, have: { "theme.art|a": 1 } }, NOW),
  );
  assert.deepEqual([Object.keys(next.items), next.more], [["theme.art|b"], false]);
  syncAnswer(
    host(book, [line]),
    { v: 1, items: { "theme.art|c": { at: 9, v: "C".repeat(400_000) } } },
    NOW,
  );
  assert.equal(art.get("theme.art|c")?.length, 400_000);
  assert.ok(JSON.stringify(book).length < 1000);
  // Without a place for pictures they are neither kept nor asked for.
  const bare = emptyBook();
  merge(bare, [], { "theme.art|c": { at: 9, v: "C" } }, NOW);
  assert.deepEqual(bare.items, {});
});

function stores() {
  let settings = { ...DEFAULT } as Settings;
  let sports = { leagues: [], teams: [], home: {} } as ReturnType<SyncStores["sports"]>;
  let esports: ReturnType<SyncStores["esports"]> = [];
  let twitch: ReturnType<SyncStores["twitch"]> = [];
  let manga = { language: "", autoNext: true, modes: {}, directions: {} } as ReturnType<
    SyncStores["manga"]
  >;
  let groups: ReturnType<SyncStores["groups"]> = {};
  let lists: ReturnType<SyncStores["lists"]> = [];
  const favorites = new Map<string, ReturnType<SyncStores["favorites"]> extends Iterable<infer T> ? T : never>();
  let watchlist: ReturnType<SyncStores["watchlist"]> = [];
  let watching: ReturnType<SyncStores["watching"]> = [];
  const channels = new Map<string, ReturnType<SyncStores["channels"]>>();
  const known: Record<string, string> = { NHL: "hockey", PREM_RUGBY: "rugby", NBA: "basketball" };
  const self: SyncStores = {
    settings: () => settings,
    update: (patch) => void (settings = { ...settings, ...patch }),
    sports: () => sports,
    saveSports: (next) => void (sports = next),
    league: (key) => (known[key] ? { group: known[key] } : undefined),
    esports: () => esports,
    toggleEsports: (team) => {
      const rest = esports.filter((held) => held.name !== team.name);
      esports = rest.length < esports.length ? rest : [...esports, team];
    },
    twitch: () => twitch,
    toggleTwitch: (channel) => {
      const rest = twitch.filter((held) => held.login !== channel.login);
      twitch = rest.length < twitch.length ? rest : [...twitch, channel];
    },
    manga: () => manga,
    saveManga: (patch) => void (manga = { ...manga, ...patch }),
    playlists: () => new Map([["own-id", "feed"]]),
    channels: (id) => channels.get(id) ?? [],
    favorites: () => favorites.values(),
    toggleFavorite: (channel) => {
      if (!favorites.delete(channel.id))
        favorites.set(channel.id, { ...channel, sourceId: channel.id.split("::")[0] });
    },
    groups: () => groups,
    saveGroups: (id, next) => void (groups = { ...groups, [id]: next }),
    lists: () => lists,
    putList: (id, next) => {
      lists = lists.filter((list) => list.id !== id);
      if (next) lists.push({ id, createdAt: 0, updatedAt: 0, ...next });
    },
    watchlist: () => watchlist,
    setWatchlist: (entry, on) => {
      watchlist = watchlist.filter((held) => held.id !== entry.id);
      if (on) watchlist.push({ ...entry, type: entry.type as "movie", addedAt: 7 });
    },
    watching: () => watching,
    saveWatching: (entry) =>
      void (watching = [entry, ...watching.filter((held) => held.id !== entry.id)]),
    clearWatching: (id) => void (watching = watching.filter((held) => held.id !== id)),
    playing: () => null,
  };
  return { self, channels, favorites };
}

const team = { id: "5", name: "Blue Foxes", abbr: "BLU", logo: "https://img.example/fox.png" };

test("sports: teams, leagues, calendars, rows, esports and channels land in their stores", () => {
  const { self } = stores();
  const lines = syncLines(self);
  const book = emptyBook();
  syncAnswer(
    host(book, lines),
    {
      v: 1,
      items: {
        "team|NHL|5": { at: 1, v: { ...team, leagueKey: "NHL", group: "x" } },
        "team|MADEUP|6": { at: 1, v: { ...team, id: "6", leagueKey: "MADEUP", group: "x" } },
        "league|PREMRUGBY": { at: 1, v: { n: 1 } },
        "league|NHL": { at: 1, v: { n: 0 } },
        "league|MADEUP": { at: 1, v: { n: 2 } },
        "sports.chosen": { at: 1, v: true },
        "sports.calendar|skating": { at: 1, v: true },
        "sports.hidden|upcoming": { at: 1, v: true },
        "sports.only": { at: 1, v: true },
        "esports|lol|madeup": {
          at: 1,
          v: { game: "lol", id: "9", name: "Team Madeup", logo: "http://plain.example/x.png" },
        },
        "twitch|some_channel": { at: 1, v: { name: "Some Channel" } },
        "twitch|not a login": { at: 1, v: { name: "x" } },
      },
    },
    NOW,
  );
  assert.deepEqual(
    self.sports().teams.map((held) => [held.id, held.group]),
    [["5", "hockey"]],
  );
  assert.deepEqual(self.settings().sportsLeagues, [
    "NHL",
    "PREM_RUGBY",
    "FIGURE_SKATING",
    "SPEED_SKATING",
    "SHORT_TRACK",
  ]);
  assert.deepEqual(self.settings().sportsHiddenRows, ["coming"]);
  assert.equal(self.settings().sportsOnlyMyTeams, true);
  assert.deepEqual(self.esports(), [{ game: "lol", id: "9", name: "Team Madeup", logo: "" }]);
  assert.deepEqual(self.twitch(), [{ login: "some_channel", name: "Some Channel" }]);
  // Nothing of that is sent back as a change made here.
  look(book, lines, NOW + 1);
  assert.deepEqual(
    Object.values(book.items).filter((item) => item.at > 1),
    [],
  );
  // The league this app doesn't know still reaches the next phone.
  assert.deepEqual(book.items["league|MADEUP"], { at: 1, v: { n: 2 } });

  self.update({ sportsLeagues: self.settings().sportsLeagues.filter((key) => key !== "NHL") });
  look(book, lines, NOW + 2);
  assert.equal(book.items["league|NHL"].v, null);
  assert.equal(book.items["league|PREMRUGBY"].at, 1, "the others only moved up");
});

test("sports: the starter leagues are not sent as a choice", () => {
  const { self } = stores();
  const book = emptyBook();
  look(book, syncLines(self), NOW);
  assert.deepEqual(book.items, {});
});

test("live TV: favorites wait for their channels and match by stream, guide id or name", () => {
  const { self, channels, favorites } = stores();
  const lines = syncLines(self);
  const book = emptyBook();
  const item = (key: string, name: string) => ({ [key]: { at: 5, v: { name, n: 0 } } });
  syncAnswer(
    host(book, lines),
    {
      v: 1,
      items: {
        ...item("live.fav|feed|x:77", "One"),
        ...item("live.fav|feed|t:two.tv", "Two HD"),
        ...item("live.fav|other|x:1", "Elsewhere"),
        "live.group|feed|Kids|Fun": { at: 5, v: { hidden: true, pinned: false } },
      },
    },
    NOW,
  );
  assert.equal(favorites.size, 0);
  assert.deepEqual(self.groups()["own-id"], { hidden: ["Kids|Fun"], pinned: [] });
  const channel = (id: string, name: string, tvgId: string | null) => ({
    id,
    name,
    tvgId,
    logo: null,
    group: null,
    url: "u",
    catchupSource: null,
    durationSec: null,
    attrs: {},
  });
  channels.set("own-id", [
    channel("own-id::xt::77", "One", "one.tv"),
    channel("own-id::two.tv::1", "Two", "two.tv"),
    channel("own-id::two.tv::2", "Two HD", "two.tv"),
  ]);
  look(book, lines, NOW + 1);
  assert.deepEqual([...favorites.keys()].sort(), ["own-id::two.tv::2", "own-id::xt::77"]);
  // Taking a channel list away here is not taking its favorites off everywhere.
  const gone = syncLines({ ...self, playlists: () => new Map() });
  look(book, gone, NOW + 2);
  assert.ok(book.items["live.fav|feed|x:77"].v);
  assert.ok(book.items["live.group|feed|Kids|Fun"].v);
  assert.equal(channelKey(channel("a::b::1", " News ", null)), "n:news");
});

test("lists, watchlist, progress, manga and languages", () => {
  const { self } = stores();
  self.putList("AB-1", {
    name: "Mine",
    items: [{ id: "m1", type: "manga", name: "A Manga", addedAt: 0 }],
  });
  self.saveWatching({
    id: "tt7",
    type: "series",
    name: "A Show",
    poster: "https://rated.example/key123/poster.jpg",
    season: 1,
    episode: 2,
    positionMs: 60_000,
    durationMs: 600_000,
    t: 1000,
  });
  const lines = syncLines(self);
  const book = emptyBook();
  const given = reply(
    syncAnswer(
      host(book, lines),
      {
        v: 1,
        items: {
          "list|ab-1": {
            at: 9,
            v: { name: "Mine", items: [{ id: "tt1", type: "movie", name: "A Film", poster: "" }] },
          },
          "watchlist|tt2": { at: 9, v: { type: "series", name: "Another", poster: "" } },
          "watch|tt8|tt8:3:4": {
            at: 9,
            v: { type: "series", name: "Third", poster: "", position: 30, duration: 300 },
          },
          "watch|tt9|tt9": {
            at: 9,
            v: { type: "movie", name: "Wrong", poster: "", position: 500, duration: 300 },
          },
          "manga.layout|a:30": { at: 9, v: { mode: "strip", dir: "ltr" } },
          "pref|audioLanguages": { at: 9, v: ["ja", "en"] },
        },
      },
      NOW,
    ),
  );
  assert.deepEqual(
    self.lists().map((list) => [list.id, list.items.map((held) => held.id)]),
    [["AB-1", ["tt1", "m1"]]],
  );
  assert.deepEqual(
    self.watchlist().map((held) => held.id),
    ["tt2"],
  );
  const third = self.watching()[0];
  assert.deepEqual([third.id, third.season, third.episode, third.positionMs], ["tt8", 3, 4, 30000]);
  assert.equal(self.watching().length, 2);
  assert.deepEqual(self.manga().modes, { "a:30": "strip" });
  assert.deepEqual(self.settings().preferredAudioLangs, ["Japanese", "English"]);
  // The place kept here carries its own moment, and no address with a key in it.
  assert.deepEqual(given.items["watch|tt7|tt7:1:2"], {
    at: 1000,
    v: { type: "series", name: "A Show", poster: "", position: 60, duration: 600 },
  });
  assert.equal(languageCode("German"), "de");
});

test("a channel list is known by host and user name, never by its login", async () => {
  const xtream = playlistIdentity({
    id: "1",
    name: "a",
    url: "",
    kind: "xtream",
    xtream: { server: "http://TV.example:8080/", username: "sam", password: "pw" },
  });
  const address = "http://tv.example:8080/get.php?username=sam&password=pw&type=m3u";
  assert.equal(xtream, "tv.example:8080\nsam");
  assert.equal(playlistIdentity({ id: "2", name: "b", url: address }), xtream);
  assert.equal(
    playlistIdentity({ id: "3", name: "c", url: "https://lists.example/us.m3u?token=s" }),
    "lists.example\n/us.m3u",
  );
  assert.equal(playlistIdentity({ id: "4", name: "d", url: "file:///x.m3u" }), null);
  // Harbor on the iPhone and Apple TV must arrive at the same key.
  assert.equal(await playlistKey(xtream!), "5ab00b62d59ee90338cb2bc2");
});
