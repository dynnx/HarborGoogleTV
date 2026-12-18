import "./_localstorage-stub.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  planServers,
  readSharedServer,
  serverKey,
  serverValue,
  serverValues,
  type HeldServer,
  type SharedServer,
} from "../src/lib/own-servers/link.ts";

const { loadSecrets } = await import("../src/lib/secret-store.ts");
const store = await import("../src/lib/own-servers/store.ts");
await loadSecrets();

const komga: SharedServer = {
  kind: "komga",
  name: "Comics",
  address: "http://192.168.1.20:25600",
  username: "sam",
  password: "pw",
  key: "",
  usesKey: false,
};
const held = (shared: SharedServer, id = "own-1"): HeldServer => ({
  server: { id, kind: shared.kind, name: shared.name, baseUrl: shared.address, auth: "password" },
  shared,
});

test("keys are the ones the iPhone and the Apple TV make", () => {
  assert.equal(serverKey(komga), "key|server|4a1200a7a15f8e1580d8e0c83cd339c2");
  const feed = "http://h.test/opds/abcdefghijklmnopqrstu/feed";
  assert.equal(
    serverKey({ kind: "opds", address: feed, username: "", usesKey: false }),
    "key|server|558c3e6869068e0bb767ce64c1f8c6a0",
  );
  // With a key nobody signs in by name, so the name stays out of it.
  assert.equal(
    serverKey({
      kind: "audiobookshelf",
      address: "https://abs.test/audiobookshelf",
      username: "x",
      usesKey: true,
    }),
    "key|server|fdaa857d7d4c6e394338a02244dc4c58",
  );
});

test("odd values are dropped, as the iPhone drops them", () => {
  assert.deepEqual(readSharedServer(serverValue(komga)), komga);
  assert.equal(readSharedServer({ ...komga, kind: "plex" }), null);
  assert.equal(readSharedServer({ ...komga, address: "ftp://x.test" }), null);
  assert.equal(readSharedServer({ ...komga, address: "http://u:p@x.test" }), null);
  assert.equal(readSharedServer({ ...komga, password: "" }), null, "no way to sign in");
  assert.ok(readSharedServer({ ...komga, kind: "opds", password: "" }), "an open feed is fine");
  assert.equal(readSharedServer({ ...komga, name: "" })?.name, "Komga");
});

test("a plan adds, leaves the same alone, removes and follows a move", () => {
  const key = serverKey(komga);
  assert.deepEqual(planServers({ [key]: serverValue(komga) }, []), {
    remove: [],
    save: [{ shared: komga }],
  });
  assert.deepEqual(planServers({ [key]: serverValue(komga) }, [held(komga)]), {
    remove: [],
    save: [],
  });
  const renamed = { ...komga, name: "Mine" };
  assert.deepEqual(planServers({ [key]: serverValue(renamed) }, [held(komga)]), {
    remove: [],
    save: [{ shared: renamed, id: "own-1" }],
  });
  assert.deepEqual(planServers({ [key]: null }, [held(komga)]), { remove: ["own-1"], save: [] });
  const moved = { ...komga, address: "http://10.0.0.5:25600" };
  assert.deepEqual(
    planServers({ [key]: null, [serverKey(moved)]: serverValue(moved) }, [held(komga)]),
    { remove: [], save: [{ shared: moved, id: "own-1" }] },
  );
  assert.deepEqual(planServers({ "key|server|00": serverValue(komga) }, []).save, [], "wrong key");
});

test("servers kept here are passed on with how they sign in, never a token for this device only", () => {
  store.saveOwnServer(
    {
      id: "k",
      kind: "komga",
      name: "K",
      baseUrl: "http://192.168.1.20:25600",
      auth: "password",
      username: "sam",
    },
    "pw",
  );
  store.saveOwnServer(
    { id: "a", kind: "audiobookshelf", name: "A", baseUrl: "https://abs.test", auth: "key" },
    JSON.stringify({ access: "t", refresh: "r" }),
  );
  store.saveOwnServer(
    {
      id: "o",
      kind: "opds",
      name: "O",
      baseUrl: "http://h.test/opds/harbor-own-key/feed",
      auth: "none",
    },
    null,
    "abcdefghijklmnopqrstu",
  );
  const shared = Object.fromEntries(
    store.sharedOwnServers().map((item) => [item.server.id, item.shared]),
  );
  assert.deepEqual(shared.k, { ...komga, name: "K" });
  assert.equal(shared.a, null, "an Audiobookshelf token pair stays here");
  assert.equal(
    shared.o?.address,
    "http://h.test/opds/abcdefghijklmnopqrstu/feed",
    "the whole feed",
  );
  assert.equal(Object.keys(serverValues(store.sharedOwnServers())).length, 2);

  // Signed in with a password: that is what goes along, so the iPhone signs in itself.
  const login = { username: "amy", password: "pw2", key: "", usesKey: false };
  store.saveOwnServer(
    { id: "a", kind: "audiobookshelf", name: "A", baseUrl: "https://abs.test", auth: "key" },
    JSON.stringify({ access: "t2", refresh: "r2" }),
    undefined,
    login,
  );
  assert.deepEqual(store.sharedOwnServers().find((item) => item.server.id === "a")?.shared, {
    kind: "audiobookshelf",
    name: "A",
    address: "https://abs.test",
    ...login,
  });
  // A new secret typed here makes the old one passed on stale.
  store.saveOwnServer(
    { id: "a", kind: "audiobookshelf", name: "A", baseUrl: "https://abs.test", auth: "key" },
    "api-key",
  );
  assert.equal(
    store.sharedOwnServers().find((item) => item.server.id === "a")?.shared?.key,
    "api-key",
  );
  assert.equal(store.ownServerSecretsMissing(), false);
  store.saveOwnServerSecret("k", null);
  assert.equal(store.ownServerSecretsMissing(), true);
  for (const id of ["k", "a", "o"]) store.removeOwnServer(id);
});
