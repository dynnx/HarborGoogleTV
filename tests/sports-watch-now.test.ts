// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import type { IptvChannel } from "../src/lib/iptv/types.ts";
import type { SportsGame } from "../src/lib/sports/espn-types.ts";
import { buildSportsChannelIndex } from "../src/lib/sports/iptv-match.ts";
import { findWatchableGames, gamesToWatch } from "../src/lib/sports/watch-now.ts";

const channel = (name: string): IptvChannel => ({
  id: name,
  name,
  url: "https://example.com/live.m3u8",
  logo: null,
  group: "US",
  tvgId: null,
  attrs: {},
  catchupSource: null,
  durationSec: null,
});
const side = (name: string, abbr: string) => ({
  id: abbr,
  name,
  abbr,
  logo: "",
  score: "",
  winner: false,
});
const game = (broadcasts: string[]): SportsGame => ({
  id: "401",
  league: "NBA",
  state: "in",
  detail: "",
  startMs: Date.parse("2026-12-16T04:00:00Z"),
  home: side("Portland Trail Blazers", "POR"),
  away: side("Denver Nuggets", "DEN"),
  broadcasts,
});
const index = buildSportsChannelIndex(["ESPN HD", "NBC HD", "TNT HD", "CNN"].map(channel));
const offered = async (broadcasts: string[]) =>
  (await findWatchableGames([game(broadcasts)], index, {}, new AbortController().signal))[0]?.match
    .channel.name;

test("a game's listed channel is offered, not the league's usual network", async () => {
  assert.equal(await offered(["NBC"]), "NBC HD");
});

test("a game only on an app or a channel the viewer lacks offers nothing", async () => {
  assert.equal(await offered(["ESPN+", "Blues App"]), undefined);
  assert.equal(await offered(["BlazerVision"]), undefined);
});

test("only games on now or about to start are looked up", () => {
  const now = Date.parse("2026-12-16T03:00:00Z");
  const soon = { ...game([]), state: "pre" as const };
  assert.equal(gamesToWatch([soon], now).length, 0);
  assert.equal(gamesToWatch([soon], now + 45 * 60_000).length, 1);
  assert.equal(gamesToWatch([game([])], now).length, 1);
});
