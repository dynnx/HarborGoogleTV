import assert from "node:assert/strict";
import test from "node:test";
import { resetHomeRows, type HomeRowCustomization } from "../src/lib/home-customization";
import { bpOwnRowSlots, moveBpOwnRow, safeHomeRows } from "../src/views/big-picture/bp-home-rows";

const CATALOG = ["trending", "popular", "new"];
const saved = (over: Partial<HomeRowCustomization> = {}) => ({ ...resetHomeRows(), ...over });
const places = (custom: HomeRowCustomization, catalog = CATALOG) =>
  bpOwnRowSlots(custom, catalog).map(({ key, after }) => `${key}<${after ?? "top"}`);

test("with nothing saved the three rows lead, in their first order", () => {
  const lead = ["home-manga<top", "new-episodes<top", "coming-up<top"];
  assert.deepEqual(places(saved()), lead);
  assert.deepEqual(
    places(saved({ order: ["popular", "trending"] }), ["popular", "trending"]),
    lead,
  );
  assert.deepEqual(places(saved(), []), lead);
});

test("a saved order puts them among the catalog rows", () => {
  const custom = saved({ order: ["new-episodes", "trending", "coming-up", "popular"] });
  assert.deepEqual(places(custom), ["home-manga<top", "new-episodes<top", "coming-up<trending"]);
});

test("rows this TV does not have are no place to stand under", () => {
  const custom = saved({ order: ["home-sports", "coming-up", "gone", "home-manga", "trending"] });
  assert.deepEqual(places(custom), ["new-episodes<top", "coming-up<top", "home-manga<top"]);
});

test("a move changes the order shown and leaves the catalog rows alone", () => {
  const once = moveBpOwnRow(saved(), CATALOG, "home-manga", 1);
  assert.deepEqual(once.order, ["new-episodes", "home-manga", "coming-up"]);
  const down = moveBpOwnRow(saved(), CATALOG, "coming-up", 1);
  assert.deepEqual(down.order, ["home-manga", "new-episodes", "trending", "coming-up"]);
  assert.deepEqual(moveBpOwnRow(down, CATALOG, "coming-up", -1).order, [
    "home-manga",
    "new-episodes",
    "coming-up",
    "trending",
  ]);
});

test("a move steps over rows only another device has, and keeps them", () => {
  const custom = saved({ order: ["coming-up", "home-sports", "trending", "popular"] });
  assert.deepEqual(moveBpOwnRow(custom, CATALOG, "coming-up", 1).order, [
    "home-manga",
    "new-episodes",
    "home-sports",
    "trending",
    "coming-up",
    "popular",
  ]);
});

test("a move past either end changes nothing", () => {
  const custom = saved();
  assert.equal(moveBpOwnRow(custom, CATALOG, "home-manga", -1), custom);
  assert.equal(moveBpOwnRow(custom, [], "coming-up", 1), custom);
});

test("a damaged synced layout still gives a Home", () => {
  for (const raw of [undefined, null, 5, "x", [], { order: "a", hidden: 4, renamed: [] }]) {
    const custom = safeHomeRows(raw);
    assert.deepEqual(custom.order, []);
    assert.deepEqual(custom.hidden, []);
    assert.deepEqual(custom.renamed, {});
  }
  const mixed = safeHomeRows({
    order: ["trending", null, "trending", "coming-up"],
    renamed: { trending: "Hot", popular: 3 },
    cwTop: true,
  });
  assert.deepEqual(mixed.order, ["trending", "coming-up"]);
  assert.deepEqual(mixed.renamed, { trending: "Hot" });
  assert.equal(mixed.cwTop, true);
});
