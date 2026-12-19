import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeTheme } from "../src/lib/settings/load.ts";
import { DEFAULT_THEME, TOP_BAR_STYLES, type TopBarStyle } from "../src/lib/theme.ts";
import { bpBarPlaces, bpBarStyle } from "../src/views/big-picture/bp-bar-style.ts";
import { setBpTvShell } from "../src/views/big-picture/bp-logic.ts";
import { bpMenuIsLeft } from "../src/views/big-picture/bp-menu-side.ts";
import type { BpNavKind } from "../src/views/big-picture/bp-studio-places.ts";
import { bpTabKinds, type BpTabGate } from "../src/views/big-picture/bp-top-bar.tsx";

const ROOMS: BpNavKind[] = [
  "more-books",
  "more-audiobooks",
  "more-calendar",
  "more-kids",
  "more-sites",
  "more-addons",
  "more-extensions",
  "more-together",
  "more-phone",
  "more-account",
];

const GATE: BpTabGate = {
  animeHidden: false,
  kid: false,
  sportsDeclined: false,
  locked: false,
  hiddenTabs: {} as BpTabGate["hiddenTabs"],
  navHidden: [],
  navOrder: [],
};

const places = (gate: Partial<BpTabGate> = {}, rooms = ROOMS) => {
  const all = { ...GATE, ...gate };
  return bpBarPlaces([...bpTabKinds(all), ...rooms], all.navOrder, ROOMS);
};

test("the menu starts at the top on the television only, and a saved side stays", () => {
  const fresh = sanitizeTheme(undefined).menuPosition;
  assert.equal(fresh, undefined, "the default is not written into the settings");
  try {
    setBpTvShell(true);
    assert.equal(bpMenuIsLeft(fresh), false);
    assert.equal(bpMenuIsLeft(sanitizeTheme({ menuPosition: "left" }).menuPosition), true);
    assert.equal(bpMenuIsLeft(sanitizeTheme({ menuPosition: "top" }).menuPosition), false);
    setBpTvShell(false);
    assert.equal(bpMenuIsLeft(fresh), true);
    assert.equal(bpMenuIsLeft("top"), false);
  } finally {
    setBpTvShell(false);
  }
});

test("a style that was never picked or is not known is the icons", () => {
  const style = (topBarStyle: unknown) =>
    bpBarStyle({ theme: { topBarStyle: topBarStyle as TopBarStyle | undefined } });
  assert.equal(style(undefined), "icons");
  assert.equal(style("neon"), "icons");
  for (const known of TOP_BAR_STYLES) assert.equal(style(known), known);
});

test("loading keeps a known style and drops any other", () => {
  assert.equal(sanitizeTheme({ ...DEFAULT_THEME, topBarStyle: "slide" }).topBarStyle, "slide");
  const odd = sanitizeTheme({ ...DEFAULT_THEME, topBarStyle: "neon" as TopBarStyle });
  assert.equal("topBarStyle" in odd, false);
});

test("the bar has the agreed rooms and everything else is under More", () => {
  const { search, rooms, more } = places();
  assert.equal(search, true);
  assert.deepEqual(rooms, [
    "home",
    "movies",
    "shows",
    "anime",
    "manga",
    "sports",
    "live",
    "library",
  ]);
  assert.deepEqual(more, ["discover", "collections", ...ROOMS, "settings"]);
});

test("every page has exactly one place", () => {
  const open = [...bpTabKinds(GATE), ...ROOMS.slice(1), "more-new" as BpNavKind];
  const { kinds } = bpBarPlaces(open, [], ROOMS);
  assert.deepEqual([...kinds].sort(), [...open].sort());
});

test("a hidden page leaves the bar, and a hidden room brings back the page that lists it", () => {
  const { rooms, more } = places({ animeHidden: true, sportsDeclined: true });
  assert.equal(rooms.includes("anime"), false);
  assert.equal(rooms.includes("sports"), false);
  assert.equal(more.includes("anime"), false);
  assert.equal(places({}, ROOMS.slice(1)).more.at(-1), "more");
});

test("a kids menu has only the kids pages", () => {
  const open = bpTabKinds({ ...GATE, kid: true });
  const { search, rooms, more } = bpBarPlaces(open, [], []);
  assert.deepEqual(
    [...rooms, ...more, ...(search ? ["search"] : [])].sort(),
    [...open].filter((kind) => kind !== "more").sort(),
  );
});

test("a saved order moves the rooms it names and leaves the others in place", () => {
  assert.deepEqual(places({ navOrder: ["library", "movies", "home"] }).rooms, [
    "library",
    "movies",
    "shows",
    "anime",
    "manga",
    "sports",
    "live",
    "home",
  ]);
});
