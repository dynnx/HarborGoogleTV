import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  bpMenuOrder,
  bpMenuPlaces,
  bpNavActive,
  type BpNavKind,
} from "../src/views/big-picture/bp-studio-places.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const kindsIn = (text: string) =>
  [...text.matchAll(/(?:kind: |\| )"([a-z-]+)"/g)].map((m) => m[1] as BpNavKind);

const routes = read("src/lib/big-picture.tsx");
const tabKinds = kindsIn(/export type BigPictureTabKind =([^;]+);/.exec(routes)?.[1] ?? "");
const roomKinds = [...new Set(kindsIn(routes).filter((kind) => kind.startsWith("more-")))];
const every: BpNavKind[] = [...tabKinds, ...roomKinds];

const menuSource = read("src/views/big-picture/bp-studio-nav.tsx");
const rooms = kindsIn(/const ROOMS[^=]*=\s*\[([\s\S]*?)\n\];/.exec(menuSource)?.[1] ?? "");
const tabs = kindsIn(
  /const TABS[^=]*=\s*\[([\s\S]*?)\n\];/.exec(read("src/views/big-picture/bp-top-bar.tsx"))?.[1] ??
    "",
);

test("the pages stand in the agreed order", () => {
  assert.deepEqual(bpMenuPlaces([...every].reverse()), {
    search: ["search"],
    pinned: ["home", "movies", "shows", "anime", "manga", "discover", "live", "sports"],
    library: ["library", "more-books", "more-audiobooks", "collections", "more-calendar"],
    more: [
      "more-kids",
      "more-sites",
      "more-addons",
      "more-extensions",
      "more-together",
      "more-phone",
      "more-account",
      "more",
    ],
    foot: ["settings"],
  });
});

test("every page the app has is in the menu, once", () => {
  assert.ok(tabKinds.length >= 13 && roomKinds.length >= 10, "the page types were not found");
  assert.deepEqual([...rooms].sort(), [...roomKinds].sort());
  assert.deepEqual([...tabs].sort(), [...tabKinds].sort());
  assert.deepEqual([...bpMenuOrder(bpMenuPlaces(every))].sort(), [...every].sort());
});

test("a page without a place goes in More, above See all", () => {
  const fresh = "more-something" as BpNavKind;
  const places = bpMenuPlaces([fresh, "more", "home", "more-kids"]);
  assert.deepEqual(places.more, ["more-kids", fresh, "more"]);
  assert.deepEqual(bpMenuOrder(places), ["home", "more-kids", fresh, "more"]);
});

test("a hidden page leaves no gap behind", () => {
  const places = bpMenuPlaces(every.filter((kind) => kind !== "manga" && kind !== "more-books"));
  assert.ok(!places.pinned.includes("manga"));
  assert.equal(places.pinned[4], "discover");
  assert.equal(places.library[1], "more-audiobooks");
});

test("the menu opens on the row of the page that is open", () => {
  assert.equal(bpNavActive(["home"], every), "home");
  assert.equal(bpNavActive(["home", "more-calendar"], every), "more-calendar");
  assert.equal(bpNavActive(["home", "movies", "detail"], every), "movies");
  assert.equal(bpNavActive(["home", "collections", "tmdb-collection"], every), "collections");
  assert.equal(bpNavActive(["home", "manga-reader"], every), "manga");
  // A room this profile has no row for lights More, and a page of no room lights Home.
  assert.equal(bpNavActive(["home", "more-kids"], ["home", "more"]), "more");
  assert.equal(bpNavActive(["person"], every), "home");
});
