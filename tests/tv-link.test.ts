import assert from "node:assert/strict";
import test from "node:test";
import type { MangaFavEntry } from "../src/lib/manga-favorites";
import type { MangaProgressEntry } from "../src/lib/manga-progress";
import type { MangaListing } from "../src/lib/manga/directory";
import {
  noteChanges,
  placeManga,
  removalKeys,
  syncManga,
  toLocalId,
  toSharedId,
  type MangaShelf,
  type Removals,
} from "../src/lib/tv-link/manga";
import { LinkMonitor, publicArtwork } from "../src/lib/tv-link/monitor";
import { LinkPairing, type LinkCode } from "../src/lib/tv-link/pairing";
import {
  createLinkRouter,
  episodeOf,
  type LinkGate,
  type LinkOpen,
} from "../src/lib/tv-link/router";
import type { LinkTyping } from "../src/lib/tv-link/control";
import type { LinkDevice } from "../src/lib/tv-link/types";

type Binding = NonNullable<ReturnType<ConstructorParameters<typeof LinkMonitor>[0]["binding"]>>;

function player(calls: string[]): Binding {
  const snap = {
    status: "playing",
    buffering: false,
    durationSec: 2700,
    rate: 1,
    audioTracks: [
      { id: "a1", label: "English https://secret.host/x", kind: "audio", selected: true },
    ],
    subtitleTracks: [{ id: "s1", label: "English", kind: "subtitle", selected: false }],
  };
  return {
    bridge: {
      play: async () => void (calls.push("play"), (snap.status = "playing")),
      pause: () => void (calls.push("pause"), (snap.status = "paused")),
      seek: (to: number) => void calls.push(`seek ${to}`),
      setRate: (rate: number) => void calls.push(`rate ${rate}`),
      setAudioTrack: (id: string) => void calls.push(`audio ${id}`),
      setSubtitleTrack: (id: string | null) => void calls.push(`subtitle ${id}`),
    },
    snap,
    src: {
      meta: {
        id: "tt0903747",
        type: "series",
        name: "A Show",
        poster: "https://rated.example/key123/poster.jpg",
      },
      episode: { season: 2, episode: 5, name: "Five" },
      url: "https://debrid.example/secret/file.mkv",
      title: "file",
    },
    castDevice: null,
    hasNextEpisode: true,
    onNextEpisode: () => void calls.push("next"),
  } as unknown as Binding;
}

function setup(gate: LinkGate = "open") {
  const calls: string[] = [];
  const opened: LinkOpen[] = [];
  const shown: Array<LinkCode | null> = [];
  const devices: LinkDevice[] = [];
  let binding: Binding | null = player(calls);
  let clock = 1_000_000;
  let position = 100;
  let typing: LinkTyping | null = null;
  const monitor = new LinkMonitor({
    binding: () => binding,
    position: () => position,
    skip: () => null,
    stop: () => {
      binding = null;
    },
    typing: () => typing,
    now: () => clock,
  });
  const pairing = new LinkPairing({
    show: (code) => void shown.push(code),
    add: async (id, name) => {
      devices.push({ id, name, tokenHash: `token-${id}`, pairedAt: 0 });
      return `token-${id}`;
    },
    paired: () => {},
    now: () => clock,
    code: () => "0420",
  });
  const router = createLinkRouter({
    info: () => ({ id: "tv", name: "Den" }),
    pairing,
    device: async (token) => devices.find((d) => d.tokenHash === token) ?? null,
    monitor,
    control: {
      press: (key) => void calls.push(`key ${key}`),
      page: (page) => void calls.push(`page ${page}`),
      volume: (step) => void calls.push(`volume ${step}`),
      type: (text) => (typing ? ((typing.value = text), true) : false),
      done: () => {
        typing = null;
      },
    },
    gate: () => gate,
    open: (request) => void opened.push(request),
    sync: (body, device) => ({ status: 200, body: { by: device.id, v: body.v } }),
    vault: {
      offer: async (device) => `once-${device.id}`,
      answer: async () => ({ status: 200, body: { box: "sealed" } }),
    },
    manga: {
      sync: () => ({ reading: [] }),
      open: () => true,
      install: async (urls) => ({ added: urls }),
    },
    sleep: async (ms) => {
      clock += ms;
      position += ms / 1000;
    },
    now: () => clock,
  });
  const call = (path: string, body?: unknown, token = "token-iphone-123") => {
    const [route, query = ""] = path.split("?");
    return router.route({
      id: 1,
      method: body === undefined ? "GET" : "POST",
      path: `/remote/v1${route}`,
      query,
      authorization: token ? `Bearer ${token}` : "",
      body: body === undefined ? "" : JSON.stringify(body),
    });
  };
  const pair = async () => {
    await call("/pair/start", { deviceId: "iphone-123", deviceName: "Phone" });
    return call("/pair/finish", { deviceId: "iphone-123", code: "0420" });
  };
  return {
    calls,
    opened,
    shown,
    devices,
    call,
    pair,
    focus: (next: LinkTyping) => {
      typing = next;
    },
    move: (ms: number, seconds = ms / 1000) => {
      clock += ms;
      position += seconds;
    },
  };
}

test("a phone gets in only with the code on the TV", async () => {
  const tv = setup();
  assert.deepEqual((await tv.call("/info")).body, {
    app: "HarborTV",
    api: 1,
    sync: 1,
    id: "tv",
    name: "Den",
  });
  assert.equal((await tv.call("/state")).status, 401);
  assert.equal((await tv.call("/pair/start", { deviceId: "iphone-123" })).status, 200);
  assert.deepEqual(tv.shown, [{ code: "0420", device: "iPhone" }]);
  // Another phone may not replace the code being typed.
  assert.equal((await tv.call("/pair/start", { deviceId: "other-456" })).status, 429);
  const wrong = await tv.call("/pair/finish", { deviceId: "iphone-123", code: "1111" });
  assert.deepEqual([wrong.status, wrong.body.error], [403, "wrong-code"]);
  const right = await tv.call("/pair/finish", { deviceId: "iphone-123", code: "0420" });
  assert.equal(right.body.token, "token-iphone-123");
  assert.equal(tv.shown.at(-1), null);
  assert.equal((await tv.call("/state")).status, 200);
});

test("five wrong codes end the pairing, and codes are rationed", async () => {
  const tv = setup();
  await tv.call("/pair/start", { deviceId: "iphone-123" });
  const errors: unknown[] = [];
  for (let i = 0; i < 6; i++)
    errors.push((await tv.call("/pair/finish", { deviceId: "iphone-123", code: "9" })).body.error);
  assert.deepEqual(errors, [...Array(4).fill("wrong-code"), "expired", "expired"]);
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    tv.move(3_000);
    statuses.push((await tv.call("/pair/start", { deviceId: "iphone-123" })).status);
  }
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429, 429]);
  await tv.call("/pair/finish", { deviceId: "iphone-123", code: "0420" });
});

test("what plays is told without the stream's address or anybody's key", async () => {
  const tv = setup();
  await tv.pair();
  const text = JSON.stringify((await tv.call("/state")).body);
  assert.ok(!/secret|key123|debrid/.test(text), text);
  const state = JSON.parse(text).player;
  assert.equal(state.title, "A Show");
  assert.equal(state.subtitle, "S2 E5 · Five");
  assert.equal(state.videoId, "tt0903747:2:5");
  assert.equal(state.artwork, "https://images.metahub.space/poster/medium/tt0903747/img");
  assert.equal(publicArtwork("https://image.tmdb.org/a.jpg?key=1"), "https://image.tmdb.org/a.jpg");
});

test("the number moves on changes, not on the clock, and a waiting phone hears of them", async () => {
  const tv = setup();
  await tv.pair();
  const first = (await tv.call("/state")).body;
  tv.move(10_000);
  const same = (await tv.call("/state")).body;
  assert.equal(same.rev, first.rev);
  tv.move(100, 300);
  assert.notEqual((await tv.call("/state")).body.rev, first.rev);
  const now = (await tv.call("/state")).body.rev;
  const waited = await tv.call(`/state?since=${now}&wait=2`);
  assert.equal(waited.body.rev, now);
  const after = await tv.call("/command", { command: "pause" });
  assert.equal((after.body.player as { paused: boolean }).paused, true);
  assert.notEqual(after.body.rev, now);
});

test("commands reach the player and nonsense doesn't", async () => {
  const tv = setup();
  await tv.pair();
  for (const body of [
    { command: "toggle" },
    { command: "seek", value: 99_999 },
    { command: "audio", id: "a1" },
    { command: "subtitle", id: "" },
    { command: "next" },
  ])
    assert.equal((await tv.call("/command", body)).status, 200);
  assert.deepEqual(tv.calls, ["pause", "seek 2700", "audio a1", "subtitle null", "next"]);
  for (const body of [
    { command: "seek" },
    { command: "seek", value: true },
    { command: "rate", value: 99 },
    { command: "audio", id: "zz" },
    { command: "format" },
  ])
    assert.equal((await tv.call("/command", body)).status, 400);
  await tv.call("/command", { command: "stop" });
  assert.equal((await tv.call("/command", { command: "play" })).status, 409);
});

test("a phone presses the remote's keys with or without something playing", async () => {
  const tv = setup();
  assert.equal((await tv.call("/command", { command: "key", id: "up" })).status, 401);
  await tv.pair();
  const state = (await tv.call("/state")).body;
  assert.equal(state.keys, true);
  await tv.call("/command", { command: "stop" });
  for (const body of [
    { command: "key", id: "down" },
    { command: "key", id: "select" },
    { command: "page", id: "movies" },
    { command: "volume", value: 5 },
    { command: "volume", value: -1 },
    { command: "volume", value: 0 },
  ])
    assert.equal((await tv.call("/command", body)).status, 200);
  assert.deepEqual(tv.calls, [
    "key down",
    "key select",
    "page movies",
    "volume 1",
    "volume -1",
    "volume 0",
  ]);
  assert.equal((await tv.call("/command", { command: "key", id: "power" })).status, 400);
  assert.equal((await tv.call("/command", { command: "page", id: "player" })).status, 400);
});

test("typing on the phone fills the field under the ring and tells when there is one", async () => {
  const tv = setup();
  await tv.pair();
  assert.equal((await tv.call("/command", { command: "text", text: "dune" })).status, 409);
  const before = (await tv.call("/state")).body;
  assert.equal(before.typing, undefined);
  tv.focus({ label: "Search", secret: false, value: "" });
  const asked = (await tv.call("/state")).body;
  assert.ok(Number(asked.rev) > Number(before.rev));
  const typed = await tv.call("/command", { command: "text", text: "du\nne" });
  assert.deepEqual(typed.body.typing, { label: "Search", secret: false, value: "dune" });
  assert.equal((await tv.call("/command", { command: "text", text: 4 })).status, 400);
  const done = await tv.call("/command", { command: "textDone" });
  assert.equal(done.body.typing, undefined);
});

test("a film or episode opens where the phone left it, but not on a kids profile", async () => {
  const tv = setup();
  await tv.pair();
  const body = {
    type: "series",
    id: "tt0903747",
    name: "A Show",
    videoId: "tt0903747:2:5",
    position: 60,
  };
  assert.equal((await tv.call("/open", body)).status, 202);
  assert.deepEqual(tv.opened, [
    {
      type: "series",
      id: "tt0903747",
      title: "A Show",
      poster: null,
      season: 2,
      episode: 5,
      position: 60,
    },
  ]);
  assert.equal((await tv.call("/open", { ...body, type: "tv" })).status, 400);
  assert.deepEqual(episodeOf("kitsu:1376:12"), { season: 1, episode: 12 });
  assert.equal(episodeOf("tt0111161"), null);
  for (const [gate, status] of [
    ["kids", 403],
    ["profile", 409],
  ] as const) {
    const closed = setup(gate);
    await closed.pair();
    assert.equal((await closed.call("/open", body)).status, status);
    assert.equal((await closed.call("/manga/sync", {})).status, status);
  }
});

function shelfOf(start: { reading?: MangaProgressEntry[]; follows?: MangaFavEntry[] } = {}) {
  let reading = start.reading ?? [];
  let follows = start.follows ?? [];
  let removals: Removals = {};
  const links = new Map<string, MangaListing>();
  const shelf: MangaShelf = {
    reading: () => reading,
    saveReading: (entry) => void (reading = [entry, ...reading.filter((e) => e.id !== entry.id)]),
    dropReading: (id) => void (reading = reading.filter((e) => e.id !== id)),
    follows: () => follows,
    addFollow: (entry) => void (follows = [...follows, { ...entry, addedAt: 1 }]),
    dropFollow: (entry) => void (follows = follows.filter((e) => e.id !== entry.id)),
    removals: () => removals,
    saveRemovals: (next) => void (removals = next),
    listing: (id) => links.get(id) ?? null,
    link: (id, listing) => void links.set(id, listing),
    sources: () => new Set(["sx-comix"]),
  };
  return shelf;
}

const place = (patch: Partial<MangaProgressEntry> = {}): MangaProgressEntry => ({
  id: "sx-comix::one",
  title: "One",
  chapterId: "c3",
  chapterNumber: "3",
  chapterLabel: "Chapter 3",
  page: 5,
  totalPages: 20,
  updatedAt: 5_000,
  ...patch,
});

test("ids carry over between the two apps", () => {
  assert.equal(toLocalId("sx:comix~a~b"), "sx-comix::a~b");
  assert.equal(toSharedId("sx-comix::a~b"), "sx:comix~a~b");
  assert.equal(toLocalId("mangadex~1"), null);
  assert.equal(toSharedId("suwayomi-1::7"), null);
});

test("the newer reading place wins on both sides", () => {
  const shelf = shelfOf({ reading: [place()] });
  const sent = (at: number, chapter: string) => ({
    reading: [
      {
        id: "sx:comix~one",
        title: "One",
        at,
        chapter,
        label: `Chapter ${chapter}`,
        page: 0,
        pages: 30,
      },
    ],
  });
  const older = syncManga(sent(4_000, "2"), shelf, 10_000);
  assert.deepEqual(older.reading, [
    {
      title: "One",
      at: 5_000,
      id: "sx:comix~one",
      chapter: "3",
      label: "Chapter 3",
      page: 4,
      pages: 20,
      done: false,
    },
  ]);
  syncManga(sent(9_000, "4"), shelf, 10_000);
  const [entry] = shelf.reading();
  assert.deepEqual([entry.chapterNumber, entry.page, entry.updatedAt], ["4", 1, 9_000]);
  // A phone with its clock ahead can't claim the future.
  syncManga(sent(99_000, "5"), shelf, 10_000);
  assert.equal(shelf.reading()[0].updatedAt, 10_000);
});

test("a title from a source this TV lacks is kept by its AniList entry", () => {
  const shelf = shelfOf();
  const answer = syncManga(
    {
      reading: [{ al: 30013, mal: 13, title: "Two", at: 1_000, chapter: "7", page: 2, pages: 10 }],
      follows: [
        { al: 30013, title: "Two", at: 900, cover: "https://s4.anilist.co/x.jpg" },
        { id: "sx:elsewhere~9", title: "Nowhere", at: 900 },
      ],
    },
    shelf,
    10_000,
  );
  assert.equal(shelf.reading()[0].id, "al::30013");
  assert.equal(shelf.listing("al::30013")?.key, "a:30013");
  assert.deepEqual(
    shelf.follows().map((f) => f.id),
    ["al::30013"],
  );
  assert.deepEqual(answer.follows, [
    { title: "Two", at: 1, al: 30013, mal: 13, cover: "https://s4.anilist.co/x.jpg" },
  ]);
  assert.deepEqual(answer.extensions, ["comix"]);
  // Asking again changes nothing.
  syncManga({ follows: [{ al: 30013, title: "Two", at: 900 }] }, shelf, 11_000);
  assert.equal(shelf.follows().length, 1);
});

test("what was taken off on either side stays off", () => {
  const follow: MangaFavEntry = { id: "sx-comix::one", title: "One", addedAt: 2_000 };
  const shelf = shelfOf({ reading: [place()], follows: [follow] });
  syncManga({ removed: { "f|sx:comix~one": 3_000, "r|sx:comix~one": 4_000 } }, shelf, 10_000);
  assert.equal(shelf.follows().length, 0);
  // Read again after the phone took it off.
  assert.equal(shelf.reading().length, 1);

  const names = [removalKeys(shelf, "r", "sx-comix::one")];
  const removals = noteChanges(names, [], shelf.removals(), 12_000);
  assert.equal(removals?.["r|sx:comix~one"], 12_000);
  shelf.saveRemovals(removals!);
  shelf.dropReading("sx-comix::one");
  const back = {
    reading: [{ id: "sx:comix~one", title: "One", at: 11_000, chapter: "3", page: 1, pages: 9 }],
  };
  syncManga(back, shelf, 13_000);
  assert.equal(shelf.reading().length, 0);
  assert.equal(noteChanges([], names, shelf.removals(), 14_000)?.["r|sx:comix~one"], undefined);
  assert.equal(noteChanges(names, names, {}, 1), null);
});

test("a chapter sent to the TV is first in line there", () => {
  const shelf = shelfOf({ reading: [place()] });
  const listing = placeManga(
    {
      id: "sx:comix~one",
      al: 5,
      title: "One",
      at: 1,
      chapter: "9",
      label: "Chapter 9",
      page: 3,
      pages: 12,
    },
    shelf,
    20_000,
  );
  assert.equal(listing?.key, "a:5");
  const [entry] = shelf.reading();
  assert.deepEqual([entry.chapterNumber, entry.page, entry.totalPages], ["9", 4, 12]);
  assert.equal(placeManga({ title: "No name to go by" }, shelf), null);
});

test("while watching together the phone's pause and seek go through the room", async () => {
  const calls: string[] = [];
  const binding = player(calls);
  binding.room = {
    playPause: () => void calls.push("room toggle"),
    seekTo: (to) => void calls.push(`room seek ${to}`),
  };
  const monitor = new LinkMonitor({
    binding: () => binding,
    position: () => 100,
    skip: () => null,
    stop: () => {},
    now: () => 1_000_000,
  });
  assert.equal(await monitor.perform("play", null, null), null);
  assert.deepEqual(calls, [], "already playing, so nobody in the room is disturbed");
  assert.equal(await monitor.perform("pause", null, null), null);
  assert.equal(await monitor.perform("seek", 300, null), null);
  assert.deepEqual(calls, ["room toggle", "room seek 300"]);
});

test("keeping in sync needs a paired phone, an open profile and the switch", async () => {
  const tv = setup();
  const body = { v: 1, items: {} };
  assert.equal((await tv.call("/sync", body)).status, 401);
  await tv.pair();
  assert.deepEqual((await tv.call("/sync", body)).body, { by: "iphone-123", v: 1 });
  assert.equal((await tv.call("/sync", body, "token-other")).status, 401);
  assert.equal((await tv.call("/sync")).status, 405);
  const large = await tv.call("/sync", { ...body, fill: "x".repeat(513 * 1024) });
  assert.equal(large.status, 413);
  tv.devices[0].sync = false;
  assert.deepEqual((await tv.call("/sync", body)).body, { error: "sync-off" });
  tv.devices[0].sync = undefined;

  // Logins need more than the token: a key shown while pairing, which an older phone has none of.
  assert.equal((await tv.call("/vault", undefined, "token-other")).status, 401);
  assert.deepEqual((await tv.call("/vault")).body, { error: "key" });
  tv.devices[0].key = "known";
  assert.deepEqual((await tv.call("/vault")).body, { pub: "once-iphone-123" });
  assert.deepEqual((await tv.call("/vault", {})).body, { box: "sealed" });

  for (const [gate, status, error] of [
    ["profile", 409, "profile"],
    ["kids", 403, "kids"],
  ] as const) {
    const closed = setup(gate);
    await closed.pair();
    const refused = await closed.call("/sync", body);
    assert.deepEqual([refused.status, refused.body.error], [status, error]);
    closed.devices[0].key = "known";
    assert.equal((await closed.call("/vault")).status, status);
  }
});
