import "./_localstorage-stub.ts";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import {
  parseCollegePlayoff,
  parseNflRace,
  showsChristmasGames,
  showsPlayoffs,
} from "../src/lib/sports/specials.ts";

test("the seasonal rows keep to their dates", () => {
  assert.equal(showsChristmasGames(new Date(2026, 10, 30)), false);
  assert.equal(showsChristmasGames(new Date(2026, 11, 15)), true);
  assert.equal(showsChristmasGames(new Date(2026, 11, 26)), false);
  assert.equal(showsPlayoffs(new Date(2026, 11, 15)), true);
  assert.equal(showsPlayoffs(new Date(2027, 1, 15)), true);
  assert.equal(showsPlayoffs(new Date(2027, 1, 16)), false);
});

// Real entries from the NFL standings of 15 December 2026, trimmed.
const entry = (id: string, abbr: string, seed: number, overall: string, clinch?: string[]) => ({
  team: { id, displayName: abbr, abbreviation: abbr, logos: [{ href: `https://a/${abbr}.png` }] },
  stats: [
    { name: "playoffSeed", value: seed },
    { name: "overall", displayValue: overall },
    ...(clinch ? [{ name: "clincher", displayValue: clinch[0], description: clinch[1] }] : []),
  ],
});

test("seven seeds are in, the rest hunt unless eliminated", () => {
  const [nfc] = parseNflRace({
    children: [
      {
        name: "National Football Conference",
        abbreviation: "NFC",
        standings: {
          entries: [
            entry("22", "ARI", 13, "4-9", ["e", "Eliminated from Playoff Contention"]),
            entry("14", "LAR", 8, "7-6"),
            entry("25", "SF", 1, "12-1", ["z", "Clinched Division"]),
            entry("26", "SEA", 7, "8-5"),
          ],
        },
      },
    ],
  });
  assert.deepEqual(
    nfc.inToday.map((team) => [team.seed, team.abbr, team.clinch]),
    [
      [1, "SF", "Clinched Division"],
      [7, "SEA", ""],
    ],
  );
  assert.deepEqual(
    nfc.hunting.map((team) => team.abbr),
    ["LAR"],
  );
});

const bowl = (id: string, date: string, headline: string, home = "TBD", away = "TBD") => ({
  id,
  date,
  status: { type: { state: "pre" } },
  competitions: [
    {
      notes: [{ headline }],
      competitors: [
        { homeAway: "home", team: { id: "1", displayName: home } },
        { homeAway: "away", team: { id: "2", displayName: away } },
      ],
    },
  ],
});

test("the college bracket groups playoff games by round and keeps bowl names", () => {
  const rounds = parseCollegePlayoff({
    events: [
      bowl(
        "401874322",
        "2027-01-26T00:30Z",
        "College Football Playoff National Championship Presented by AT&T",
      ),
      bowl(
        "401874321",
        "2027-01-02T01:00Z",
        "College Football Playoff Quarterfinal at the Rose Bowl Presented by Prudential",
        "Wake Forest Demon Deacons",
      ),
      bowl("401874404", "2026-12-16T02:00Z", "Frisco Bowl", "North Texas Mean Green"),
      bowl("401874295", "2026-12-19T01:00Z", "College Football Playoff First Round Game", "BYU"),
    ],
  });
  assert.deepEqual(
    rounds.map((round) => [round.name, round.games.map((item) => [item.game.id, item.bowl])]),
    [
      ["First round", [["401874295", ""]]],
      ["Quarterfinals", [["401874321", "Rose Bowl"]]],
      ["Championship", [["401874322", ""]]],
    ],
  );
});
