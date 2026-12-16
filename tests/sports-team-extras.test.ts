import "./_localstorage-stub.ts";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import { espnTeamPath, parseTeamInjuries, parseTeamNews } from "../src/lib/sports/team-extras.ts";
import { parseTeamSummaryLine } from "../src/lib/sports/team-summary-line.ts";

test("only teams identified by ESPN ask ESPN for injuries and news", () => {
  assert.equal(espnTeamPath({ id: "2", name: "Boston Celtics", league: "NBA" }), "basketball/nba");
  assert.equal(
    espnTeamPath({ id: "2", name: "x", league: "NBA", source: "thesportsdb-hub" }),
    null,
  );
  assert.equal(espnTeamPath({ id: "", name: "x", league: "NBA" }), null);
});

test("a team's own injuries come out of the whole league's list", () => {
  const data = {
    injuries: [
      { id: "1", displayName: "Atlanta Hawks", injuries: [{ athlete: { displayName: "A" } }] },
      {
        id: "2",
        displayName: "Boston Celtics",
        injuries: [
          {
            status: "Day-To-Day",
            shortComment: "Pritchard is out for rest.",
            athlete: { displayName: "Payton Pritchard", position: { abbreviation: "G" } },
          },
        ],
      },
    ],
  };
  const list = parseTeamInjuries(data, { id: "2", name: "Boston Celtics" });
  assert.deepEqual(
    list.map((row) => [row.name, row.position, row.status, row.detail]),
    [["Payton Pritchard", "G", "Day-To-Day", "Pritchard is out for rest."]],
  );
  assert.deepEqual(parseTeamInjuries({}, { id: "2", name: "" }), []);
});

test("team news keeps stories with a link and leaves clips out", () => {
  const links = { web: { href: "https://www.espn.com/nba/story/_/id/1" } };
  const news = parseTeamNews({
    articles: [
      { id: 1, type: "Story", headline: "Deadline", links, published: "2026-12-15T10:00:00Z" },
      { id: 2, type: "Media", headline: "Clip", links },
      { id: 3, type: "Recap", headline: "No link", links: {} },
    ],
  });
  assert.deepEqual(
    news.map((item) => item.headline),
    ["Deadline"],
  );
});

test("the card's line reads the overall record and the standing", () => {
  assert.deepEqual(
    parseTeamSummaryLine({
      team: {
        standingSummary: "1st in Atlantic Division",
        record: {
          items: [
            { type: "home", summary: "10-3" },
            { type: "total", summary: "18-8" },
          ],
        },
      },
    }),
    { standing: "1st in Atlantic Division", record: "18-8" },
  );
  assert.deepEqual(parseTeamSummaryLine(null), { standing: "", record: "" });
});
