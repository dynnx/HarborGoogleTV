import assert from "node:assert/strict";
import { test } from "node:test";
import type { TrackInfo } from "../src/lib/player/bridge";
import {
  SUBLING_TV_DEFAULTS,
  sameSublingLanguage,
  sublingCode,
  sublingState,
  sublingTrack,
  sublingTvPatch,
} from "../src/lib/subling/tv/config";
import {
  SeenLines,
  firstWord,
  neighbourLine,
  nextWord,
  plainLine,
  wordsOfLine,
  type SublingToken,
} from "../src/lib/subling/tv/line";

const w = (t: string, s = 2): SublingToken => ({ t, w: true, k: t.toLowerCase(), s });
const x = (t: string): SublingToken => ({ t, w: false, k: "", s: 0 });
const track = (id: string, lang: string, more: Partial<TrackInfo> = {}) =>
  ({ id, lang, title: "", selected: false, ...more }) as TrackInfo;

test("signs stay with the word they belong to", () => {
  const words = wordsOfLine([
    x("- ¿"),
    w("Qué"),
    x(" "),
    w("pasa", 0),
    x("?\n"),
    w("Nada"),
    x(", "),
    w("tío"),
    x("… ♪"),
  ]);
  assert.deepEqual(
    words.map((v) => [v.before + v.text + v.after, v.spaced, v.startsLine, v.key !== ""]),
    [
      ["- ¿Qué", true, false, true],
      ["pasa?", false, false, true],
      ["Nada,", true, true, true],
      ["tío…", true, false, true],
      ["♪", false, false, false],
    ],
  );
  assert.equal(firstWord(words), 1);
  assert.equal(nextWord(words, 3, 1), null);
  assert.equal(nextWord(words, -1, -1), 3);
  assert.equal(nextWord(words, 1, -1), 0);
});

test("languages without spaces keep their quotes", () => {
  const words = wordsOfLine([w("私"), w("は"), x("「"), w("猫"), x("」"), w("だ"), x("。")]);
  assert.deepEqual(
    words.map((v) => v.before + v.text + v.after),
    ["私", "は", "「猫」", "だ。"],
  );
});

test("track tags become Subling's codes", () => {
  const pairs = {
    spa: "es",
    "es-419": "es",
    jpn: "ja",
    "zh-Hant": "zh-TW",
    chi: "zh-CN",
    "pt-br": "pt",
    nob: "no",
    iw: "he",
    und: "",
    "zh-HK": "yue",
  };
  for (const [tag, code] of Object.entries(pairs)) assert.equal(sublingCode(tag), code, tag);
  assert.ok(sameSublingLanguage("zh-CN", "zh-TW"));
  assert.ok(!sameSublingLanguage("", ""));
});

test("picks readable subtitles in the language being learned", () => {
  const tracks = [
    track("a", "spa", { forced: true }),
    track("b", "spa", { codec: "application/pgs" }),
    track("c", "spa", { hearingImpaired: true }),
    track("d", "spa"),
    track("e", "eng", { selected: true }),
  ];
  assert.equal(sublingTrack(tracks, "es")?.id, "d");
  assert.equal(sublingTrack(tracks, "fr"), null);
  assert.deepEqual(sublingState(tracks[4], "es", "en"), { kind: "own" });
  assert.deepEqual(sublingState(tracks[1], "es", "en"), { kind: "pictures" });
  assert.deepEqual(sublingState(track("f", ""), "es", "en"), { kind: "ready", language: "es" });
  assert.deepEqual(sublingState(null, "es", "en"), { kind: "missing" });
});

test("a choice never leaves both languages the same", () => {
  const settings = { sublingTv: { ...SUBLING_TV_DEFAULTS, learning: "es", native: "fr" } };
  const next = sublingTvPatch(settings, "learning", "fr");
  assert.deepEqual([next.learning, next.native, next.changed], ["fr", "", true]);
  assert.equal(sublingTvPatch(settings, "native", "es").native, "fr");
  assert.equal(sublingTvPatch(settings, "on", "on").on, true);
  assert.equal(sublingTvPatch({}, "size", "huge").size, "huge");
});

test("lines before and after", () => {
  const seen = new SeenLines();
  for (const start of [5, 1, 3]) seen.add({ text: `n${start}`, start });
  seen.add({ text: "again", start: 3.01 });
  assert.equal(neighbourLine(seen.all(), 3, 1)?.text, "n5");
  assert.equal(neighbourLine(seen.all(), 3, -1)?.text, "n1");
  assert.equal(neighbourLine(seen.all(), 5, 1), null);
  assert.equal(plainLine("{\\an8}<i>Hola</i>\\Nya \n\n"), "Hola\nya");
});
