import assert from "node:assert/strict";
import test from "node:test";
import type { CustomTheme } from "../src/lib/custom-themes";
import { DEFAULT_CUSTOM_COLORS, THEME_PRESETS } from "../src/lib/theme";
import { emptyBook, look, syncAnswer, type SyncItems } from "../src/lib/tv-link/sync";
import { themeLines } from "../src/lib/tv-link/theme-lines";
import {
  contrast,
  OWN_COLORS,
  parseColor,
  portableColors,
  readArt,
  readPortable,
  type PortableTheme,
  type ThemeStores,
} from "../src/lib/tv-link/theme-share";

const NOW = 1_800_000_000_000;
const hex = (text: string) =>
  parseColor(text)
    ?.map((part) =>
      Math.round(part * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");

test("CSS colors are worked out the way a browser paints them", () => {
  for (const [text, painted] of [
    ["#abc", "aabbccff"],
    ["#2c33444d", "2c33444d"],
    ["rgb(255 0 0 / 50%)", "ff000080"],
    ["rgba(123,92,255,0.35)", "7b5cff59"],
    ["hsl(120, 100%, 25%)", "008000ff"],
    ["oklch(1 0 0)", "ffffffff"],
    ["oklch(0.627955 0.257683 29.2339)", "ff0000ff"],
    ["oklch(62.7955% 0.257683 29.2339deg / 0.5)", "ff000080"],
    ["oklab(0.701674 0.274566 -0.169156)", "ff00ffff"],
    ["color(srgb 0 0.5 1)", "0080ffff"],
    ["linear-gradient(180deg, #0a0d14 0%, #181d28 100%)", "0a0d14ff"],
    ["linear-gradient(90deg, rgba(1,2,3,1), red)", "010203ff"],
  ])
    assert.equal(hex(text), painted, text);
  for (const text of ["", "red", "var(--x)", "color-mix(in oklab, red, blue)", "rgb(a b c)", "#12"])
    assert.equal(parseColor(text), null, text);
});

test("every built-in theme can be worked out, with nothing see-through but the lines", () => {
  for (const theme of Object.values(THEME_PRESETS)) {
    const colors = portableColors(theme.tokens);
    assert.ok(colors, theme.id);
    for (const [name, color] of Object.entries(colors)) {
      assert.match(color, /^#[0-9a-f]{8}$/);
      if (!name.startsWith("edge")) assert.ok(color.endsWith("ff"), `${theme.id} ${name}`);
    }
  }
});

const tokens = {
  ...THEME_PRESETS["cool-grey"].tokens,
  "--color-canvas": "#101010",
  "--color-surface": "#ffffff80",
};
const mine: CustomTheme = {
  id: "user:flix-1",
  name: "Flix",
  blurb: "Red and black",
  swatch: ["#000", "#111", "#f00"],
  tokens,
  css: ".secret-css{}",
  js: "secretJs()",
  html: "<b>secret</b>",
  background: { image: "https://pictures.example/a.png", dim: 0.4 },
};

function screen(themes: CustomTheme[], more: Partial<ThemeStores> = {}) {
  let active = "cool-grey";
  const jpegs = new Map<string, string>([["user:flix-1", "/9j/AAAA"]]);
  const stores: ThemeStores = {
    loaded: () => true,
    themes: () => themes,
    save: (theme) => void (themes = [...themes.filter(({ id }) => id !== theme.id), theme]),
    remove: (id) => void (themes = themes.filter((theme) => theme.id !== id)),
    shown: () => undefined,
    own: () => null,
    jpeg: (id) => jpegs.get(id),
    active: () => active,
    use: (id) => void (active = id),
    known: (id) => id in THEME_PRESETS || themes.some((theme) => theme.id === id),
    follows: () => false,
    ...more,
  };
  const book = emptyBook();
  const lines = themeLines(stores);
  return {
    book,
    lines,
    stores,
    jpegs,
    themes: () => themes,
    active: () => active,
    ask: (items: SyncItems, rest: object = {}, now = NOW) =>
      syncAnswer({ book, lines, stremio: false, save: () => {} }, { v: 1, items, ...rest }, now)
        .body as unknown as { items: SyncItems; want: string[] },
  };
}

const fromPhone = (patch: Partial<PortableTheme> = {}): PortableTheme => ({
  id: "user:mint-2",
  name: "Mint",
  credit: "Sam",
  colors: {
    ...portableColors(THEME_PRESETS.nord.tokens)!,
    canvas: "#202020ff",
    ink: "#303030ff",
    inkMuted: "#282828ff",
  },
  background: { dim: 0.5 },
  serif: false,
  ...patch,
});

test("a theme travels as colors and a picture, never with its code", () => {
  const mac = screen([mine]);
  const { items } = mac.ask({});
  const sent = items["theme|user:flix-1"].v as unknown as PortableTheme;
  assert.deepEqual([sent.name, sent.background, sent.serif], ["Flix", { dim: 0.4 }, true]);
  assert.equal(sent.colors.canvas, "#101010ff");
  assert.equal(sent.colors.surface, "#888888ff", "laid over the page's own color");
  assert.ok(!/secret|pictures\.example/.test(JSON.stringify(items)));
  assert.deepEqual(items["theme.art|user:flix-1"].v, { jpeg: "/9j/AAAA" });
});

test("a theme from a phone is listed here, readable, and can get its picture later", () => {
  const mac = screen([mine]);
  const { want } = mac.ask(
    { "theme|user:mint-2": { at: NOW - 5, v: fromPhone() as never } },
    { have: { "theme.art|user:mint-2": NOW - 5 } },
  );
  assert.deepEqual(want, ["theme.art|user:mint-2"]);
  const got = mac.themes().find(({ id }) => id === "user:mint-2")!;
  assert.deepEqual([got.name, got.credit?.name, got.css], ["Mint", "Sam", undefined]);
  assert.ok(contrast(got.tokens["--color-ink"], got.tokens["--color-canvas"]) >= 4.5);
  assert.ok(contrast(got.tokens["--color-ink-muted"], got.tokens["--color-canvas"]) >= 3);

  mac.ask({ "theme.art|user:mint-2": { at: NOW - 5, v: { jpeg: "/9j/BBBB" } } });
  const image = mac.themes().find(({ id }) => id === "user:mint-2")!.background?.image;
  assert.equal(image, "data:image/jpeg;base64,/9j/BBBB");
  // Its own copy of the picture isn't there yet. That doesn't take it off the phone.
  look(mac.book, mac.lines, NOW + 5);
  assert.notEqual(mac.book.items["theme.art|user:mint-2"]?.v, null);

  mac.ask({ "theme|user:flix-1": { at: NOW + 1, v: null } }, {}, NOW + 2);
  assert.deepEqual(
    mac.themes().map(({ id }) => id),
    ["user:mint-2"],
  );
});

test("a newer look from the phone keeps what only this app knows about a theme", () => {
  const mac = screen([mine]);
  mac.ask({});
  const next = fromPhone({ id: "user:flix-1", name: "Flix 2", background: { dim: 0.1 } });
  mac.ask({ "theme|user:flix-1": { at: NOW + 5, v: next as never } }, {}, NOW + 6);
  const [theme] = mac.themes();
  assert.deepEqual(
    [theme.name, theme.css, theme.background],
    ["Flix 2", ".secret-css{}", { image: "https://pictures.example/a.png", dim: 0.1 }],
  );
});

test("odd themes and pictures are turned away", () => {
  const good = fromPhone();
  assert.ok(readPortable(good as never));
  for (const bad of [
    null,
    [],
    "theme",
    { ...good, id: "cool-grey" },
    { ...good, id: "user:<b>" },
    { ...good, name: " " },
    { ...good, colors: { ...good.colors, ink: "red" } },
    { ...good, colors: { ...good.colors, edge: "url(https://x.example)" } },
    { ...good, colors: undefined },
  ])
    assert.equal(readPortable(bad as never), null);
  assert.equal(readPortable({ ...good, background: { dim: 9 } } as never)?.background?.dim, 1);
  for (const bad of [null, {}, { jpeg: 5 }, { jpeg: "PHN2Zz4=" }, { jpeg: '/9j/"><b>' }])
    assert.equal(readArt(bad as never), null);
  assert.match(readArt({ jpeg: "iVBORw0KGgoAAAA=" }) ?? "", /^data:image\/png/);
});

test("the theme in use is followed only where that is turned on", () => {
  const item = (id: string, at: number) => ({ "theme.use": { at, v: { id } } });
  const off = screen([mine]);
  off.ask(item("nord", NOW));
  assert.equal(off.active(), "cool-grey");
  assert.equal(off.ask({}).items["theme.use"]?.at, NOW, "still passed on to the others");

  const on = screen([mine], { follows: () => true });
  on.ask({});
  on.ask(item("crunchy", NOW + 1), {}, NOW + 9);
  assert.equal(on.active(), "crunch", "known here by another name");
  on.ask(item("user:flix-1", NOW + 2), {}, NOW + 9);
  assert.equal(on.active(), "user:flix-1");
  on.ask(item("user:not-here", NOW + 3), {}, NOW + 9);
  assert.equal(on.active(), "user:flix-1", "an unknown theme changes nothing");
});

test("Studio grey travels as Studio with its look beside it", () => {
  type Use = { id: string; look?: string };
  const sent = (from: ReturnType<typeof screen>) => from.ask({}).items["theme.use"];
  const item = (v: Use, at: number) => ({ "theme.use": { at, v } });
  const grey = { id: "studio", look: "studio-grey" };

  const tv = screen([mine], { follows: () => true });
  tv.ask({});
  tv.stores.use("studio-grey");
  assert.deepEqual(sent(tv).v, grey);
  tv.stores.use("studio");
  assert.deepEqual(sent(tv).v, { id: "studio" }, "every other theme is sent as before");
  tv.stores.use("studio-grey");

  const other = screen([mine], { follows: () => true });
  other.ask(item(grey, NOW + 1), {}, NOW + 9);
  assert.equal(other.active(), "studio-grey");
  other.ask(item({ id: "studio" }, NOW + 2), {}, NOW + 9);
  assert.equal(other.active(), "studio");
  other.ask(item({ id: "studio-grey" }, NOW + 3), {}, NOW + 9);
  assert.equal(other.active(), "studio-grey", "the plain name is understood too");

  // The line of an app from before Studio grey: it only looks at the id.
  const old = screen([mine], { follows: () => true, known: (id) => id === "studio" });
  old.ask(item(grey, NOW + 1), {}, NOW + 9);
  assert.equal(old.active(), "studio");
  assert.deepEqual(sent(old), { at: NOW + 1, v: grey }, "passed on whole");
});

test("what came in by sync is never sent back as a change", () => {
  for (const v of [
    { id: "studio", look: "studio-grey" },
    { id: "studio", look: "studio-later" },
    { id: "studio-grey" },
    { id: "studio-later" },
  ]) {
    const tv = screen([mine], { follows: () => true });
    tv.ask({});
    const before = tv.active();
    tv.ask({ "theme.use": { at: NOW + 1, v } }, {}, NOW + 9);
    if (v.id === "studio-later") assert.equal(tv.active(), before, "unknown changes nothing");
    assert.equal(look(tv.book, tv.lines, NOW + 20), false, JSON.stringify(v));
    assert.deepEqual(tv.book.items["theme.use"], { at: NOW + 1, v });
  }
});

test("a list of themes that is still loading doesn't look empty", () => {
  let loaded = true;
  const mac = screen([mine], { loaded: () => loaded });
  mac.ask({});
  loaded = false;
  mac.stores.remove("user:flix-1");
  look(mac.book, mac.lines, NOW + 5);
  assert.ok(mac.book.items["theme|user:flix-1"].v);
  loaded = true;
  look(mac.book, mac.lines, NOW + 6);
  assert.equal(mac.book.items["theme|user:flix-1"].v, null);
});

test("the person's own colors travel under one name and stay theirs here", () => {
  const own = {
    colors: DEFAULT_CUSTOM_COLORS,
    fontPair: "general-sans" as const,
    image: null,
    dim: 0.65,
  };
  const mac = screen([], { own: () => own });
  const sent = mac.ask({}).items[`theme|${OWN_COLORS}`].v as unknown as PortableTheme;
  assert.deepEqual([sent.serif, sent.colors.canvas], [false, "#1f2128ff"]);
  const theirs = fromPhone({ id: OWN_COLORS });
  mac.ask({ [`theme|${OWN_COLORS}`]: { at: NOW + 1, v: theirs as never } }, {}, NOW + 2);
  assert.deepEqual(mac.themes(), []);
});
