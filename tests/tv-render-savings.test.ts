import assert from "node:assert/strict";
import test from "node:test";
import { keepTracks } from "../src/lib/player/html5/audio-tracks.ts";
import { sameBpRowProps } from "../src/views/big-picture/bp-row-same.ts";

const track = (id: string, selected = false) =>
  ({ id, label: id, lang: "en", selected }) as unknown as Parameters<typeof keepTracks>[0][number];

test("a track list read again unchanged is the same list", () => {
  const had = [track("a", true), track("b")];
  assert.equal(keepTracks(had, [track("a", true), track("b")]), had);
});

test("a new, missing or newly selected track gives the new list", () => {
  const had = [track("a", true), track("b")];
  for (const now of [[track("a", true)], [track("a"), track("b", true)], [...had, track("c")]]) {
    assert.equal(keepTracks(had, now), now);
  }
});

test("a row is redrawn only when something it shows changed", () => {
  type Props = Parameters<typeof sameBpRowProps>[0] & { items: number[]; active: boolean };
  const items = [1];
  const row = (over: object = {}) =>
    ({ items, active: false, lead: { title: "Films" }, ...over }) as unknown as Props;
  assert.equal(sameBpRowProps(row(), row()), true);
  assert.equal(sameBpRowProps(row(), row({ active: true })), false);
  assert.equal(sameBpRowProps(row(), row({ items: [1] })), false);
  assert.equal(sameBpRowProps(row(), row({ lead: { title: "Shows" } })), false);
  assert.equal(sameBpRowProps(row(), row({ lead: undefined })), false);
});
