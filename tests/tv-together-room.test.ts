import assert from "node:assert/strict";
import { test } from "node:test";
import "./_localstorage-stub.ts";
import {
  addToCode,
  checkRelay,
  codeKeyRows,
  interpretRoomEntry,
  relayAddress,
  relayHost,
} from "../src/lib/together/room-entry.ts";
import {
  inviteFromState,
  inviteKeyOf,
  personColor,
  personStatus,
  relayProblem,
  roomEpisodeLabel,
  roomOrder,
  summonMeta,
} from "../src/lib/together/room-view.ts";
import { diagnoseRelayFailure } from "../src/lib/together/client-types.ts";
import { generateRoomCode } from "../src/lib/together/protocol.ts";

const inviteLink = (code: string) =>
  `https://join.example.com/?harbor-relay=${encodeURIComponent("wss://relay.example.com")}&harbor-room=${code}`;

const person = (id: string, over: object = {}) => ({
  id,
  name: id,
  joinedAt: 1,
  ready: false,
  ...over,
});
const state = (over: object = {}) => ({
  mediaId: "tt1",
  mediaTitle: "Film",
  episode: null,
  posterUrl: null,
  positionSeconds: 0,
  playing: true,
  updatedAt: 1,
  updatedBy: "h",
  hostClientId: "h",
  ...over,
});

test("the code pad can type every room code and nothing else", () => {
  const keys = codeKeyRows(8).flat();
  for (let i = 0; i < 50; i += 1) assert.ok([...generateRoomCode()].every((c) => keys.includes(c)));
  assert.equal(addToCode("AB", "c"), "ABC");
  assert.equal(addToCode("AB", "0"), "AB");
  assert.equal(addToCode("AB", "O"), "AB");
  assert.equal(addToCode("ABCDEF", "G"), "ABCDEF");
});

test("typed text is read as an invite, a code or a relay", () => {
  const link = inviteLink("ABC234");
  assert.deepEqual(interpretRoomEntry(` ${link} `), {
    kind: "invite",
    invite: { relayUrl: "wss://relay.example.com", roomCode: "ABC234" },
  });
  assert.equal(
    interpretRoomEntry(link.replace("https://join.example.com/", "harbor://together")).kind,
    "invite",
  );
  assert.deepEqual(interpretRoomEntry("abc 234"), { kind: "code", code: "ABC234" });
  assert.deepEqual(interpretRoomEntry("relay.example.com/"), {
    kind: "relay",
    url: "wss://relay.example.com",
  });
  assert.equal(interpretRoomEntry("hello there").kind, "none");
  // A song room is not something this screen can join.
  const listen = inviteLink("LTABC234");
  assert.equal(interpretRoomEntry(listen).kind, "none");
});

test("relay addresses become WebSocket ones", () => {
  assert.equal(relayAddress("https://a.example.com/x/"), "wss://a.example.com/x");
  assert.equal(relayAddress("http://192.168.1.4:8787"), "ws://192.168.1.4:8787");
  assert.equal(relayAddress("ftp://a.example.com"), null);
  assert.equal(relayAddress("wss://user:pass@a.example.com"), null);
  assert.equal(relayAddress("nonsense"), null);
  assert.equal(relayHost("wss://a.example.com/x"), "a.example.com");
});

test("a relay check asks /health and only trusts a relay's answer", async () => {
  const asked: string[] = [];
  const answer = (body: unknown, ok = true) =>
    (async (url: string) => {
      asked.push(url);
      return { ok, json: async () => body };
    }) as unknown as typeof fetch;
  const good = { service: "harbor-together-relay", version: 11 };
  assert.deepEqual(await checkRelay("wss://a.example.com", answer(good)), {
    ok: true,
    version: 11,
  });
  assert.deepEqual(asked, ["https://a.example.com/health"]);
  assert.deepEqual(await checkRelay("wss://a.example.com", answer({ hello: 1 })), { ok: false });
  assert.deepEqual(await checkRelay("wss://a.example.com", answer(good, false)), { ok: false });
  const broken = (async () => {
    throw new Error("offline");
  }) as unknown as typeof fetch;
  assert.deepEqual(await checkRelay("wss://a.example.com", broken), { ok: false });
});

test("someone's status shows the most urgent thing first", () => {
  const room = {
    syncState: state(),
    participantStatus: { a: "buffering" as const, d: "ready" as const },
    participantOffset: { b: -4, d: 0.4 },
  };
  assert.deepEqual(personStatus(person("a", { away: true }), room), { kind: "away" });
  assert.deepEqual(personStatus(person("a", { ready: true }), room), { kind: "loading" });
  assert.deepEqual(personStatus(person("b", { ready: true }), room), {
    kind: "behind",
    seconds: 4,
  });
  assert.deepEqual(personStatus(person("d", { ready: true }), room), { kind: "ready" });
  assert.deepEqual(personStatus(person("d", { ready: true }), { ...room, syncState: null }), {
    kind: "none",
  });
});

test("the host leads the list and you come next", () => {
  const people = [
    person("late", { joinedAt: 9 }),
    person("me", { joinedAt: 8 }),
    person("early", { joinedAt: 2 }),
    person("host", { joinedAt: 5 }),
  ];
  assert.deepEqual(
    roomOrder(people, "host", "me").map((p) => p.id),
    ["host", "me", "early", "late"],
  );
});

test("what the room is watching can be joined like an invite", () => {
  assert.equal(inviteFromState(state({ mediaId: null })), null);
  const episode = { season: 4, episode: 37, imdbSeason: 2, imdbEpisode: 5, name: "Pilot" };
  const invite = inviteFromState(state({ episode, guestPick: true }));
  assert.equal(invite?.mediaType, "series");
  assert.equal(invite?.guestPick, true);
  assert.equal(inviteKeyOf(invite!), "tt1|4|37");
  assert.equal(roomEpisodeLabel(episode), "S2 · E5 — Pilot");
  assert.equal(roomEpisodeLabel(null), null);
});

test("a summons to a screen is not a title", () => {
  const title = { mediaId: "tt1", mediaType: "movie" as const, mediaTitle: "Film" };
  assert.equal(summonMeta(title)?.id, "tt1");
  assert.equal(summonMeta({ ...title, view: "home" }), null);
  assert.equal(summonMeta({ label: "x" }), null);
});

test("name colours use no syntax a TV WebView lacks", () => {
  assert.equal(personColor("Guest", "#aabbcc"), "#aabbcc");
  const hue = (name: string) => Number(/\d+/.exec(personColor(name, "#7DD3FC"))?.[0]);
  assert.ok(Math.abs(hue("Guest 1") - hue("Guest 2")) > 30);
  assert.match(personColor("Guest", "url(x)"), /^hsl\(\d+, 70%, 72%\)$/);
});

test("what the engine says about a dead relay is told apart for the TV", async () => {
  const realFetch = globalThis.fetch;
  const diagnose = (answer: () => Promise<Response>) => {
    globalThis.fetch = answer;
    return diagnoseRelayFailure("https://relay.example.com");
  };
  try {
    const busy = await diagnose(async () => new Response("", { status: 429 }));
    assert.equal(relayProblem(busy), "limit");
    const broken = await diagnose(async () => new Response("", { status: 502 }));
    assert.equal(relayProblem(broken), "unreachable");
    const gone = await diagnose(async () => {
      throw new TypeError("offline");
    });
    assert.equal(relayProblem(gone), "unreachable");
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(relayProblem(null), "unreachable");
  assert.equal(relayProblem("That room is full."), null);
});
