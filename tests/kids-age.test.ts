import assert from "node:assert/strict";
import test from "node:test";

Object.assign(globalThis, {
  window: Object.assign(globalThis, { addEventListener() {}, removeEventListener() {} }),
  document: { addEventListener() {}, documentElement: {}, visibilityState: "visible" },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 },
});

const { kidsCap, kidsToAdopt } = await import("../src/lib/kids-age.ts");

const kid = (id: string, age: number) => ({
  id,
  kid: { age, curfewMinutes: null, parentPinHash: null },
});

test("an age chosen on the big screen goes to the kids who never had one set", () => {
  const profiles = [
    { id: "parent", kid: null },
    kid("untouched", 7),
    kid("set", 5),
    kid("nuvio-2", 7),
  ];
  assert.deepEqual(kidsToAdopt(profiles, 3), ["untouched"]);
  assert.deepEqual(kidsToAdopt(profiles, null), []);
  assert.deepEqual(kidsToAdopt(profiles, 7), []);
});

test("younger kids get G films, also at ages between the offered ones", () => {
  assert.equal(kidsCap(6).movie, "G");
  assert.equal(kidsCap(7).movie, "PG");
  assert.equal(kidsCap(3).kidsGenreTv, true);
});
