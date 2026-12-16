import assert from "node:assert/strict";
import test from "node:test";
import "./_localstorage-stub";
import { holdSpeedRate } from "../src/lib/player/hold-speed";
import { compileMpvOptions } from "../src/lib/player/mpv-tuning";
import { autoPlaysEpisode, saveSeasonLock } from "../src/lib/season-lock";
import { DEFAULT } from "../src/lib/settings/defaults";
import { parseStoredSettings } from "../src/lib/settings/load";

test("holding goes to the chosen speed and never slows down", () => {
  assert.equal(holdSpeedRate(1), 2);
  assert.equal(holdSpeedRate(1, 1.5), 1.5);
  assert.equal(holdSpeedRate(3, 1.5), 3);
  assert.equal(holdSpeedRate(1, 40), 2, "a broken setting is not used");
});

test("only a new install starts with the newer choices", () => {
  const fresh = parseStoredSettings(null).settings;
  assert.equal(fresh.seasonSourceLock, true);
  assert.equal(fresh.autoNextStreamOnStall, true);
  assert.equal(fresh.autoNextStreamOnStallSec, 15);
  const older = parseStoredSettings('{"theme":"harbor"}').settings;
  assert.equal(older.seasonSourceLock, false);
  assert.equal(older.autoNextStreamOnStall, false);
  assert.equal(older.autoNextStreamOnStallSec, 10);
});

test("surround sound goes out untouched only when asked, and never with a stereo mix", () => {
  const lines = (change: object) => compileMpvOptions({ ...DEFAULT, ...change }).split("\n");
  assert.ok(!lines({}).some((line) => line.startsWith("audio-spdif")));
  assert.ok(lines({ audioPassthrough: true }).some((line) => line.startsWith("audio-spdif=ac3")));
  const both = lines({ audioPassthrough: true, mpvDownmixStereo: true });
  assert.ok(!both.some((line) => line.startsWith("audio-spdif")));
  assert.ok(lines({}).includes("deinterlace=auto"));
  assert.ok(!lines({ mpvDeinterlace: "off" }).some((line) => line.startsWith("deinterlace")));
});

test("with sources picked by hand, an episode starts by itself once its season has a pick", () => {
  const settings = { instantPlay: false, seasonSourceLock: true };
  const meta = { id: "tt1234567" };
  assert.equal(autoPlaysEpisode(settings, meta, 1), false);
  saveSeasonLock(meta.id, { title: "Show.S01.1080p" } as never, 1);
  assert.equal(autoPlaysEpisode(settings, meta, 1), true);
  assert.equal(autoPlaysEpisode(settings, meta, 2), false);
  assert.equal(autoPlaysEpisode({ ...settings, seasonSourceLock: false }, meta, 1), false);
  assert.equal(autoPlaysEpisode({ ...settings, instantPlay: true }, meta, 2), true);
});
