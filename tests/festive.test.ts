import assert from "node:assert/strict";
import test from "node:test";
import { FESTIVE_COLORS, festiveMoment, isFestiveSeason } from "../src/lib/festive.ts";
import { parseStoredSettings } from "../src/lib/settings/load.ts";
import { resolveTokens, THEME_PRESETS } from "../src/lib/theme.ts";

test("the season runs from 1 December to 6 January", () => {
  for (const [day, on] of [
    [new Date(2026, 10, 30, 23, 59), false],
    [new Date(2026, 11, 1), true],
    [new Date(2027, 0, 1), true],
    [new Date(2027, 0, 6, 23, 59), true],
    [new Date(2027, 0, 7), false],
    [new Date(2027, 6, 1), false],
  ] as const) {
    assert.equal(isFestiveSeason(day), on, day.toString());
    assert.equal(festiveMoment(day) !== null, on, day.toString());
  }
});

test("the countdown reaches Christmas and then changes its tune", () => {
  assert.deepEqual(festiveMoment(new Date(2026, 11, 1, 23)), { kind: "countdown", days: 24 });
  assert.deepEqual(festiveMoment(new Date(2026, 11, 23)), { kind: "countdown", days: 2 });
  assert.equal(festiveMoment(new Date(2026, 11, 24))?.kind, "eve");
  assert.equal(festiveMoment(new Date(2026, 11, 25))?.kind, "christmas");
  assert.equal(festiveMoment(new Date(2026, 11, 31))?.kind, "holidays");
  assert.equal(festiveMoment(new Date(2027, 0, 3))?.kind, "new-year");
});

test("the palette is off until it is switched on, and gives every color back", () => {
  assert.equal(parseStoredSettings("{}").settings.festivePalette, false);
  assert.equal(parseStoredSettings("{}").settings.festiveSnow, true);
  // A color only the palette sets would stay behind after the season.
  for (const id of Object.keys(THEME_PRESETS)) {
    const tokens = resolveTokens({ preset: id } as never);
    for (const name of Object.keys(FESTIVE_COLORS)) assert.ok(name in tokens, `${id} ${name}`);
  }
});
