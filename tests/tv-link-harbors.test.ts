import assert from "node:assert/strict";
import test from "node:test";
import {
  harborPlay,
  HarborSender,
  readHarbors,
  type Harbor,
  type HarborPlay,
} from "../src/lib/tv-link/harbors";
import type { LinkMonitor } from "../src/lib/tv-link/monitor";
import { LinkPairing } from "../src/lib/tv-link/pairing";
import { findHarbors, askHarbor, startLink, type HarborAsk } from "../src/lib/tv-link/port";
import {
  createLinkRouter,
  titleIdHere,
  type LinkGate,
  type LinkOpen,
} from "../src/lib/tv-link/router";
import type { LinkAnswer, LinkDevice } from "../src/lib/tv-link/types";
import type { PlayerSrc } from "../src/lib/view";

const ROW = { id: "other-tv-1", name: "Den", kind: "mac", host: "192.168.1.5", port: 41000 };
const DEN = ROW as Harbor;

/** The Harbor that receives: its real pairing and its real router. */
function receiver(gate: LinkGate = "open") {
  const opened: LinkOpen[] = [];
  const shown: string[] = [];
  const devices: LinkDevice[] = [];
  const asked: HarborAsk[] = [];
  const state = { gate, clock: 1_000_000, away: false };
  const pairing = new LinkPairing({
    show: (code) => void (code && shown.push(code.device)),
    add: async (id, name) => {
      devices.push({ id, name, tokenHash: `token-${devices.length}`, pairedAt: 0 });
      return devices[devices.length - 1].tokenHash;
    },
    paired: () => {},
    now: () => state.clock,
    code: () => "0420",
  });
  const never = () => {
    throw new Error("not asked for");
  };
  const router = createLinkRouter({
    info: () => ({ id: ROW.id, name: ROW.name }),
    pairing,
    device: async (token) => devices.find((d) => d.tokenHash === token) ?? null,
    monitor: {} as LinkMonitor,
    control: { press: never, page: never, volume: never, type: never, done: never },
    gate: () => state.gate,
    open: (request) => void opened.push(request),
    sync: never,
    vault: { offer: never, answer: never },
    manga: { sync: never, open: never, install: never },
  });
  let kept: string | null = null;
  const sender = new HarborSender({
    find: async () => ({ name: "Kitchen TV", harbors: [ROW, { ...ROW, id: "me-12345" }] }),
    ask: async (_to, ask): Promise<LinkAnswer> => {
      if (state.away) throw new Error("No answer.");
      asked.push(ask);
      return router.route({
        id: 1,
        method: ask.method,
        path: ask.path,
        query: "",
        authorization: ask.token ? `Bearer ${ask.token}` : "",
        body: ask.body,
      });
    },
    id: () => "me-12345",
    read: () => kept,
    save: (value) => {
      kept = value;
    },
  });
  return { sender, opened, shown, devices, asked, state, pairing, kept: () => kept };
}

const FILM: HarborPlay = { type: "movie", id: "tt0133093", name: "A Film", position: 1830 };

test("another Harbor plays a film only after its code was typed, from the same place", async () => {
  const den = receiver();
  assert.deepEqual(await den.sender.find(), [DEN]);
  assert.equal(den.sender.paired(DEN), false);
  const early = await den.sender.play(DEN, FILM);
  assert.equal(!early.ok && early.problem, "pair");
  assert.equal(den.asked.length, 0);

  assert.equal((await den.sender.askCode(DEN)).ok, true);
  assert.deepEqual(den.shown, ["Kitchen TV"]);
  const wrong = await den.sender.enterCode(DEN, "1111");
  assert.equal(!wrong.ok && wrong.problem, "code");
  assert.equal(den.sender.paired(DEN), false);
  assert.equal((await den.sender.enterCode(DEN, "0420")).ok, true);
  assert.equal(den.sender.paired(DEN), true);

  assert.equal((await den.sender.play(DEN, FILM)).ok, true);
  assert.deepEqual(den.opened, [
    {
      type: "movie",
      id: "tt0133093",
      title: "A Film",
      poster: null,
      season: null,
      episode: null,
      position: 1830,
    },
  ]);
  // It asked for no key, so it was never offered any login.
  assert.equal(
    den.asked.some((ask) => "key" in JSON.parse(ask.body)),
    false,
  );
});

test("a guess too many ends the code, and asking again too soon is refused", async () => {
  const den = receiver();
  await den.sender.askCode(DEN);
  for (let i = 0; i < 4; i++) await den.sender.enterCode(DEN, "1111");
  const last = await den.sender.enterCode(DEN, "1111");
  assert.equal(!last.ok && last.problem, "other");
  assert.equal((await den.sender.enterCode(DEN, "0420")).ok, false);
  const soon = await den.sender.askCode(DEN);
  assert.match(soon.ok ? "" : soon.message, /Too many tries/);
  den.pairing.end();
});

test("a kids profile, a missing profile and a forgotten device refuse", async () => {
  const den = receiver("kids");
  await den.sender.askCode(DEN);
  await den.sender.enterCode(DEN, "0420");
  const kids = await den.sender.play(DEN, FILM);
  assert.match(kids.ok ? "" : kids.message, /kids profile/);
  den.state.gate = "profile";
  const locked = await den.sender.play(DEN, FILM);
  assert.match(locked.ok ? "" : locked.message, /Choose a profile/);
  den.state.gate = "open";
  den.devices.length = 0;
  const forgotten = await den.sender.play(DEN, FILM);
  assert.equal(!forgotten.ok && forgotten.problem, "pair");
  assert.equal(den.sender.paired(DEN), false);
  assert.deepEqual(den.opened, []);
  den.state.away = true;
  const away = await den.sender.askCode(DEN);
  assert.match(away.ok ? "" : away.message, /isn't answering/);
});

function src(more: Partial<PlayerSrc>): PlayerSrc {
  return {
    meta: { id: "tt0133093", type: "movie", name: "A Film" },
    url: "https://debrid.example/secret-token/file.mkv",
    title: "file.mkv",
    ...more,
  } as PlayerSrc;
}

test("only the title travels, never where it is played from", () => {
  const film = harborPlay(
    src({
      meta: { id: "tt0133093", type: "movie", name: "A Film", poster: "https://k.example/key/p" },
    }),
    99.7,
  );
  assert.deepEqual(film, { type: "movie", id: "tt0133093", name: "A Film", position: 99 });
  const episode = { season: 2, episode: 5 };
  const show = { id: "tmdb:tv:1396", type: "series" as const, name: "A Show" };
  assert.equal(harborPlay(src({ meta: show, episode }), 0)?.videoId, "tmdb:tv:1396:2:5");
  // The IMDb id says the same to every Harbor.
  assert.equal(harborPlay(src({ meta: show, episode, imdbId: "tt0903747" }), 0)?.id, "tt0903747");
  const anime = { id: "kitsu:1376", type: "anime" as const, name: "An Anime" };
  assert.deepEqual(harborPlay(src({ meta: anime, episode: { season: 1, episode: 7 } }), 0), {
    type: "anime",
    id: "kitsu:1376",
    videoId: "kitsu:1376:7",
    name: "An Anime",
  });
  // Nothing another Harbor could look up.
  const file = { id: "local:/Users/me/clip.mkv", type: "movie" as const, name: "clip" };
  assert.equal(harborPlay(src({ meta: file }), 0), null);
  assert.equal(harborPlay(src({ isLive: true }), 0), null);
  assert.equal(harborPlay(src({ meta: show }), 0), null);
});

test("what the network says is checked, and this device isn't in its own list", () => {
  const rows = [
    ROW,
    { ...ROW, name: "Den again" },
    { ...ROW, id: "me" },
    { ...ROW, id: "bad-port", port: 0 },
    { ...ROW, id: "apple-tv", name: "Attic", kind: undefined },
    null,
  ];
  assert.deepEqual(
    readHarbors(rows, "me").map((h) => [h.id, h.name, h.kind]),
    [
      ["apple-tv", "Attic", "appletv"],
      ["other-tv-1", "Den again", "mac"],
    ],
  );
  assert.deepEqual(readHarbors("nonsense", "me"), []);
});

test("a bare TMDB number becomes the film or the show it was sent as", () => {
  assert.equal(titleIdHere("tmdb:603", "movie", false), "tmdb:movie:603");
  assert.equal(titleIdHere("tmdb:1396", "series", true), "tmdb:tv:1396");
  assert.equal(titleIdHere("tmdb:movie:603", "movie", false), "tmdb:movie:603");
  assert.equal(titleIdHere("tt0133093", "movie", false), "tt0133093");
});

test("the television's port answers questions while it also serves", async () => {
  const said: Array<Record<string, unknown>> = [];
  const port = {
    onmessage: null as ((event: { data: string }) => void) | null,
    postMessage: (text: string) => {
      const m = JSON.parse(text) as Record<string, unknown>;
      said.push(m);
      const say = (data: unknown) =>
        queueMicrotask(() => port.onmessage?.({ data: JSON.stringify(data) }));
      if (m.c === "start") say({ t: "ready", port: 41000, name: "Den" });
      if (m.c === "find") say({ t: "found", id: m.id, name: "Den", harbors: [ROW] });
      if (m.c === "ask")
        say({ t: "answered", id: m.id, status: m.path === "/gone" ? 0 : 202, body: '{"a":1}' });
    },
  };
  const before = globalThis.window;
  Object.defineProperty(globalThis, "window", {
    value: { HarborLink: port },
    configurable: true,
  });
  try {
    const ports: number[] = [];
    const stop = startLink({
      id: "den",
      port: 0,
      onPort: (p) => void ports.push(p),
      route: async () => ({ status: 200, body: { hello: true } }),
    });
    assert.deepEqual(await findHarbors(), { name: "Den", harbors: [ROW], t: "found", id: 1 });
    const to = { host: ROW.host, port: ROW.port };
    const ask = { method: "POST", path: "/remote/v1/open", token: "t", body: "{}" };
    assert.deepEqual(await askHarbor(to, ask), { status: 202, body: { a: 1 } });
    await assert.rejects(askHarbor(to, { ...ask, path: "/gone" }));
    // A request of a phone is still answered in between.
    port.onmessage?.({ data: JSON.stringify({ t: "request", id: 9 }) });
    await new Promise((done) => setTimeout(done, 5));
    assert.deepEqual(said.at(-1), { c: "reply", id: 9, status: 200, body: '{"hello":true}' });
    assert.deepEqual(ports, [41000]);
    stop();
    assert.deepEqual(said.at(-1), { c: "stop" });
    // And it can send a film while it lets nobody in.
    assert.equal((await findHarbors()).name, "Den");
  } finally {
    Object.defineProperty(globalThis, "window", { value: before, configurable: true });
  }
});
