import assert from "node:assert/strict";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import test, { after, afterEach } from "node:test";
import {
  initialPlayerSnapshot,
  type PlayerBridge,
  type PlayerSnapshot,
} from "../src/lib/player/bridge";
import { CastCenter } from "../src/lib/tv-cast/center";
import { readFound, type CastDevice } from "../src/lib/tv-cast/devices";
import { guardPlayer, localPlayer } from "../src/lib/tv-cast/guard";
import { castRefusal, type CastMedia } from "../src/lib/tv-cast/media";
import type { CastFound, CastLineEars, CastWire } from "../src/lib/tv-cast/port";
import { LinkMonitor } from "../src/lib/tv-link/monitor";

const FILM: CastMedia = {
  url: "https://films.example/a&b.mkv?x=1&y=2",
  key: "tt1",
  title: "Salt & <Pepper>",
  position: 60,
  live: false,
};

const servers: Server[] = [];
after(() => servers.forEach((one) => one.close()));
// A film left on keeps its center asking, with a clock that never rests.
const centers: CastCenter[] = [];
afterEach(() => centers.splice(0).forEach((one) => void one.stop()));

type Handler = (method: string, path: string, body: string, action: string) => [number, string];

async function serve(handler: Handler): Promise<number> {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (part) => (body += part));
    req.on("end", () => {
      const action = /#(\w+)"/.exec(String(req.headers.soapaction ?? ""))?.[1] ?? "";
      const [status, text] = handler(req.method ?? "", req.url ?? "", body, action);
      res.writeHead(status).end(text);
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  servers.push(server);
  return (server.address() as AddressInfo).port;
}

/** The wire over real sockets, with the addresses of the house led to this computer. */
function wireTo(routes: Record<string, number>, more: Partial<CastWire> = {}): CastWire {
  return {
    find: async () => ({ casts: [], replies: [], own: [] }),
    probe: async () => ({ status: 206, type: "video/x-matroska" }),
    open: async () => Promise.reject(new Error("refused")),
    http: ({ method, url, headers, body }) =>
      new Promise((done) => {
        const { host, pathname, search } = new URL(url);
        const port = routes[host];
        if (!port) return done({ status: 0, body: "unreachable" });
        const ask = request(
          { host: "127.0.0.1", port, method, path: pathname + search, headers },
          (res) => {
            let text = "";
            res.on("data", (part) => (text += part));
            res.on("end", () => done({ status: res.statusCode ?? 0, body: text }));
          },
        );
        ask.on("error", () => done({ status: 0, body: "refused" }));
        ask.end(body);
      }),
    ...more,
  };
}

const tick = () => new Promise<void>((done) => setImmediate(done));

async function until(what: () => boolean): Promise<void> {
  for (let i = 0; i < 2000 && !what(); i++) await new Promise((done) => setTimeout(done, 1));
  assert.ok(what(), "never happened");
}

/** A center whose clock only runs with its own waits. */
function centerOn(wire: CastWire) {
  const clock = { now: 1_000_000 };
  const center = new CastCenter(wire, {
    now: () => clock.now,
    wait: async (ms) => {
      clock.now += Math.min(ms, 100);
      await tick();
    },
  });
  centers.push(center);
  return { center, clock };
}

function fakeDlna(playAnswer = 200) {
  const tv = { state: "STOPPED", at: 0, volume: 20, uri: "", about: "", orders: [] as string[] };
  const handler: Handler = (method, path, body, action) => {
    if (method === "GET") {
      if (path !== "/desc.xml") return [404, ""];
      return [
        200,
        `<root><device><friendlyName>Den &amp; Co</friendlyName><manufacturer>Acme</manufacturer><modelName>X1</modelName>
        <service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>/rc</controlURL></service>
        <service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>avt</controlURL></service></device></root>`,
      ];
    }
    tv.orders.push(action);
    const field = (tag: string) => new RegExp(`<${tag}>(.*?)</${tag}>`, "s").exec(body)?.[1] ?? "";
    if (action === "SetAVTransportURI") {
      tv.uri = field("CurrentURI");
      tv.about = field("CurrentURIMetaData");
    }
    if (action === "Play") {
      if (playAnswer !== 200) return [500, `<errorCode>${playAnswer}</errorCode>`];
      tv.state = "PLAYING";
    }
    if (action === "Pause") tv.state = "PAUSED_PLAYBACK";
    if (action === "Stop") tv.state = "STOPPED";
    if (action === "Seek") {
      const [h, m, s] = field("Target").split(":").map(Number);
      tv.at = h * 3600 + m * 60 + s;
    }
    if (action === "SetVolume") tv.volume = Number(field("DesiredVolume"));
    const at = new Date(tv.at * 1000).toISOString().slice(11, 19);
    return [
      200,
      `<CurrentTransportState>${tv.state}</CurrentTransportState><TrackDuration>1:00:00</TrackDuration><RelTime>${at}</RelTime><CurrentVolume>${tv.volume}</CurrentVolume>`,
    ];
  };
  return { tv, handler };
}

function fakeRoku(apps = '<app id="782875" type="appl">Media Assistant</app>') {
  const tv = { state: "close", launched: "", keys: [] as string[] };
  const handler: Handler = (_method, path) => {
    if (path === "/query/device-info")
      return [
        200,
        "<friendly-device-name>Bedroom</friendly-device-name><model-name>Express</model-name>",
      ];
    if (path === "/query/apps") return [200, `<apps>${apps}</apps>`];
    if (path === "/query/media-player")
      return [
        200,
        `<player error="false" state="${tv.state}"><position>90000 ms</position><duration>3600000 ms</duration></player>`,
      ];
    if (path.startsWith("/launch/")) {
      tv.launched = path;
      tv.state = "play";
    }
    if (path.startsWith("/keypress/")) {
      const key = path.slice("/keypress/".length);
      tv.keys.push(key);
      if (key === "Play") tv.state = tv.state === "play" ? "pause" : "play";
    }
    return [200, ""];
  };
  return { tv, handler };
}

/** A Chromecast at the other end of an open line. */
function fakeChromecast() {
  const tv = {
    loaded: null as Record<string, unknown> | null,
    state: "PLAYING",
    at: 60,
    level: 0.5,
    orders: [] as string[],
    refuse: false,
    ears: null as CastLineEars | null,
  };
  const RECEIVER = "urn:x-cast:com.google.cast.receiver";
  const MEDIA = "urn:x-cast:com.google.cast.media";
  const apps = () => (tv.orders.includes("LAUNCH") && !tv.orders.includes("STOP") ? [APP] : []);
  const APP = { appId: "CC1AD845", transportId: "web-1", sessionId: "s1" };
  const film = (more = {}) => ({
    type: "MEDIA_STATUS",
    status: [
      {
        mediaSessionId: 7,
        playerState: tv.state,
        currentTime: tv.at,
        media: { duration: 3600 },
        ...more,
      },
    ],
  });
  const open: CastWire["open"] = async (_host, _port, ears) => {
    tv.ears = ears;
    return {
      close: () => void (tv.ears = null),
      send: (ns, to, payload) => {
        const m = JSON.parse(payload) as Record<string, unknown> & { type: string };
        tv.orders.push(m.type);
        const { requestId } = m;
        const answer = (namespace: string, body: object) =>
          queueMicrotask(() => ears.heard(namespace, to, JSON.stringify({ ...body, requestId })));
        if (ns === RECEIVER) {
          const { level } = (m.volume ?? {}) as { level?: number };
          tv.level = level ?? tv.level;
          const status = { applications: apps(), volume: { level: tv.level } };
          answer(RECEIVER, { type: "RECEIVER_STATUS", status });
        }
        if (ns !== MEDIA) return;
        if (m.type === "LOAD") {
          if (tv.refuse) return answer(MEDIA, { type: "LOAD_FAILED" });
          tv.loaded = m;
        }
        if (m.type === "PAUSE") tv.state = "PAUSED";
        if (m.type === "PLAY") tv.state = "PLAYING";
        if (m.type === "SEEK") tv.at = m.currentTime as number;
        answer(MEDIA, film());
      },
    };
  };
  const tell = (more: object) => tv.ears?.heard(MEDIA, "web-1", JSON.stringify(film(more)));
  return { tv, open, tell };
}

const CHROMECAST = {
  id: "c1",
  name: "Living",
  model: "Chromecast",
  caps: "5",
  host: "10.0.0.9",
  port: 8009,
};
const answer = (from: string, location: string, st: string, usn = "uuid:a1::x") => ({
  from,
  text: `HTTP/1.1 200 OK\r\nLOCATION: ${location}\r\nST: ${st}\r\nUSN: ${usn}\r\n`,
});
const DLNA_ST = "urn:schemas-upnp-org:device:MediaRenderer:1";

async function oneOf(wire: CastWire, found: Partial<CastFound>): Promise<CastDevice> {
  const devices = await readFound(wire, { casts: [], replies: [], own: [], ...found });
  assert.equal(devices.length, 1);
  return devices[0];
}

test("the list has each TV once and never this one", async () => {
  const dlna = await serve(fakeDlna().handler);
  const roku = await serve(fakeRoku().handler);
  const wire = wireTo({
    "10.0.0.4": dlna,
    "10.0.0.9": dlna,
    "10.0.0.2": dlna,
    "10.0.0.5:8060": roku,
  });
  const devices = await readFound(wire, {
    casts: [CHROMECAST, { ...CHROMECAST, id: "me", name: "This TV", host: "10.0.0.2" }],
    own: ["10.0.0.2"],
    replies: [
      answer("10.0.0.4", "http://10.0.0.4/desc.xml", DLNA_ST),
      answer("10.0.0.5", "http://10.0.0.5:8060/", "roku:ecp", "uuid:roku:ecp:1"),
      // The Chromecast and this TV speak DLNA too.
      answer("10.0.0.9", "http://10.0.0.9/desc.xml", DLNA_ST, "uuid:b2::x"),
      answer("10.0.0.2", "http://10.0.0.2/desc.xml", DLNA_ST, "uuid:c3::x"),
    ],
  });
  assert.deepEqual(
    devices.map(({ kind, name }) => [kind, name]),
    [
      ["roku", "Bedroom"],
      ["dlna", "Den & Co"],
      ["chromecast", "Living"],
    ],
  );
});

test("an answer that points somewhere else is not followed", async () => {
  let asked = 0;
  const wire = wireTo({}, { http: async () => (asked++, { status: 0, body: "" }) });
  const devices = await readFound(wire, {
    casts: [],
    own: [],
    replies: [
      answer("10.0.0.4", "http://10.0.0.1/desc.xml", DLNA_ST),
      answer("10.0.0.4", "http://evil.example/desc.xml", DLNA_ST),
      answer("10.0.0.4", "file:///etc/hosts", DLNA_ST),
    ],
  });
  assert.deepEqual([devices.length, asked], [0, 0]);
});

test("a DLNA TV plays from the same moment and hands it back", async () => {
  const { tv, handler } = fakeDlna();
  const wire = wireTo({ "10.0.0.4": await serve(handler) });
  const device = await oneOf(wire, {
    replies: [answer("10.0.0.4", "http://10.0.0.4/desc.xml", DLNA_ST)],
  });
  const { center, clock } = centerOn(wire);
  const ended: number[] = [];
  assert.equal(await center.cast(FILM, device, (at) => ended.push(at)), true);
  assert.equal(tv.uri, "https://films.example/a&amp;b.mkv?x=1&amp;y=2");
  assert.match(tv.about, /Salt &amp;amp; &amp;lt;Pepper/);
  assert.equal(tv.at, 60);

  await until(() => center.read().canSeek);
  center.skip(30);
  assert.equal(center.read().position, 90);
  await until(() => tv.at === 90);
  center.volume(1);
  await until(() => tv.volume === 25);
  center.toggle();
  await until(() => tv.state === "PAUSED_PLAYBACK");
  clock.now += 5000;
  assert.equal(await center.stop(), 90);
  assert.deepEqual([tv.state, ended, center.read().device], ["STOPPED", [90], null]);
});

test("a DLNA TV that can't play the file says so, and nothing is left running", async () => {
  const wire = wireTo({ "10.0.0.4": await serve(fakeDlna(714).handler) });
  const device = await oneOf(wire, {
    replies: [answer("10.0.0.4", "http://10.0.0.4/desc.xml", DLNA_ST)],
  });
  const { center } = centerOn(wire);
  assert.equal(await center.cast(FILM, device, () => assert.fail()), false);
  const { problem, device: on, connecting } = center.read();
  assert.deepEqual(
    [problem?.vars, on, connecting],
    [{ name: "Den & Co", code: "714" }, null, null],
  );
});

test("a Roku plays through Media Assistant, and its one key never does the opposite", async () => {
  const { tv, handler } = fakeRoku();
  const wire = wireTo({ "10.0.0.5:8060": await serve(handler) });
  const replies = [answer("10.0.0.5", "http://10.0.0.5:8060/", "roku:ecp")];
  const { center } = centerOn(wire);
  assert.equal(await center.cast(FILM, await oneOf(wire, { replies }), () => {}), true);
  const sent = new URL(tv.launched, "http://x").searchParams;
  assert.deepEqual(
    [sent.get("u"), sent.get("videoName"), sent.get("videoFormat"), sent.get("startMS")],
    [FILM.url, FILM.title, "mkv", "60000"],
  );
  await until(() => center.read().state === "playing");
  assert.equal(center.read().canSeek, false);
  // Paused with its own remote a moment ago, before Pier saw it.
  tv.state = "pause";
  center.toggle();
  await tick();
  await until(() => center.read().state === "paused");
  assert.deepEqual(tv.keys, []);
  await center.stop();
  assert.deepEqual(tv.keys, ["Home"]);
});

test("a Roku without the channel names what is missing", async () => {
  const wire = wireTo({ "10.0.0.5:8060": await serve(fakeRoku("").handler) });
  const device = await oneOf(wire, {
    replies: [answer("10.0.0.5", "http://10.0.0.5:8060/", "roku:ecp")],
  });
  const { center } = centerOn(wire);
  assert.equal(await center.cast(FILM, device, () => {}), false);
  assert.match(center.read().problem?.text ?? "", /Media Assistant/);
});

test("a Chromecast plays, jumps, turns up and stops", async () => {
  const { tv, open } = fakeChromecast();
  const wire = wireTo({}, { open });
  const { center, clock } = centerOn(wire);
  const ended: number[] = [];
  const device = await oneOf(wire, { casts: [CHROMECAST] });
  assert.equal(await center.cast(FILM, device, (at) => ended.push(at)), true);
  const { currentTime, media } = tv.loaded as {
    currentTime: number;
    media: Record<string, unknown>;
  };
  assert.deepEqual([currentTime, media.contentId, media.contentType], [60, FILM.url, "video/mp4"]);

  await until(() => center.read().canSeek);
  center.skip(-10);
  await until(() => tv.at === 50);
  center.volume(-1);
  await until(() => Math.abs(tv.level - 0.45) < 0.001);
  clock.now += 5000;
  assert.equal(await center.stop(), 50);
  assert.deepEqual([ended, tv.orders.includes("STOP"), tv.ears], [[50], true, null]);
});

test("a film that ends on a Chromecast ends here, once", async () => {
  const { tv, open, tell } = fakeChromecast();
  const { center } = centerOn(wireTo({}, { open }));
  const ended: number[] = [];
  const device = await oneOf(wireTo({}), { casts: [CHROMECAST] });
  await center.cast(FILM, device, (at) => ended.push(at));
  tv.at = 3590;
  tell({});
  tell({ playerState: "IDLE", idleReason: "FINISHED", currentTime: 0 });
  tell({ playerState: "IDLE", idleReason: "FINISHED", currentTime: 0 });
  assert.deepEqual([ended, center.read().device, center.read().problem], [[3590], null, null]);
});

test("a Chromecast that refuses the file or drops the line says why", async () => {
  const one = fakeChromecast();
  one.tv.refuse = true;
  const device = await oneOf(wireTo({}), { casts: [CHROMECAST] });
  const first = centerOn(wireTo({}, { open: one.open })).center;
  assert.equal(await first.cast(FILM, device, () => assert.fail()), false);
  assert.ok(first.read().problem);
  assert.ok(one.tv.orders.includes("STOP"), "its empty player is closed again");

  const two = fakeChromecast();
  const second = centerOn(wireTo({}, { open: two.open })).center;
  const ended: number[] = [];
  await second.cast(FILM, device, (at) => ended.push(at));
  two.tv.ears?.closed("silent");
  assert.deepEqual([ended, second.read().device], [[60], null]);
  assert.ok(second.read().problem);
});

test("a source that wants a sign-in never reaches the TV", async () => {
  const { tv, open } = fakeChromecast();
  const wire = wireTo({}, { open, probe: async () => ({ status: 403, type: "" }) });
  const { center } = centerOn(wire);
  const device = await oneOf(wire, { casts: [CHROMECAST] });
  assert.equal(await center.cast({ ...FILM, headers: { Cookie: "a" } }, device, () => {}), false);
  assert.deepEqual([tv.orders, !!center.read().problem], [[], true]);
});

test("only an address any device can open may go", () => {
  for (const url of ["https://a.example/x.mp4", "http://10.0.0.8/x.mkv"])
    assert.equal(castRefusal(url), null);
  for (const url of [
    "http://127.0.0.1:11470/x",
    "http://localhost/x",
    "file:///sdcard/a.mp4",
    "content://downloads/1",
    "edl://%3%abc",
    "magnet:?xt=1",
    "",
  ])
    assert.ok(castRefusal(url), url);
});

/** The player on this TV, with the film open and playing at one minute. */
function fakeLocal() {
  const calls: string[] = [];
  const ears = new Set<(s: PlayerSnapshot) => void>();
  let snap: PlayerSnapshot = {
    ...initialPlayerSnapshot(),
    status: "playing",
    positionSec: 60,
    durationSec: 3600,
  };
  const tell = (change: Partial<PlayerSnapshot>) => {
    snap = { ...snap, ...change };
    for (const ear of ears) ear(snap);
  };
  const bridge = {
    play: async () => (calls.push("play"), tell({ status: "playing" })),
    pause: () => (calls.push("pause"), tell({ status: "paused" })),
    seek: (to: number) => (calls.push(`seek ${to}`), tell({ positionSec: to })),
    load: async () => (calls.push("load"), tell({ status: "playing", positionSec: 0 })),
    subscribe: (ear: (s: PlayerSnapshot) => void) => {
      ears.add(ear);
      ear(snap);
      return () => ears.delete(ear);
    },
  } as unknown as PlayerBridge;
  return { bridge, calls, tell };
}

/** A film moved from this TV to a Chromecast, and what the controls here hold and see. */
async function moved() {
  const { tv, open, tell } = fakeChromecast();
  const { center, clock } = centerOn(wireTo({}, { open }));
  const local = fakeLocal();
  const bridge = guardPlayer(local.bridge, center);
  const sees = { snap: initialPlayerSnapshot() };
  bridge.subscribe((s) => void (sees.snap = s));
  const device = await oneOf(wireTo({}), { casts: [CHROMECAST] });
  localPlayer(bridge).pause();
  const took = await center.cast(FILM, device, (at) => localPlayer(bridge).seek(at));
  assert.equal(took, true);
  await until(() => center.read().canSeek);
  local.calls.length = 0;
  return { tv, tell, center, clock, local, bridge, sees };
}

test("the controls here work the other TV while it has the film", async () => {
  const { tv, center, clock, local, bridge, sees } = await moved();
  assert.deepEqual([sees.snap.status, sees.snap.positionSec], ["playing", 60]);
  bridge.pause("toggle");
  await until(() => tv.state === "PAUSED");
  assert.equal(sees.snap.status, "paused");
  await bridge.play({ reason: "toggle" });
  await until(() => tv.state === "PLAYING");
  bridge.seek(900);
  await until(() => tv.at === 900);
  assert.deepEqual([sees.snap.status, sees.snap.positionSec], ["playing", 900]);
  assert.deepEqual(local.calls, []);

  clock.now += 5000;
  void center.stop();
  assert.deepEqual([local.calls, sees.snap.status], [["seek 900"], "paused"]);
  await bridge.play();
  assert.deepEqual(local.calls, ["seek 900", "play"]);
});

test("the phone works the other TV too", async () => {
  const { tv, local, bridge, sees } = await moved();
  const binding = () =>
    ({ bridge, snap: sees.snap, src: { meta: { id: "tt1" } }, castDevice: null }) as never;
  const phone = new LinkMonitor({
    binding,
    position: () => sees.snap.positionSec,
    skip: () => null,
    stop: () => {},
    typing: () => null,
  });
  assert.equal(await phone.perform("pause", null, null), null);
  await until(() => tv.state === "PAUSED");
  await phone.perform("toggle", null, null);
  await until(() => tv.state === "PLAYING");
  await phone.perform("pause", null, null);
  await phone.perform("play", null, null);
  await phone.perform("seek", 1200, null);
  await until(() => tv.at === 1200 && tv.state === "PLAYING");
  assert.deepEqual(local.calls, []);
});

test("nothing starts here by itself, and opening a film ends the one over there", async () => {
  const { tv, center, local, bridge } = await moved();
  local.tell({ status: "playing" });
  assert.deepEqual(local.calls, ["pause"]);
  await bridge.load({ url: "https://films.example/other.mkv" });
  await until(() => tv.orders.includes("STOP"));
  assert.deepEqual([center.read().device, local.calls.slice(-1)], [null, ["load"]]);
});

test("play does nothing here while the film is on its way", async () => {
  const { open } = fakeChromecast();
  const { center } = centerOn(wireTo({}, { open }));
  const local = fakeLocal();
  const bridge = guardPlayer(local.bridge, center);
  const device = await oneOf(wireTo({}), { casts: [CHROMECAST] });
  const sent = center.cast(FILM, device, () => {});
  await bridge.play();
  assert.deepEqual(local.calls, []);
  await sent;
});
