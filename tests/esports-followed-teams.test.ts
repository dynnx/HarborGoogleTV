import "./_localstorage-stub.ts";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import {
  esportsTeamKey,
  followsEsportsMatch,
  parseFollowedTeams,
  readFollowedEsportsTeams,
  toggleFollowedEsportsTeam,
} from "../src/lib/sports/esports-followed-teams.ts";
import { esportsRailMatches, selectedEsportsFeeds } from "../src/lib/sports/esports-match-rail.ts";
import type { EsportsFeed, EsportsMatch } from "../src/lib/sports/esports-feeds.ts";

const now = Date.UTC(2026, 11, 15, 12);
const match = (id: string, names: [string, string], hours: number, league = "LCK") =>
  ({
    id,
    game: "lol",
    state: "upcoming",
    startMs: now + hours * 3_600_000,
    event: { id: league, name: league },
    teams: names.map((name) => ({ id: name, name })),
    streams: [],
    sourceUrl: "https://lolesports.com",
  }) as unknown as EsportsMatch;

test("one team keeps one key whatever a feed adds to its name", () => {
  assert.equal(esportsTeamKey("Team Liquid"), esportsTeamKey("LIQUID"));
  assert.equal(esportsTeamKey("Leviatán Esports"), esportsTeamKey("Leviatan"));
  assert.notEqual(esportsTeamKey("G2 Esports"), esportsTeamKey("T1"));
  assert.notEqual(esportsTeamKey("∞"), "");
});

test("following is per game, toggles, and survives a damaged store", () => {
  localStorage.clear();
  const team = { game: "lol" as const, id: "1", name: "Gen.G Esports", logo: "" };
  toggleFollowedEsportsTeam(team);
  assert.equal(readFollowedEsportsTeams().length, 1);
  const followed = readFollowedEsportsTeams();
  assert.ok(followsEsportsMatch(followed, match("1", ["GEN.G", "T1"], 1)));
  const other = { ...match("1", ["GEN.G", "T1"], 1), game: "valorant" as const };
  assert.ok(!followsEsportsMatch(followed, other));
  toggleFollowedEsportsTeam({ ...team, id: "another id", name: "Gen.G" });
  assert.equal(readFollowedEsportsTeams().length, 0);
  assert.deepEqual(parseFollowedTeams("{broken"), []);
  assert.deepEqual(parseFollowedTeams('[{"game":"chess","name":"x"},null]'), []);
});

test("followed teams lead the row, even from a split that was not chosen", () => {
  const feed = {
    game: "lol",
    status: "ready",
    fetchedAt: now,
    source: { name: "Riot", url: "" },
    matches: [
      match("1", ["T1", "KT Rolster"], 1),
      match("2", ["G2 Esports", "Fnatic"], 5, "LEC"),
      match("3", ["Karmine Corp", "Vitality"], 2, "LEC"),
    ],
  } as EsportsFeed;
  const followed = (item: EsportsMatch) => item.teams.some((team) => team.name === "Fnatic");
  const rail = esportsRailMatches(selectedEsportsFeeds([feed], ["LCK"], followed), now, followed);
  assert.deepEqual(
    rail.map((item) => item.id),
    ["2", "1"],
  );
});
