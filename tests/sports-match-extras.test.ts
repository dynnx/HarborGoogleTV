// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import { parseMatchExtras, winSwings } from "../src/lib/sports/match-extras.ts";

// Rows are trimmed from ESPN's summary answers for games played on 1 October and 13 December 2026.
const teams = {
  homeId: "1",
  awayId: "2",
  homeName: "Arsenal",
  awayName: "AFC Bournemouth",
};
const parse = (data: object, group: string) => parseMatchExtras(data, group, teams);
const round = (value: number) => Math.round(value * 1000) / 1000;

const commentary = (id: string, type: string, team: string, at: string, x: number, y: number) => ({
  play: {
    id,
    type: { text: type },
    text: `${type} by ${team}`,
    team: { displayName: team },
    clock: { displayValue: at },
    fieldPositionX: x,
    fieldPositionY: y,
  },
});

test("soccer shots face the goal each team attacks and feed the pressure bars", () => {
  const extras = parse(
    {
      commentary: [
        commentary("1", "Shot Blocked", "AFC Bournemouth", "3'", 88.8, 43.7),
        commentary("2", "Goal - Header", "Arsenal", "12'", 90, 50),
        commentary("3", "Goal Kick", "Arsenal", "13'", 5, 50),
        commentary("4", "Corner Awarded", "Arsenal", "45'+2'", 99, 1),
        commentary("2", "Goal - Header", "Arsenal", "12'", 90, 50),
      ],
      boxscore: {
        teams: [
          { team: { id: "1" }, statistics: [{ name: "possessionPct", displayValue: "53.9" }] },
          { team: { id: "2" }, statistics: [{ name: "possessionPct", displayValue: "46.1" }] },
        ],
      },
    },
    "soccer",
  );
  assert.equal(extras.field, "pitch");
  assert.deepEqual(
    extras.shots.map((shot) => [shot.side, round(shot.x), round(shot.y), shot.result]),
    [
      ["away", 0.112, 0.437, "missed"],
      ["home", 0.9, 0.5, "scored"],
    ],
  );
  assert.deepEqual(extras.pressure[0], { minute: 0, home: 0, away: 2 });
  assert.deepEqual(extras.pressure[2], { minute: 10, home: 4, away: 0 });
  assert.deepEqual(extras.pressure[9], { minute: 45, home: 1, away: 0 });
  assert.equal(extras.possession?.home, "53.9%");
  assert.equal(round(extras.possession!.homeShare), 0.539);
});

test("basketball keeps placed field goals and drops free throws", () => {
  const shot = (id: string, team: string, x: number, y: number, extra: object = {}) => ({
    id,
    team: { id: team },
    shootingPlay: true,
    scoringPlay: false,
    coordinate: { x, y },
    period: { number: 5 },
    clock: { displayValue: "1:02" },
    type: { text: "Jump Shot" },
    text: "misses",
    ...extra,
  });
  const { shots } = parse(
    {
      plays: [
        shot("1", "1", 25, 0, { scoringPlay: true }),
        shot("2", "2", 25, 0),
        shot("3", "1", 25, 14, { type: { text: "Free Throw - 1 of 2" } }),
        shot("4", "1", -214748340, -214748365),
      ],
    },
    "basketball",
  );
  assert.deepEqual(
    shots.map((item) => [item.id, round(item.x), item.y, item.result, item.time]),
    [
      ["1", 0.944, 0.5, "scored", "OT 1:02"],
      ["2", 0.056, 0.5, "missed", "OT 1:02"],
    ],
  );
});

test("hockey turns each period to face one way and gives a blocked try to the shooter", () => {
  const play = (id: string, type: string, team: string, period: number, x: number, y: number) => ({
    id,
    type: { text: type },
    team: { id: team },
    period: { number: period },
    coordinate: { x, y },
    text: type,
  });
  const { shots } = parse(
    {
      plays: [
        play("1", "Shot", "1", 1, 80, 10),
        play("2", "Goal", "1", 2, -80, -10),
        play("3", "Shot", "2", 1, -70, 0),
        play("4", "Blocked", "1", 1, -60, 0),
        play("5", "Hit", "1", 1, 10, 0),
      ],
    },
    "hockey",
  );
  const [first, second, , blocked] = shots;
  assert.equal(shots.length, 4);
  assert.deepEqual([first.x, round(first.y)], [second.x, round(second.y)]);
  assert.equal(second.result, "scored");
  assert.equal(blocked.side, "away");
  assert.ok(blocked.x < 0.5);
});

test("a ball in play takes its place from the pitch and its words from the result", () => {
  const { shots } = parse(
    {
      plays: [
        { id: "1", type: { text: "Foul Ball" }, atBatId: "a", hitCoordinate: { x: 169, y: 131 } },
        { id: "2", type: { text: "Ball In Play" }, atBatId: "a", hitCoordinate: { x: 200, y: 50 } },
        {
          id: "3",
          type: { text: "Play Result" },
          atBatId: "a",
          alternativeType: { text: "Home Run", type: "home-run" },
          period: { type: "Bottom", number: 3 },
          text: "Albies homered to right center (419 feet), Riley scored.",
        },
        {
          id: "4",
          type: { text: "Play Result" },
          atBatId: "b",
          alternativeType: { text: "Strikeout" },
          period: { type: "Top", number: 4 },
          text: "Harper struck out swinging.",
        },
      ],
    },
    "baseball",
  );
  assert.deepEqual(
    shots.map((shot) => [shot.side, shot.x, shot.y, shot.result, shot.time]),
    [["home", 0.8, 0.2, "scored", "Bottom 3"]],
  );
});

test("drives keep the current one once, and a fumble touchdown goes the other way", () => {
  const drive = (id: string, team: string, result: string, extra: object = {}) => ({
    id,
    team: { id: team },
    displayResult: result,
    isScore: /Touchdown|Goal/.test(result),
    description: "7 plays, 27 yards, 4:39",
    start: { yardLine: 35, period: { number: 1 }, clock: { displayValue: "15:00" } },
    end: { yardLine: 62 },
    plays: [{ id: `${id}1`, text: "Kickoff", period: { number: 1 } }],
    ...extra,
  });
  const { drives } = parse(
    {
      drives: {
        previous: [
          drive("10", "1", "Field Goal"),
          drive("11", "2", "Touchdown"),
          drive("12", "2", "Fumble Touchdown"),
          drive("13", "1", ""),
        ],
        current: drive("13", "1", ""),
      },
    },
    "football",
  );
  assert.deepEqual(
    drives.map((item) => [item.id, item.side, item.touchdown, item.time]),
    [
      ["10", "home", null, "Q1 15:00"],
      ["11", "away", "away", "Q1 15:00"],
      ["12", "away", "home", "Q1 15:00"],
      ["13", "home", null, "Q1 15:00"],
    ],
  );
  assert.deepEqual([drives[0].start, drives[0].end], [35, 62]);
});

test("win chance carries the words of each play and finds the biggest swings", () => {
  const extras = parse(
    {
      plays: [
        { id: "a", text: "Tip-off" },
        { id: "b", text: "Three pointer" },
      ],
      winprobability: [
        { homeWinPercentage: 0.5, playId: "a" },
        { homeWinPercentage: 0.62, playId: "b" },
        { homeWinPercentage: 1.4, playId: "b" },
      ],
    },
    "basketball",
  );
  assert.deepEqual(extras.winChance, [
    { home: 0.5, text: "Tip-off" },
    { home: 0.62, text: "Three pointer" },
  ]);
  assert.equal(extras.swings[0].text, "Three pointer");
  assert.deepEqual(winSwings([{ home: 0.5, text: "x" }]), []);
});

test("form reads oldest first from the team's side, and injuries skip unnamed parts", () => {
  const extras = parse(
    {
      lastFiveGames: [
        {
          team: { id: "1" },
          events: [
            {
              id: "9",
              gameResult: "L",
              homeTeamId: "3",
              homeTeamScore: "4",
              awayTeamScore: "2",
              gameDate: "2026-12-09T20:00Z",
              opponent: { displayName: "Real Madrid" },
            },
            {
              id: "8",
              gameResult: "D",
              homeTeamId: "1",
              homeTeamScore: "1",
              awayTeamScore: "1",
              gameDate: "2026-11-24T20:00Z",
              opponent: { displayName: "Borussia Dortmund" },
            },
          ],
        },
      ],
      injuries: [
        {
          team: { id: "2" },
          injuries: [
            {
              status: "Out",
              athlete: { id: "5", displayName: "Moritz Wagner", position: { abbreviation: "C" } },
              details: { side: "Left", type: "Knee", detail: "Not Specified" },
            },
            { status: "Out", athlete: {} },
          ],
        },
      ],
    },
    "soccer",
  );
  assert.deepEqual(
    extras.form.home.map((game) => [game.outcome, game.score, game.atHome]),
    [
      ["draw", "1–1", true],
      ["loss", "2–4", false],
    ],
  );
  assert.deepEqual(
    extras.injuries.away.map((injury) => [injury.name, injury.detail, injury.status]),
    [["Moritz Wagner", "Left Knee", "Out"]],
  );
});
