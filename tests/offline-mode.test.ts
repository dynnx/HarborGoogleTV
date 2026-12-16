import assert from "node:assert/strict";
import test from "node:test";

test("a short drop is waited out, a longer one and the switch count", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const stored = new Map<string, string>();
  const target = new EventTarget();
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
  Object.assign(globalThis, {
    window: target,
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    },
  });
  const { isOffline, isOfflineByChoice, setOfflineByChoice } =
    await import("../src/lib/offline-mode.ts");
  assert.equal(isOffline(), false);

  target.dispatchEvent(new Event("offline"));
  t.mock.timers.tick(500);
  target.dispatchEvent(new Event("online"));
  t.mock.timers.tick(10_000);
  assert.equal(isOffline(), false);

  target.dispatchEvent(new Event("offline"));
  t.mock.timers.tick(10_000);
  assert.equal(isOffline(), true);
  assert.equal(isOfflineByChoice(), false);
  target.dispatchEvent(new Event("online"));
  assert.equal(isOffline(), false);

  setOfflineByChoice(true);
  assert.equal(isOffline(), true);
  assert.equal(stored.size, 1);
  setOfflineByChoice(false);
  assert.equal(isOffline(), false);
  assert.equal(stored.size, 0);
});
