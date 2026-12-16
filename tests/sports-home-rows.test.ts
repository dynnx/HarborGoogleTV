import "./_localstorage-stub.ts";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import { clipLength, clipsFromScoreboard, orderClips, parseClip } from "../src/lib/sports/clips.ts";
import { involvesTeam, type FavouriteTeam } from "../src/lib/sports/favourites.ts";
import { hubLeague } from "../src/lib/sports/hub-data.ts";
import { gamesOfTeams, showsHomeRow, showsOnlyMyTeams } from "../src/lib/sports/home-rows.ts";
import { gamesToWatch } from "../src/lib/sports/watch-now.ts";
import type { SportsGame } from "../src/lib/sports/espn-types.ts";

const celtics: FavouriteTeam = {
  id: "2",
  leagueKey: "NBA",
  group: "basketball",
  name: "Boston Celtics",
  abbr: "BOS",
  logo: "",
};
const side = (name: string, abbr: string) => ({
  id: abbr,
  name,
  abbr,
  logo: "",
  score: "",
  winner: false,
});
const game = (league: string, home: [string, string], extra: Partial<SportsGame> = {}) =>
  ({
    id: `${league}-${home[1]}`,
    league,
    state: "pre",
    detail: "",
    startMs: 0,
    home: side(...home),
    away: side("Visitors", "VIS"),
    ...extra,
  }) as SportsGame;

test("a followed team never claims another sport's team with the same abbreviation", () => {
  assert.equal(involvesTeam(game("NBA", ["Boston Celtics", "BOS"]), celtics), true);
  assert.equal(involvesTeam(game("NHL", ["Boston Bruins", "BOS"]), celtics), false);
  const arsenal = { ...celtics, leagueKey: "EPL", name: "Arsenal", abbr: "ARS", group: "soccer" };
  assert.equal(involvesTeam(game("UCL", ["Arsenal", "ARS"]), arsenal), true);
  assert.equal(involvesTeam(game("UCL", ["Arsenal Sarandi", "ARS"]), arsenal), false);
});

test("only my teams waits for a followed team, and hidden rows stay hidden", () => {
  assert.equal(showsOnlyMyTeams(true, []), false);
  assert.equal(showsOnlyMyTeams(true, [celtics]), true);
  assert.equal(showsHomeRow(["fights"], "fights"), false);
  assert.equal(showsHomeRow(["fights"], "coming"), true);
  const games = [game("NBA", ["Boston Celtics", "BOS"]), game("NHL", ["Boston Bruins", "BOS"])];
  assert.deepEqual(gamesOfTeams(games, [celtics]), [games[0]]);
});

test("watch now offers live games and those starting within half an hour", () => {
  const now = 1_800_000_000_000;
  const games = [
    game("NBA", ["Live", "L"], { state: "in", startMs: now - 3_600_000 }),
    game("NBA", ["Soon", "S"], { startMs: now + 20 * 60_000 }),
    game("NBA", ["Later", "T"], { startMs: now + 3 * 3_600_000 }),
    game("NBA", ["Saved", "V"], { state: "in", startMs: now, savedAt: now }),
    game("NBA", ["Day", "D"], { startMs: now, dateOnly: "2027-01-15" }),
  ];
  assert.deepEqual(
    gamesToWatch(games, now).map((item) => item.home.name),
    ["Live", "Soon"],
  );
});

// Trimmed from ESPN's scoreboard answer for 13 December 2026.
const clip = {
  id: 50774022,
  headline: "Boston Celtics vs. Brooklyn Nets: Game Highlights",
  thumbnail: "https://espnmedia-cdn.akamaized.net/a.jpg",
  duration: 71,
  deviceRestrictions: { devices: ["handset", "desktop"], type: "whitelist" },
  geoRestrictions: { countries: ["US", "GB"], type: "whitelist" },
  links: {
    source: {
      href: "https://espnmedia-cdn.akamaized.net/a.mp4",
      HLS: { href: "https://cmp-espn.media.dssott.com/a.m3u8" },
    },
  },
};

test("a clip plays only where, when and on what ESPN cleared it for", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  const us = { now, region: "US" };
  assert.equal(parseClip(clip, "NBA", us)?.url, "https://espnmedia-cdn.akamaized.net/a.mp4");
  assert.equal(parseClip(clip, "NBA", { now, region: "DE" }), null);
  assert.equal(parseClip({ ...clip, premium: true }, "NBA", us), null);
  const until = (key: string, date: string) => ({ ...clip, timeRestrictions: { [key]: date } });
  assert.equal(parseClip(until("embargoDate", "2026-12-16T00:00:00Z"), "NBA", us), null);
  assert.equal(parseClip(until("expirationDate", "2026-12-14T00:00:00Z"), "NBA", us), null);
  const phones = { ...clip, deviceRestrictions: { devices: ["desktop"], type: "blacklist" } };
  assert.equal(parseClip(phones, "NBA", us), null);
  assert.equal(parseClip({ ...clip, links: { source: { href: "http://a" } } }, "NBA", us), null);
});

test("followed teams' clips lead, leagues take turns, and talk comes last", () => {
  const scoreboard = {
    events: [
      {
        id: "401910098",
        date: "2026-12-13T20:00Z",
        status: { type: { state: "post" } },
        competitions: [
          {
            competitors: [
              { homeAway: "home", team: { displayName: "Brooklyn Nets", abbreviation: "BKN" } },
              { homeAway: "away", team: { displayName: "Boston Celtics", abbreviation: "BOS" } },
            ],
            highlights: [clip],
            headlines: [{ video: [clip] }],
          },
        ],
      },
    ],
  };
  const now = Date.parse("2026-12-15T12:00:00Z");
  const found = clipsFromScoreboard(scoreboard, hubLeague("NBA")!, [celtics], { now });
  assert.ok(found.length && found.every((item) => item.mine));
  const other = (id: string, league: string, headline = `Play ${id}`) => ({
    ...found[0],
    id,
    league,
    headline,
    mine: false,
  });
  const clips = [
    other("a", "NHL", "Iraola: Difficult to accept"),
    other("b", "NHL"),
    other("c", "NHL"),
    other("d", "NFL"),
    ...found,
  ];
  assert.deepEqual(
    orderClips(clips, false).map((item) => item.id),
    ["50774022", "d", "b", "c", "a"],
  );
  assert.deepEqual(
    orderClips(clips, true).map((item) => item.id),
    ["50774022"],
  );
  assert.equal(clipLength(71), "1:11");
});
