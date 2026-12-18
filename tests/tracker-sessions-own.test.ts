import "./_localstorage-stub.ts";
import assert from "node:assert/strict";
import test from "node:test";

const { loadSecrets } = await import("../src/lib/secret-store.ts");
const { trackerSessions } = await import("../src/lib/cloud/tracker-sessions.ts");
const trakt = await import("../src/lib/trakt/session.ts");
const simkl = await import("../src/lib/simkl/session.ts");
const { traktRequest } = await import("../src/lib/trakt/client.ts");
const { TRAKT_CLIENT_ID, TRAKT_TOKEN_PROXY } = await import("../src/lib/trakt/config.ts");
const { SIMKL_CLIENT_ID } = await import("../src/lib/simkl/config.ts");
await loadSecrets();

const stores = trackerSessions(
  () => "default",
  () => false,
);
const now = Math.floor(Date.now() / 1000);
const pair = {
  accessToken: "a1",
  refreshToken: "r1",
  createdAt: now,
  expiresIn: 86400,
  username: "sam",
};

test("a Trakt sign-in from somebody's own app is used under that app's id and never refreshed here", async () => {
  stores.trakt.set({ ...pair, own: true });
  assert.equal(trakt.getSession(), null, "own without its app id says nothing usable");
  stores.trakt.set({ ...pair, own: true, clientId: "their-app" });
  assert.equal(trakt.getSession()?.clientId, "their-app");
  assert.equal(trakt.getSession()?.clientId ?? TRAKT_CLIENT_ID, "their-app");
  assert.deepEqual(stores.trakt.get(), { ...pair, own: true, clientId: "their-app" });

  const calls: { url: string; headers: Record<string, string> }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), headers: (init?.headers ?? {}) as Record<string, string> });
    return new Response("", { status: 401 });
  }) as typeof fetch;
  try {
    await assert.rejects(traktRequest("/users/settings"));
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(calls[0].headers["trakt-api-key"], "their-app");
  assert.ok(
    !calls.some((call) => call.url === TRAKT_TOKEN_PROXY),
    "no refresh with Harbor's secret",
  );
  assert.equal(trakt.getSession()?.accessToken, "a1", "and still signed in");

  stores.trakt.set({ ...pair, accessToken: "old", createdAt: now - 10 });
  assert.equal(trakt.getSession()?.accessToken, "a1", "an older pair is spent");
  stores.trakt.set({ ...pair, accessToken: "a2", createdAt: now + 10 });
  assert.equal(trakt.getSession()?.clientId, undefined, "Harbor's own app again");
  assert.equal(trakt.getSession()?.clientId ?? TRAKT_CLIENT_ID, TRAKT_CLIENT_ID);
  trakt.setSession(null);
});

test("a Simkl sign-in from somebody's own app works under its id", () => {
  stores.simkl.set({ accessToken: "s1", username: "sam", own: true });
  assert.equal(simkl.getSession(), null);
  stores.simkl.set({ accessToken: "s1", username: "sam", own: true, clientId: "their-simkl" });
  assert.equal(simkl.getSession()?.clientId ?? SIMKL_CLIENT_ID, "their-simkl");
  assert.deepEqual(stores.simkl.get(), {
    accessToken: "s1",
    username: "sam",
    own: true,
    clientId: "their-simkl",
  });
  stores.simkl.set({ accessToken: "s1", username: "sam" });
  assert.equal(
    simkl.getSession()?.clientId ?? SIMKL_CLIENT_ID,
    SIMKL_CLIENT_ID,
    "the same token under Harbor's app",
  );
  simkl.setSession(null);
});
