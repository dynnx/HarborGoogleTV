import assert from "node:assert/strict";
import test from "node:test";
import { findMlbGamePk, findNhlGameId, parseMlbFeed, parseNhlPlays } from "../src/lib/sports/league-feeds.ts";
import { normaliseSegments, skipTarget } from "../src/lib/sponsorblock.ts";

const game = (home: string, homeAbbr: string, away: string, awayAbbr: string) => ({
  league: "NHL",
  startMs: Date.parse("2026-12-16T00:00:00Z"),
  state: "post" as const,
  home: { name: home, abbr: homeAbbr },
  away: { name: away, abbr: awayAbbr },
});

test("NHL schedule match by common name or abbreviation", () => {
  const schedule = {
    gameWeek: [
      {
        games: [
          {
            id: 7,
            homeTeam: { abbrev: "TBL", commonName: { default: "Lightning" } },
            awayTeam: { abbrev: "BOS", commonName: { default: "Bruins" } },
          },
        ],
      },
    ],
  };
  assert.equal(findNhlGameId(schedule, game("Tampa Bay Lightning", "TB", "Boston Bruins", "BOS")), 7);
  assert.equal(findNhlGameId(schedule, game("Dallas Stars", "DAL", "Boston Bruins", "BOS")), null);
});

test("NHL plays read names and sort newest first", () => {
  const plays = parseNhlPlays({
    homeTeam: { id: 6 },
    awayTeam: { id: 13 },
    rosterSpots: [
      { playerId: 1, lastName: { default: "Reinhart" } },
      { playerId: 2, lastName: { default: "Barkov" } },
    ],
    plays: [
      { eventId: 1, typeDescKey: "faceoff", details: {} },
      {
        eventId: 2,
        typeDescKey: "goal",
        timeInPeriod: "02:02",
        periodDescriptor: { number: 1, periodType: "REG" },
        details: { eventOwnerTeamId: 13, scoringPlayerId: 1, assist1PlayerId: 2, shotType: "tip-in", awayScore: 1, homeScore: 0 },
      },
      { eventId: 3, typeDescKey: "hit", timeInPeriod: "03:00", periodDescriptor: { number: 1 }, details: { eventOwnerTeamId: 6, hittingPlayerId: 2, hitteePlayerId: 1 } },
    ],
  });
  assert.equal(plays.length, 2);
  assert.equal(plays[0].text, "Hit: Barkov on Reinhart");
  assert.equal(plays[1].key, true);
  assert.equal(plays[1].side, "away");
  assert.match(plays[1].text, /Reinhart \(tip-in\), assists Barkov \(1-0\)/);
  assert.deepEqual(parseNhlPlays(null), []);
});

test("MLB schedule picks the closest of a doubleheader", () => {
  const entry = (pk: number, at: string) => ({
    gamePk: pk,
    gameDate: at,
    teams: { home: { team: { name: "New York Mets" } }, away: { team: { name: "Philadelphia Phillies" } } },
  });
  const schedule = { dates: [{ games: [entry(1, "2026-09-20T17:10:00Z"), entry(2, "2026-09-20T23:10:00Z")] }] };
  const ref = {
    league: "MLB",
    startMs: Date.parse("2026-09-20T23:05:00Z"),
    state: "post" as const,
    home: { name: "New York Mets", abbr: "NYM" },
    away: { name: "Philadelphia Phillies", abbr: "PHI" },
  };
  assert.equal(findMlbGamePk(schedule, ref), 2);
});

test("MLB feed gives pitches, mix and results", () => {
  const parsed = parseMlbFeed({
    liveData: {
      plays: {
        allPlays: [
          {
            result: { description: "Arraez flies out.", event: "Sac Fly" },
            about: { atBatIndex: 3, isTopInning: true, inning: 1, isScoringPlay: true },
            matchup: { batter: { fullName: "Luis Arraez" }, pitcher: { fullName: "Jonah Tong", id: 9 } },
            playEvents: [
              {
                isPitch: true,
                playId: "a",
                pitchNumber: 1,
                details: { call: { description: "Called Strike" }, isStrike: true, type: { description: "Four-Seam Fastball" } },
                pitchData: { startSpeed: 94, strikeZoneTop: 3.1, strikeZoneBottom: 1.5, coordinates: { pX: 0.4, pZ: 2.2 } },
                count: { balls: 0, strikes: 1 },
              },
              { isPitch: false, details: {} },
            ],
          },
        ],
      },
    },
  });
  assert.equal(parsed.atBats[0].pitches.length, 1);
  assert.equal(parsed.atBats[0].pitches[0].kind, "strike");
  assert.equal(parsed.mix[0].max, 94);
  assert.equal(parsed.plays[0].key, true);
  assert.deepEqual(parseMlbFeed({}), { plays: [], atBats: [], mix: [] });
});

test("SponsorBlock segments are cleaned, joined and skipped once", () => {
  const segments = normaliseSegments([
    { segment: [30, 40], actionType: "skip" },
    { segment: [10, 20], actionType: "skip" },
    { segment: [19.9, 25], actionType: "skip" },
    { segment: [50, 60], actionType: "mute" },
    { segment: [70, 70.1], actionType: "skip" },
    { segment: "bad" },
  ]);
  assert.deepEqual(segments, [{ start: 10, end: 25 }, { start: 30, end: 40 }]);
  assert.equal(skipTarget(segments, 12), 25);
  assert.equal(skipTarget(segments, 25), null);
  assert.equal(skipTarget(segments, 39.9), null);
  assert.equal(skipTarget(segments, 5), null);
});
