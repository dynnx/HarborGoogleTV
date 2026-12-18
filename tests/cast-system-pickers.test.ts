import assert from "node:assert/strict";
import test from "node:test";
import {
  castButtonState,
  castMenuNote,
  castNetworkScan,
  harborsNote,
  remotePromptProblem,
  systemPickers,
  type CastEnv,
} from "../src/lib/cast/system-cast";

const desktop: CastEnv = { web: false, android: false, macos: false };
const mac: CastEnv = { web: false, android: false, macos: true };
const web: CastEnv = { web: true, android: false, macos: false };
const googleTv: CastEnv = { web: false, android: true, macos: false };

test("the pickers follow what the element offers", () => {
  assert.deepEqual(systemPickers(null), { airplay: false, googleCast: false });
  assert.deepEqual(
    systemPickers({}),
    { airplay: false, googleCast: false },
    "ExoPlayer's fake video",
  );
  assert.deepEqual(systemPickers({ webkitShowPlaybackTargetPicker: () => {} }), {
    airplay: true,
    googleCast: false,
  });
  const remote = { prompt: async () => {} };
  assert.deepEqual(systemPickers({ remote }), { airplay: false, googleCast: true });
  assert.equal(systemPickers({ remote, disableRemotePlayback: true }).googleCast, false);
});

test("Harbor's own device scan runs only where its desktop backend is", () => {
  assert.equal(castNetworkScan(desktop), true);
  assert.equal(castNetworkScan(mac), true);
  assert.equal(castNetworkScan(web), false);
  assert.equal(castNetworkScan(googleTv), false);
});

test("the menu says what it cannot reach", () => {
  assert.equal(castMenuNote(desktop, false), null);
  assert.ok(castMenuNote(web, true));
  assert.ok(castMenuNote(googleTv, false));
  assert.ok(
    castMenuNote(mac, false),
    "mpv on a Mac: AirPlay 2 receivers are missing from the scan",
  );
  assert.equal(castMenuNote(mac, true), null, "the AirPlay picker covers them");
  assert.ok(harborsNote(web, false));
  assert.equal(harborsNote(web, true), null);
  assert.equal(harborsNote(googleTv, true), null);
});

test("the cast button is on whenever some way to cast exists", () => {
  assert.equal(castButtonState({ airplay: false, chromecast: true }, desktop).enabled, true);
  assert.equal(castButtonState({ airplay: true, chromecast: false }, web).enabled, true);
  const tv = castButtonState({ airplay: false, chromecast: false }, googleTv);
  const browser = castButtonState({ airplay: false, chromecast: false }, web);
  const external = castButtonState({ airplay: false, chromecast: false, external: true }, desktop);
  assert.equal(tv.enabled || browser.enabled || external.enabled, false);
  assert.notEqual(tv.reason, browser.reason);
  assert.notEqual(browser.reason, external.reason);
});

test("closing Chrome's picker is not an error", () => {
  const named = (name: string) => Object.assign(new Error("x"), { name });
  assert.equal(remotePromptProblem(named("AbortError")), null);
  assert.equal(remotePromptProblem(named("NotAllowedError")), null);
  const missing = remotePromptProblem(named("NotFoundError"));
  const refused = remotePromptProblem(named("NotSupportedError"));
  assert.ok(missing && refused && missing !== refused);
  assert.ok(remotePromptProblem(new DOMException("x", "InvalidStateError")));
  assert.ok(remotePromptProblem("odd"));
});
