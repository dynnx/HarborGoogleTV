import assert from "node:assert/strict";
import test from "node:test";
import type { StoredPlaylist } from "../src/lib/iptv/playlists-store";
import { DEFAULT } from "../src/lib/settings/defaults";
import type { Settings } from "../src/lib/settings/types";
import {
  emptyBook,
  look,
  syncAnswer,
  type SyncBook,
  type SyncHost,
  type Json,
  type SyncItems,
} from "../src/lib/tv-link/sync";
import { LinkPairing } from "../src/lib/tv-link/pairing";
import {
  fromBase64,
  freshIdentity,
  LinkVault,
  publicKey,
  vaultBox,
  type VaultIdentity,
} from "../src/lib/tv-link/vault";
import { serverKey, type HeldServer, type SharedServer } from "../src/lib/own-servers/link";
import {
  addonKey,
  vaultLines,
  type SealedAddon,
  type SessionName,
} from "../src/lib/tv-link/vault-lines";

const NOW = 1_800_000_000_000;

/** The phone's half, as TVVault.swift does it. */
async function phoneBox(own: VaultIdentity, screen: VaultIdentity, offered: string, token: string) {
  const once = await freshIdentity();
  const box = await vaultBox({
    once: once.privateKey,
    own: own.privateKey,
    theirOnce: (await publicKey(offered))!,
    their: (await publicKey(screen.publicKey))!,
    token,
    phoneOnce: once.publicKey,
    screenOnce: offered,
  });
  return { box, pub: once.publicKey };
}

async function meet() {
  let clock = NOW;
  const phone = await freshIdentity();
  const screen = await freshIdentity();
  const vault = new LinkVault(
    async () => screen,
    () => clock,
  );
  return { phone, screen, vault, wait: (ms: number) => void (clock += ms) };
}

test("a box opens on the other side, and its answer comes back", async () => {
  const { phone, screen, vault } = await meet();
  const { box, pub } = await phoneBox(phone, screen, await vault.offer("p"), "token");
  const sealed = await box.seal("request", "hello é");
  assert.ok(!JSON.stringify(sealed).includes("hello"));
  const opened = await vault.take("p", phone.publicKey, "token", { pub, ...sealed });
  assert.equal(opened?.text, "hello é");
  const back = await opened!.box.seal("answer", "fine");
  assert.equal(await box.open("answer", back), "fine");
  // Neither half can pass for the other.
  assert.equal(await box.open("request", back), null);
  assert.equal(await box.open("answer", sealed), null);
});

test("a box is good for one go", async () => {
  const { phone, screen, vault, wait } = await meet();
  const { box, pub } = await phoneBox(phone, screen, await vault.offer("p"), "token");
  const body = { pub, ...(await box.seal("request", "x")) };
  assert.ok(await vault.take("p", phone.publicKey, "token", body));
  assert.equal(await vault.take("p", phone.publicKey, "token", body), null, "played again");
  await vault.offer("p");
  assert.equal(await vault.take("p", phone.publicKey, "token", body), null, "with a new key");

  const late = await phoneBox(phone, screen, await vault.offer("p"), "token");
  const sealed = await late.box.seal("request", "x");
  wait(121_000);
  assert.equal(await vault.take("p", phone.publicKey, "token", { pub: late.pub, ...sealed }), null);
});

test("an overheard token alone opens nothing", async () => {
  const { phone, screen, vault } = await meet();
  const wrong = await phoneBox(phone, screen, await vault.offer("p"), "other token");
  const sealed = await wrong.box.seal("request", "x");
  assert.equal(
    await vault.take("p", phone.publicKey, "token", { pub: wrong.pub, ...sealed }),
    null,
  );

  const stranger = await freshIdentity();
  const forged = await phoneBox(stranger, screen, await vault.offer("p"), "token");
  const body = { pub: forged.pub, ...(await forged.box.seal("request", "x")) };
  assert.equal(await vault.take("p", phone.publicKey, "token", body), null);
  // A stranger posing as the screen can't read what the phone seals either.
  const posing = new LinkVault(async () => stranger);
  const real = await phoneBox(phone, screen, await posing.offer("p"), "token");
  const caught = { pub: real.pub, ...(await real.box.seal("request", "x")) };
  assert.equal(await posing.take("p", phone.publicKey, "token", caught), null);

  for (const broken of [{}, { pub: "AA==" }, { pub: 5, nonce: "", box: "" }]) {
    await vault.offer("p");
    assert.equal(await vault.take("p", phone.publicKey, "token", broken), null);
  }
  assert.equal(await publicKey(btoa("\u0004" + "x".repeat(64))), null, "not on the curve");
  assert.equal(fromBase64("%%%", 10), null);
});

test("the keys are exchanged while pairing, and an older phone still pairs", async () => {
  const phone = await freshIdentity();
  const added: Array<string | null> = [];
  const pair = async (key?: unknown) => {
    const pairing = new LinkPairing({
      show: () => {},
      add: async (_id, _name, theirs) => (added.push(theirs), "token"),
      key: async () => "screen key",
      paired: () => {},
      code: () => "1234",
    });
    pairing.start({ deviceId: "iphone-123" });
    return (await pairing.finish({ deviceId: "iphone-123", code: "1234", key })).body;
  };
  assert.deepEqual(await pair(phone.publicKey), { token: "token", key: "screen key" });
  assert.deepEqual(await pair(), { token: "token" });
  assert.deepEqual(await pair("nonsense"), { token: "token" });
  assert.deepEqual(added, [phone.publicKey, null, null]);
});

function screen(lists: StoredPlaylist[] = [], start: Partial<Settings> = {}) {
  let settings = { ...DEFAULT, ...start } as Settings;
  let ready = true;
  const book: SyncBook = emptyBook();
  const signIns: Partial<Record<SessionName, Json>> = {};
  const held = {
    pin: null as string | null | undefined,
    addons: [] as SealedAddon[],
    servers: [] as HeldServer[],
    serversAway: false,
    placedServers: [] as Record<string, Json>[],
  };
  const session = (name: SessionName) => ({
    get: () => signIns[name] ?? null,
    set: (value: Json) => void (signIns[name] = value),
  });
  const lines = vaultLines({
    addons: () => held.addons,
    placeAddons: (changes) => {
      for (const [key, value] of Object.entries(changes)) {
        held.addons = held.addons.filter(({ url }) => addonKey(url) !== key);
        const v = value as { url: string; off?: boolean } | null;
        if (v) held.addons.push({ url: v.url, off: v.off === true });
      }
    },
    sessions: {
      trakt: session("trakt"),
      simkl: session("simkl"),
      anilist: session("anilist"),
      mal: session("mal"),
      stremio: session("stremio"),
    },
    pin: () => held.pin,
    setPin: (pin) => void (held.pin = pin),
    servers: () => held.servers,
    serversAway: () => held.serversAway,
    placeServers: (changes) => void held.placedServers.push(changes),
    ready: () => ready,
    settings: () => settings,
    update: (patch) => void (settings = { ...settings, ...patch }),
    playlists: () => lists,
    playlistKeys: () => new Map(lists.map((list) => [list.id, list.name.toLowerCase()])),
    addPlaylist: (build) => {
      const list = build("new");
      lists = [...lists.filter((held) => held.id !== list.id), list];
    },
    removePlaylist: (id) => void (lists = lists.filter((list) => list.id !== id)),
  });
  const host: SyncHost = { book, lines, stremio: false, secret: true, save: () => {} };
  return {
    book,
    lines,
    signIns,
    held,
    lists: () => lists,
    settings: () => settings,
    update: (patch: Partial<Settings>) => void (settings = { ...settings, ...patch }),
    ready: (on: boolean) => void (ready = on),
    ask: (items: SyncItems, more: Partial<SyncHost> = {}, now = NOW) =>
      syncAnswer({ ...host, ...more }, { v: 1, items }, now).body as unknown as {
        items: SyncItems;
        closed?: boolean;
      },
  };
}

const feed = {
  kind: "xtream",
  name: "Feed",
  server: "http://tv.example:80",
  username: "sam",
  password: "pass word",
};

test("the first exchange adds and never replaces; afterwards the newest wins", () => {
  const mac = screen([], { tmdbKey: "own-key" });
  const given = mac.ask({
    "key|tmdb": { at: NOW - 5, v: "phone-key" },
    "key|debrid|torbox": { at: NOW - 5, v: "box-key" },
    "live.list|feed": { at: 1, v: feed },
  });
  assert.equal(mac.settings().tmdbKey, "own-key");
  assert.equal(mac.settings().tbKey, "box-key");
  assert.equal(mac.lists()[0].xtream?.password, "pass word");
  assert.equal(mac.lists()[0].id, "new");
  assert.deepEqual(given.items, {}, "both keep their own, so there is nothing to give");

  mac.ask({ "key|tmdb": { at: NOW + 5, v: "newer-key" } }, {}, NOW + 10);
  assert.equal(mac.settings().tmdbKey, "newer-key");
  // Another phone's first exchange is a first one too, and a removal replaces as well.
  mac.ask({ "key|tmdb": { at: NOW + 15, v: "guest-key" } }, { first: true }, NOW + 20);
  mac.ask({ "key|tmdb": { at: NOW + 16, v: null } }, { first: true }, NOW + 20);
  assert.equal(mac.settings().tmdbKey, "newer-key");
});

test("nothing is given out unless this screen allows it", () => {
  const mac = screen([], { rdKey: "debrid-key" });
  const closed = mac.ask({}, { gives: false });
  assert.deepEqual([closed.items, closed.closed], [{}, true]);
  const open = mac.ask({}, { gives: true });
  assert.deepEqual(open.items, { "key|debrid|realdebrid": { at: 1, v: "debrid-key" } });
});

test("the book never holds a login, and unknown or odd values are dropped", () => {
  const mac = screen(
    [{ id: "a", name: "Feed", url: "http://x.example/get?password=hunter22", kind: "m3u" }],
    { rdKey: "debrid-key" },
  );
  mac.ask({
    "key|later": { at: 5, v: "secret-later" },
    "key|tmdb": { at: 5, v: "two words" },
    "live.list|b": { at: 5, v: { kind: "m3u", name: "B", url: "file:///etc/passwd" } },
    "live.list|c": { at: 5, v: { kind: "xtream", name: "C", server: "http://c.example" } },
    together: { at: 5, v: "wss://relay.example/room" },
  });
  const book = JSON.stringify(mac.book);
  for (const secret of ["hunter22", "debrid-key", "secret-later", "x.example", "relay.example"])
    assert.ok(!book.includes(secret), secret);
  assert.equal(mac.book.items["key|later"], undefined);
  assert.equal(mac.settings().tmdbKey, "");
  assert.equal(mac.settings().togetherRelayUrl, "wss://relay.example/room");
  assert.equal(mac.lists().length, 1);
});

test("a secret store that is still opening doesn't look like everything was removed", () => {
  const mac = screen([], { rdKey: "debrid-key" });
  mac.ask({});
  mac.ready(false);
  mac.update({ rdKey: "" });
  look(mac.book, mac.lines, NOW + 5);
  assert.notEqual(mac.book.items["key|debrid|realdebrid"].v, null);
  mac.ready(true);
  look(mac.book, mac.lines, NOW + 6);
  assert.equal(mac.book.items["key|debrid|realdebrid"].v, null);
});

test("a changed password keeps the list, and with it its favorites", () => {
  const mac = screen([
    {
      id: "a",
      name: "Feed",
      url: "u",
      kind: "xtream",
      xtream: { server: "http://tv.example", username: "sam", password: "old" },
    },
  ]);
  mac.ask({});
  mac.ask({ "live.list|feed": { at: NOW, v: feed } }, {}, NOW + 1);
  assert.deepEqual(
    mac.lists().map((list) => [list.id, list.xtream?.password]),
    [["a", "pass word"]],
  );
  mac.ask({ "live.list|feed": { at: NOW + 2, v: null } }, {}, NOW + 3);
  assert.equal(mac.lists().length, 0);
});

test("sign-ins, the PIN, addons and the other keys go along; a sign-out does not", () => {
  const mac = screen([], { omdbKey: "omdb-key", jinaKey: "jina-key" });
  mac.signIns.trakt = { accessToken: "a", refreshToken: "r", createdAt: 1, expiresIn: 9 };
  mac.held.pin = "1234";
  mac.held.addons = [{ url: "https://addon.test/manifest.json", off: false }];
  const first = mac.ask({});
  assert.equal(first.items["key|omdb"]?.v, "omdb-key");
  assert.equal(first.items["key|ts|jinaKey"]?.v, "jina-key");
  assert.deepEqual(first.items["key|trakt"]?.v, mac.signIns.trakt);
  assert.equal(first.items["key|pin"]?.v, "1234");
  assert.deepEqual(first.items[addonKey("https://addon.test/manifest.json")]?.v, {
    url: "https://addon.test/manifest.json",
    n: 0,
  });

  delete mac.signIns.trakt;
  mac.held.pin = undefined;
  look(mac.book, mac.lines, NOW + 10);
  assert.notEqual(mac.book.items["key|trakt"]?.v, null, "signed out here only");
  assert.notEqual(mac.book.items["key|pin"]?.v, null, "a PIN never kept as typed says nothing");

  mac.ask(
    {
      "key|trakt": { at: NOW + 20, v: null },
      "key|ts|jinaKey": { at: NOW + 20, v: "newer" },
      "key|pin": { at: NOW + 20, v: null },
      [addonKey("https://addon.test/manifest.json")]: { at: NOW + 20, v: null },
    },
    {},
    NOW + 30,
  );
  assert.equal(mac.signIns.trakt, undefined);
  assert.equal(mac.settings().jinaKey, "newer");
  assert.equal(mac.held.pin, null);
  assert.deepEqual(mac.held.addons, []);
});

test("own servers go along under the iPhone's keys; one whose sign-in can't be read isn't removed", () => {
  const mac = screen();
  const komga: SharedServer = {
    kind: "komga",
    name: "Comics",
    address: "http://192.168.1.20:25600",
    username: "sam",
    password: "pw",
    key: "",
    usesKey: false,
  };
  const server = {
    id: "own-komga-1",
    kind: "komga",
    name: "Comics",
    baseUrl: komga.address,
    auth: "password",
    username: "sam",
  } as const;
  mac.held.servers = [{ server, shared: komga }];
  const key = serverKey(komga);
  assert.equal(key, "key|server|4a1200a7a15f8e1580d8e0c83cd339c2", "as Swift makes it");
  const first = mac.ask({});
  assert.deepEqual(first.items[key]?.v, { ...komga });
  assert.ok(!JSON.stringify(mac.book).includes("pw"), "the book holds no password");

  mac.held.servers = [];
  mac.held.serversAway = true;
  look(mac.book, mac.lines, NOW + 10);
  assert.notEqual(mac.book.items[key]?.v, null, "a sign-in that couldn't be read says nothing");
  mac.held.servers = [{ server, shared: komga }];
  mac.held.serversAway = false;
  look(mac.book, mac.lines, NOW + 20);
  mac.held.servers = [];
  look(mac.book, mac.lines, NOW + 30);
  assert.equal(mac.book.items[key]?.v, null, "removed here, removed everywhere");

  mac.ask({ [key]: { at: NOW + 40, v: { ...komga } } }, {}, NOW + 50);
  assert.deepEqual(mac.held.placedServers.at(-1), { [key]: { ...komga } });
});
