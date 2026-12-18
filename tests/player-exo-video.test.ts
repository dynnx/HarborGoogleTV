import "./_localstorage-stub.ts";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { afterEach } from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=host></div>", { pretendToBeVisual: true });
const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.self = dom.window;
g.document = dom.window.document;
for (const name of ["Event", "EventTarget", "HTMLElement", "MessageEvent"])
  g[name] = (dom.window as unknown as Record<string, unknown>)[name];
g.HTMLMediaElement = { HAVE_CURRENT_DATA: 2, HAVE_FUTURE_DATA: 3 };
g.MediaError = {
  MEDIA_ERR_ABORTED: 1,
  MEDIA_ERR_NETWORK: 2,
  MEDIA_ERR_DECODE: 3,
  MEDIA_ERR_SRC_NOT_SUPPORTED: 4,
};

const sent: Record<string, unknown>[] = [];
const heard: ((e: { data: string }) => void)[] = [];
const port = {
  postMessage: (m: string) => sent.push(JSON.parse(m)),
  onmessage: null as ((e: { data: string }) => void) | null,
  addEventListener: (_: string, listen: (e: { data: string }) => void) => heard.push(listen),
};
(dom.window as unknown as { HarborExo: unknown }).HarborExo = port;

// The picture-in-picture window inlines a stylesheet, which only Vite can load.
const hooks = registerHooks({
  resolve: (specifier, context, next) =>
    specifier.endsWith("/pip") || specifier.endsWith("./pip")
      ? { url: "data:text/javascript,export const mountCustomPip = () => {};", shortCircuit: true }
      : next(specifier, context),
});
const { createHtml5Bridge } = await import("../src/lib/player/html5/bridge.ts").finally(() =>
  hooks.deregister(),
);
const { cannotDecode, playableFirst, splitJoined } =
  await import("../src/lib/player/exo-video.ts");
const { joinedAddress } = await import("../src/lib/video-sites/streams.ts");

// Stands in for Rust's local relay.
const relays: { url: string; open: boolean }[] = [];
let relayDown = false;
(dom.window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  invoke: async (command: string, input: { args: { url: string }; sessionId: string }) => {
    if (command === "proxy_register") {
      if (relayDown) throw new Error("down");
      relays.push({ url: input.args.url, open: true });
      const id = String(relays.length - 1);
      return { session_id: id, url: `http://127.0.0.1:9/s/${id}` };
    }
    if (command === "proxy_unregister") relays[Number(input.sessionId)].open = false;
  },
};
const settled = () => new Promise((done) => setTimeout(done, 5));

const commands = (c: string) => sent.filter((m) => m.c === c);
const reply = (m: Record<string, unknown>, load = commands("load").at(-1)?.load) =>
  port.onmessage?.({ data: JSON.stringify({ load, ...m }) });
const state = (over: Record<string, unknown> = {}) => ({
  t: "state",
  pos: 0,
  dur: 100,
  buf: 10,
  live: false,
  play: true,
  state: 3,
  w: 1920,
  h: 1080,
  ...over,
});
const track = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  label: null,
  lang: "en",
  codec: "ac3",
  channels: 6,
  forced: false,
  default: false,
  on: false,
  plays: true,
  ...over,
});

// A bridge keeps a frame loop going, so one left behind by a failed test would
// keep the whole run from ending.
let opened: { destroy: () => void } | null = null;
afterEach(() => {
  opened?.destroy();
  opened = null;
});

async function open(source: Record<string, unknown> = {}) {
  sent.length = 0;
  const host = dom.window.document.getElementById("host")!;
  const bridge = createHtml5Bridge();
  opened = bridge;
  bridge.attach(host);
  let snap: Record<string, unknown> = {};
  bridge.subscribe((s) => (snap = s as unknown as Record<string, unknown>));
  await bridge.load({ url: "https://cdn.example/film.mkv", ...source } as never);
  return { bridge, host, read: () => snap };
}

test("an MKV goes to ExoPlayer with its headers and resume point", async () => {
  const { bridge } = await open({ headers: { Referer: "https://a.example" }, startAtSec: 42 });
  const load = commands("load")[0];
  assert.equal(load.url, "https://cdn.example/film.mkv");
  assert.deepEqual(load.headers, { Referer: "https://a.example" });
  assert.equal(load.ms, 42_000);
  assert.equal(load.mime, "");
  assert.equal(dom.window.document.documentElement.dataset.mpvEmbed, "1");
  bridge.destroy();
  assert.equal(commands("stop").length, 1);
  assert.equal(dom.window.document.documentElement.dataset.mpvEmbed, undefined);
});

test("playing, pausing and seeking follow what the native player reports", async () => {
  const { bridge, read } = await open();
  const playing = bridge.play();
  assert.equal(commands("play").length, 1);
  reply(state({ pos: 5 }));
  await playing;
  assert.equal(read().status, "playing");
  assert.equal(read().positionSec, 5);
  assert.equal(read().durationSec, 100);
  assert.equal(read().firstFrameReady, true);
  assert.equal(read().buffering, false);

  bridge.seek(30);
  assert.equal(commands("seek")[0].ms, 30_000);
  reply(state({ pos: 30, state: 2 }));
  assert.equal(read().buffering, true);

  reply(state({ pos: 30, play: false }));
  assert.equal(read().status, "paused");
  reply(state({ pos: 100, state: 4 }));
  assert.equal(read().status, "ended");
  bridge.destroy();
});

test("a late message about the previous video is ignored", async () => {
  const { bridge, read } = await open();
  const old = commands("load")[0].load;
  await bridge.load({ url: "https://cdn.example/next.mkv" });
  reply(state({ pos: 77 }), old);
  assert.equal(read().positionSec, 0);
  bridge.destroy();
});

test("audio tracks switch natively, and only the chosen one is asked for", async () => {
  const { bridge, read } = await open();
  reply({
    t: "tracks",
    audio: [track("1:0", { on: true }), track("2:0", { lang: "ja" })],
    text: [],
  });
  reply(state());
  assert.deepEqual(
    (read().audioTracks as { id: string; selected: boolean }[]).map((a) => [a.id, a.selected]),
    [
      ["1:0", true],
      ["2:0", false],
    ],
  );
  bridge.setAudioTrack("2:0");
  assert.deepEqual(commands("audio"), [{ c: "audio", id: "2:0" }]);
  bridge.destroy();
});

test("subtitles inside the file show their lines and can be turned off", async () => {
  const { bridge, read } = await open();
  reply({ t: "tracks", audio: [], text: [track("3:0", { codec: "x-ssa", label: "Full" })] });
  reply(state());
  const subtitle = (read().subtitleTracks as { id: string }[])[0];
  assert.equal(subtitle.id, "exo-3:0");

  bridge.setSubtitleTrack(subtitle.id);
  assert.deepEqual(commands("text").at(-1), { c: "text", id: "3:0" });
  reply({ t: "cue", text: "Hello", at: 12 });
  // Cues are checked every 100 ms here, not every frame.
  await new Promise((done) => setTimeout(done, 250));
  assert.equal(read().subText, "Hello");
  assert.equal(read().subStartSec, 12);

  bridge.setSubtitleTrack(null);
  assert.deepEqual(commands("text").at(-1), { c: "text", id: null });
  assert.equal(read().subText, "");
  bridge.destroy();
});

test("a file the device cannot decode ends the wait and is reported", async () => {
  const { bridge, read } = await open();
  const playing = bridge.play();
  reply({ t: "error", code: 4, message: "ERROR_CODE_PARSING" });
  await playing;
  assert.equal(read().status, "error");
  assert.equal(read().errorCode, "codec");
  bridge.destroy();
});

test("a plain http stream goes through the local relay, which is closed afterwards", async () => {
  relays.length = 0;
  const { bridge } = await open({ url: "http://tv.example/live.ts", headers: { A: "b" } });
  void bridge.play();
  await settled();
  assert.equal(relays[0].url, "http://tv.example/live.ts");
  assert.equal(commands("load")[0].url, "http://127.0.0.1:9/s/0");
  assert.equal(sent[0].c, "load", "nothing may reach the player before its video does");
  assert.equal(commands("play").length, 1);

  await bridge.load({ url: "http://tv.example/other.ts" });
  await settled();
  assert.deepEqual(
    relays.map((r) => r.open),
    [false, true],
  );
  bridge.destroy();
  await settled();
  assert.equal(relays[1].open, false);
});

test("leaving before the relay is ready closes it and plays nothing", async () => {
  relays.length = 0;
  const { bridge } = await open({ url: "http://tv.example/live.ts" });
  bridge.destroy();
  await settled();
  assert.equal(commands("load").length, 0);
  assert.deepEqual(
    relays.map((r) => r.open),
    [false],
  );
});

test("the device's own addresses and https skip the relay", async () => {
  relays.length = 0;
  for (const url of ["http://127.0.0.1:11470/a/0", "https://cdn.example/a.mkv"]) {
    const { bridge } = await open({ url });
    await settled();
    assert.equal(commands("load")[0].url, url);
    bridge.destroy();
  }
  assert.equal(relays.length, 0);
});

test("a relay that cannot start is reported", async () => {
  relayDown = true;
  const { bridge, read } = await open({ url: "http://tv.example/live.ts" });
  await settled();
  relayDown = false;
  assert.equal(read().status, "error");
  bridge.destroy();
});

test("a load plays by itself unless it is asked to start paused", async () => {
  const bridge = createHtml5Bridge();
  bridge.attach(dom.window.document.getElementById("host")!);
  await bridge.load({ url: "https://x.example/a.mkv" });
  assert.equal(commands("load").at(-1)?.play, true);
  await bridge.load({ url: "https://x.example/a.mkv", startPaused: true });
  assert.equal(commands("load").at(-1)?.play, false);
  bridge.destroy();
});

test("a Full HD stick gets what it can play first, in the addon's order", () => {
  const gb = 1024 ** 3;
  const list = [
    { title: "DV", resolution: "SD", hdrFormat: "DV" },
    { title: "4K label only", resolution: "SD" },
    { title: "4K", resolution: "4K" },
    { title: "REMUX DTS-HD MA", resolution: "1080p", size: 54 * gb },
    { title: "BluRay DTS", resolution: "1080p", size: 9 * gb },
    { title: "BluRay DD", resolution: "1080p", size: 8 * gb },
    { title: "BluRay DTS DDP5.1", resolution: "720p", size: 5 * gb },
  ];
  assert.equal(playableFirst(list), list);
  heard.forEach((listen) => listen({ data: JSON.stringify({ t: "can", uhd: false }) }));
  assert.deepEqual(
    playableFirst(list).map((s) => s.title),
    [
      "BluRay DD",
      "BluRay DTS DDP5.1",
      "BluRay DTS",
      "REMUX DTS-HD MA",
      "DV",
      "4K label only",
      "4K",
    ],
  );
  heard.forEach((listen) => listen({ data: JSON.stringify({ t: "can", uhd: true }) }));
  assert.equal(playableFirst(list), list);
});

test("a missing decoder is told apart from a broken connection", () => {
  assert.equal(cannotDecode("ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES: x"), true);
  assert.equal(cannotDecode("ERROR_CODE_IO_NETWORK_CONNECTION_FAILED: x"), false);
  assert.equal(cannotDecode(null), false);
});

test("picture and sound kept apart reach ExoPlayer as two addresses", async () => {
  relays.length = 0;
  const video = "https://cdn.example/v.mp4?name=é%25";
  const sound = "https://cdn.example/a.m4a";
  await open({ url: joinedAddress(video, sound), headers: { Referer: "https://a.example" } });
  const load = commands("load")[0];
  assert.equal(load.url, video);
  assert.equal(load.sound, sound);
  assert.equal(load.ahead, false);
  assert.deepEqual(load.headers, { Referer: "https://a.example" });
  assert.equal(relays.length, 0);
});

test("both halves go through the relay when they are plain http", async () => {
  relays.length = 0;
  const { bridge } = await open({
    url: joinedAddress("http://cdn.example/v.mp4", "http://cdn.example/a.m4a"),
  });
  await settled();
  assert.deepEqual(
    relays.map((r) => r.url),
    ["http://cdn.example/v.mp4", "http://cdn.example/a.m4a"],
  );
  const load = commands("load")[0];
  assert.equal(load.url, "http://127.0.0.1:9/s/0");
  assert.equal(load.sound, "http://127.0.0.1:9/s/1");
  bridge.destroy();
  assert.deepEqual(
    relays.map((r) => r.open),
    [false, false],
  );
});

test("an ordinary address is not taken for a joined one", () => {
  assert.equal(splitJoined("https://cdn.example/film.mkv"), null);
  assert.equal(splitJoined("edl://%9999"), null);
});
