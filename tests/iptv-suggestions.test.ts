import assert from "node:assert/strict";
import test from "node:test";
import {
  liveSuggestions,
  offeredSuggestions,
  suggestionPlaylist,
} from "../src/lib/iptv/suggestions.ts";
import { parseM3u } from "../src/lib/iptv/m3u.ts";

test("a suggestion already added, and every suggestion for a kid, is not offered", () => {
  const all = liveSuggestions("US");
  const held = [suggestionPlaylist(all[0], all[0].name)];
  assert.equal(held[0].kind, "m3u");
  assert.deepEqual(
    offeredSuggestions("US", held, false).map((s) => s.id),
    all.slice(1).map((s) => s.id),
  );
  assert.deepEqual(offeredSuggestions("US", [], true), []);
});

test("the viewer's own country is offered, under the directory's own code", () => {
  const url = (region: string) =>
    liveSuggestions(region).find((s) => s.id === "iptv-org-country")?.url;
  assert.match(url("GB") ?? "", /countries\/uk\.m3u$/);
  assert.match(url("FR") ?? "", /countries\/fr\.m3u$/);
  assert.equal(url(""), undefined);
});

test("every list is fetched over https", () => {
  for (const s of liveSuggestions("US")) assert.match(s.url, /^https:\/\//);
});

test("a channel in several groups is filed under the first", () => {
  const parsed = parseM3u(
    '#EXTM3U\n#EXTINF:-1 group-title="Auto;Outdoor;Sports",One\nhttps://cdn.example.com/one.ts',
  );
  const channels = Array.isArray(parsed) ? parsed : parsed.channels;
  assert.equal(channels[0].group, "Auto");
});
