import "./_localstorage-stub.ts";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import {
  createPowerRankingClient,
  parseDotaRatings,
  parseRiotPowerRanking,
  parseValveStandings,
} from "../src/lib/sports/esports-power-rankings.ts";

// Trimmed from the publishers' own pages, read on 15 December 2026.
const gpr = (name: string, id: string, rank: number, before: number, score: number) =>
  JSON.stringify({
    __typename: "TeamGPR",
    currentTeamGPR: {
      __typename: "GPR",
      dateCalculated: "2026-11-09T05:00:00Z",
      gprScore: score,
      rank,
    },
    previousTeamGPR: { __typename: "GPR", rank: before },
    team: {
      __typename: "Team",
      homeLeague: { name: "LPL" },
      id,
      image: "http://static.lolesports.com/teams/a.png",
      name,
    },
    teamMatchRecord: { wins: 53, losses: 13 },
  });
const PAGE = `<script>x([${gpr("Gen.G Esports", "2", 2, 1, 1610)},${gpr('A "quoted" {team}', "1", 1, 2, 1611)},${gpr("Gen.G Esports", "2", 2, 1, 1610)}])</script>`;

test("Riot's page gives each team once, ordered by its published rank", () => {
  const { teams, updatedAt } = parseRiotPowerRanking(PAGE);
  assert.deepEqual(
    teams.map((team) => [team.rank, team.name, team.points, team.change, team.wins]),
    [
      [1, 'A "quoted" {team}', 1611, 1, 53],
      [2, "Gen.G Esports", 1610, -1, 53],
    ],
  );
  assert.equal(teams[0].logo, "https://static.lolesports.com/teams/a.png");
  assert.equal(new Date(updatedAt).toISOString().slice(0, 10), "2026-11-09");
  assert.throws(() => parseRiotPowerRanking("<html></html>"));
});

const VALVE = `### Standings
| Standing | Points | Team Name | Roster | Detail |
| :- | -: | :- | :- | :- |
| 1 | 1959 | MOUZ | PR, Spinx, torzsi, xelex, xertioN | [details](a.md) |
| 2 | 1938 | FURIA | FalleN, KSCERATO | [details](b.md) |
| 9 | 1500 | FURIA | another, lineup | [details](c.md) |`;

test("Valve's table keeps a team's best roster and measures movement from the older file", () => {
  const before = "| 1 | 1900 | FURIA Esports | a | [d](x) |\n| 2 | 1890 | Vitality | a | [d](x) |";
  assert.deepEqual(
    parseValveStandings(VALVE, before).map((team) => [
      team.rank,
      team.name,
      team.change,
      team.roster.length,
    ]),
    [
      [1, "MOUZ", undefined, 5],
      [2, "FURIA", -1, 2],
    ],
  );
});

test("Dota's rating leaves out idle teams and teams with few games", () => {
  const now = Date.UTC(2026, 11, 15);
  const team = (team_id: number, name: string, rating: number, days: number, wins = 50) => ({
    team_id,
    name,
    rating,
    wins,
    losses: 5,
    last_match_time: (now - days * 86_400_000) / 1000,
  });
  const rows = parseDotaRatings(
    [
      team(1, "Team Liquid", 1557.4, 3),
      team(2, "Old Champions", 1900, 90),
      team(3, "New Stack", 1700, 1, 4),
      team(4, "Team Yandex", 1605.2, 2),
    ],
    now,
  );
  assert.deepEqual(
    rows.map((row) => [row.rank, row.id, row.points]),
    [
      [1, "4", 1605],
      [2, "1", 1557],
    ],
  );
});

test("a ranking is kept for twelve hours, and an old copy survives an outage", async () => {
  localStorage.clear();
  let calls = 0;
  let fail = false;
  const load = createPowerRankingClient(async (url) => {
    calls += 1;
    if (fail) throw new Error("offline");
    assert.ok(url.startsWith("https://valorantesports.com/en-US/gpr"));
    return PAGE;
  });
  assert.equal((await load("valorant")).teams.length, 2);
  await load("valorant");
  assert.equal(calls, 1);
  const key = "harbor.sports.power-rankings.v1.valorant";
  const saved = JSON.parse(localStorage.getItem(key)!);
  localStorage.setItem(key, JSON.stringify({ ...saved, fetchedAt: Date.now() - 13 * 3_600_000 }));
  fail = true;
  assert.equal((await load("valorant")).teams.length, 2);
  assert.ok(calls > 1);
  await assert.rejects(load("lol"));
});
