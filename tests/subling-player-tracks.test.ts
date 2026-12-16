import assert from "node:assert/strict";
import test from "node:test";
import type { TrackInfo } from "../src/lib/player/bridge";
import { SublingStorage } from "../src/lib/subling/storage";
import { pageOf } from "../src/lib/subling/pages";
import { pictureRect, tracksForSubling } from "../src/lib/subling/player-tracks";

const track = (id: string, lang: string, more: Partial<TrackInfo> = {}): TrackInfo => ({
  id,
  lang,
  label: id,
  selected: false,
  url: `https://subs.example/${id}.srt`,
  ...more,
});
const languages = { learning: "zh-CN", native: "en" };

test("Subling gets the chosen subtitle and one in each of its languages", () => {
  const list = [
    track("fr", "fre", { selected: true }),
    track("en1", "eng"),
    track("en2", "eng"),
    track("zh", "chi"),
  ];
  assert.deepEqual(
    tracksForSubling(list, languages).map((t) => t.id),
    ["fr", "zh", "en1"],
  );
});

test("Subtitles off in Harbor means none for Subling", () => {
  assert.deepEqual(tracksForSubling([track("en", "en")], languages), []);
});

test("A second subtitle that can only be read by playing it is left out", () => {
  const inside = track("zh", "zh", { url: undefined });
  const chosen = track("en", "en", { selected: true });
  assert.deepEqual(tracksForSubling([chosen, inside], languages), [chosen]);
});

test("The picture sits centred between the black bars", () => {
  assert.deepEqual(pictureRect({ width: 1440, height: 900 }, { width: 1280, height: 534 }), {
    x: 0,
    y: 150,
    w: 1440,
    h: 601,
  });
  assert.deepEqual(pictureRect({ width: 800, height: 600 }, { width: 0, height: 0 }), {
    x: 0,
    y: 0,
    w: 800,
    h: 600,
  });
});

test("An address under Subling's folder finds its tab", () => {
  assert.equal(pageOf("library/library.html#history/streams"), "history");
  assert.equal(pageOf("library/library.html"), "words");
  assert.equal(pageOf("cards/cards.html#study"), "cards");
  assert.equal(pageOf("elsewhere.html"), "home");
});

test("Subling's store tells what changed, saves it, and never saves over an unreadable file", async () => {
  const saved: string[] = [];
  const changes: unknown[] = [];
  const store = new SublingStorage((area, what) => changes.push([area, what]), {
    load: async () => '{"local":{"a":"1"},"sync":{}}',
    save: async (text) => void saved.push(text),
  });
  await store.ready();
  store.write("local", { a: "2" });
  store.write("local", { a: "2" });
  store.write("session", { s: "true" });
  await store.flush();
  assert.deepEqual(changes, [
    ["local", { a: { oldValue: 1, newValue: 2 } }],
    ["session", { s: { newValue: true } }],
  ]);
  assert.deepEqual(saved, ['{"local":{"a":"2"},"sync":{}}']);
  assert.equal(store.read("local", null), '{"a":2}');

  const broken = new SublingStorage(() => {}, {
    load: async () => "not json",
    save: async (text) => void saved.push(text),
  });
  await assert.rejects(broken.ready());
  broken.write("local", { b: "1" });
  await broken.flush();
  assert.equal(saved.length, 1);
});
