import assert from "node:assert/strict";
import test from "node:test";
import { esportsPickGames, esportsTeamChoices } from "../src/lib/sports/esports-team-picks.ts";
import type { EsportsMatch } from "../src/lib/sports/esports-feeds.ts";
import { withEsportsTeamToggled } from "../src/lib/sports/esports-followed-teams.ts";

test("picked games come first, and no esports means no esports teams are asked for", () => {
  assert.deepEqual(esportsPickGames(["NFL", "NBA"]), []);
  const games = esportsPickGames(["NFL", "RLCS"]);
  assert.equal(games[0], "rocketleague");
  assert.ok(games.includes("valorant"));
  assert.equal(new Set(games).size, games.length);
});

test("a game without a ranking or a schedule still offers teams", () => {
  for (const game of ["rocketleague", "r6", "overwatch", "cod"] as const)
    assert.ok(esportsTeamChoices(game, [], []).length > 9, game);
});

test("ranking, schedule and known names are one list without repeats or undecided teams", () => {
  const match = {
    id: "1",
    game: "rocketleague",
    startMs: 0,
    state: "upcoming",
    teams: [
      { id: "kc", name: "Karmine Corp", logo: "kc.png" },
      { id: "", name: "TBD" },
    ],
    event: { id: "e", name: "RLCS" },
    streams: [],
    sourceUrl: "",
  } as unknown as EsportsMatch;
  const teams = esportsTeamChoices("rocketleague", [{ id: "r", name: "KARMINE CORP", logo: "" }], [match]);
  const found = teams.filter((team) => /karmine/i.test(team.name));
  assert.deepEqual(found, [{ game: "rocketleague", id: "r", name: "KARMINE CORP", logo: "kc.png" }]);
  assert.ok(!teams.some((team) => team.name === "TBD"));
});

test("following by name and taking it off again", () => {
  const team = { game: "valorant", id: "", name: "Sentinels", logo: "" } as const;
  const on = withEsportsTeamToggled([], team);
  assert.equal(on.length, 1);
  assert.deepEqual(withEsportsTeamToggled(on, { ...team, id: "2", name: "SENTINELS" }), []);
});
