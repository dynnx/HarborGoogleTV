import assert from "node:assert/strict";
import test from "node:test";
import "./_localstorage-stub.ts";
import { parseStoredSettings } from "../src/lib/settings/load.ts";
import { serializeSettings } from "../src/lib/settings/profile-store.ts";
import {
  DEFAULT_THEME,
  fontPairForTheme,
  isStudioTheme,
  THEME_PRESETS,
  themeForLook,
} from "../src/lib/theme.ts";
import { BP_TOKENS } from "../src/views/big-picture/bp-tokens.ts";
import { bpThemeOptions } from "../src/views/big-picture/bp-settings-catalog.ts";
import { bpStudioOn } from "../src/views/big-picture/studio/use-bp-studio.ts";
import { contrast } from "../src/lib/tv-link/theme-share.ts";
import { BP_STUDIO_TOKENS } from "../src/views/big-picture/studio/bp-studio-tokens.ts";

const load = (raw: unknown) => parseStoredSettings(JSON.stringify(raw)).settings;

test("Studio is the default, with its own typeface", () => {
  assert.equal(DEFAULT_THEME.preset, "studio");
  assert.equal(DEFAULT_THEME.fontPair, "inter");
  assert.equal(Object.keys(THEME_PRESETS)[0], "studio");
  assert.equal(parseStoredSettings(null).settings.theme.preset, "studio");
});

test("a profile on the old default moves to Studio once and keeps its other choices", () => {
  const { theme } = load({
    theme: { preset: "cool-grey", fontPair: "sentient-switzer", backgroundDim: 0.3 },
  });
  assert.equal(theme.preset, "studio");
  assert.equal(theme.fontPair, "inter");
  assert.equal(theme.backgroundDim, 0.3);
  assert.equal(load({ theme: { preset: "cool-grey", fontPair: "plex" } }).theme.fontPair, "plex");
});

test("other themes are left alone, and going back to Harbor classic stays", () => {
  assert.equal(load({ theme: { preset: "nord", fontPair: "plex" } }).theme.preset, "nord");
  const moved = load({ theme: { preset: "cool-grey" } });
  const back = { ...moved, theme: { ...moved.theme, preset: "cool-grey" as const } };
  assert.equal(parseStoredSettings(serializeSettings(back)).settings.theme.preset, "cool-grey");
});

test("Harbor classic gets its old typeface back; a picked typeface is kept", () => {
  assert.equal(fontPairForTheme("cool-grey", "inter"), "sentient-switzer");
  assert.equal(fontPairForTheme("studio", "sentient-switzer"), "inter");
  assert.equal(fontPairForTheme("cool-grey", "plex"), "plex");
  assert.equal(fontPairForTheme("nord", "inter"), "inter");
});

test("near black and Studio grey are both Studio, and are found by their own ids", () => {
  assert.equal(THEME_PRESETS.studio.tokens["--color-canvas"], "#0c0d10");
  assert.equal(THEME_PRESETS["studio-grey"].tokens["--color-canvas"], "#1a1a1a");
  for (const id of ["studio", "studio-grey"] as const) {
    assert.equal(THEME_PRESETS[id].id, id);
    assert.ok(isStudioTheme(id));
    assert.equal(fontPairForTheme(id, "sentient-switzer"), "inter");
    const { settings } = parseStoredSettings(
      serializeSettings(load({ theme: { preset: id }, _studioDefaultV1: true })),
    );
    assert.equal(settings.theme.preset, id);
    assert.ok(bpStudioOn(settings.theme));
    assert.ok(bpThemeOptions(settings, (key) => key).some((option) => option.value === id));
  }
  assert.equal(isStudioTheme("cool-grey"), false);
});

test("a saved theme this version does not know shows Studio, never Harbor classic", () => {
  const { theme } = load({ theme: { preset: "studio-next", fontPair: "plex" } });
  assert.equal(theme.preset, "studio");
  assert.equal(theme.fontPair, "plex");
  assert.ok(bpStudioOn(theme));
  // A person's own theme is read from disk later, so it keeps its place.
  assert.equal(load({ theme: { preset: "user:mine" } }).theme.preset, "user:mine");
});

test("quiet text is readable on the page and on cards in both Studio colours", () => {
  for (const id of ["studio", "studio-grey"] as const) {
    const tokens = THEME_PRESETS[id].tokens;
    for (const back of ["--color-canvas", "--color-elevated"]) {
      const ratio = contrast(tokens["--color-ink-muted"], tokens[back]);
      assert.ok(ratio >= 4.5, `${id} ${back} ${ratio}`);
    }
  }
});

test("near black is the same list of colours as on the other apps", () => {
  assert.deepEqual(THEME_PRESETS.studio.tokens, {
    "--color-canvas": "#0c0d10",
    "--color-surface": "#14161a",
    "--color-elevated": "#1d1f25",
    "--color-raised": "#282b32",
    "--color-ink": "#f5f6f8",
    "--color-ink-muted": "#abafb9",
    "--color-ink-subtle": "#9094a0",
    "--color-edge": "rgba(255, 255, 255, 0.1)",
    "--color-edge-soft": "rgba(255, 255, 255, 0.06)",
    "--color-accent": "#ffffff",
    "--color-accent-soft": "rgba(255, 255, 255, 0.14)",
    "--color-danger": "#e5484d",
  });
});

test("every Studio rule is behind data-bp-studio", () => {
  assert.ok(BP_TOKENS.endsWith(BP_STUDIO_TOKENS));
  const css = BP_STUDIO_TOKENS.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /:has\(|backdrop-filter/);
  for (const [, list] of css.matchAll(/([^{}]+)\{/g)) {
    if (list.trim().startsWith("@")) continue;
    for (const selector of list.split(/,\n/)) {
      assert.match(selector.trim(), /^(html\S* )?\[data-bp-root\]\[data-bp-studio\]/);
    }
  }
});

test("a kids profile keeps the classic colours and font, whatever is saved", () => {
  const saved = parseStoredSettings(null).settings.theme;
  assert.equal(themeForLook(saved, true).preset, "cool-grey");
  assert.equal(themeForLook(saved, true).fontPair, "sentient-switzer");
  assert.equal(themeForLook(saved, false), saved);
  for (const preset of ["studio-grey", "user:gone"] as const)
    assert.equal(themeForLook({ ...saved, preset }, true).preset, "cool-grey");
  const nord = { ...saved, preset: "nord" as const };
  assert.equal(themeForLook(nord, true), nord);
});
