import "./_localstorage-stub.ts";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import {
  CALENDAR_LEAGUES,
  calendarDates,
  calendarEvents,
  calendarSlice,
} from "../src/lib/sports/calendar-sports.ts";
import { CALENDAR_ROWS } from "../src/lib/sports/calendar-sports-data.ts";
import { HUB_LEAGUES } from "../src/lib/sports/hub-data.ts";
import { parseSkatingMedals } from "../src/lib/sports/skating-medals.ts";

const league = (key: string) => CALENDAR_LEAGUES.find((item) => item.key === key)!;

test("every typed-in event has real days in order, a country and its own id", () => {
  const ids = new Set<string>();
  for (const [discipline, rows] of Object.entries(CALENDAR_ROWS)) {
    const starts = rows.map((row) => row[0]);
    assert.deepEqual(starts, [...starts].sort(), discipline);
    for (const [start, end, name, city, country] of rows) {
      for (const day of [start, end])
        assert.equal(new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10), day);
      assert.ok(start <= end && name && city && /^[A-Z]{2}$/.test(country), `${name} ${city}`);
    }
    for (const event of calendarEvents(discipline as "figure")) ids.add(event.id);
  }
  assert.equal(ids.size, Object.values(CALENDAR_ROWS).flat().length);
});

test("calendar sports can be picked among the winter sports", () => {
  for (const item of CALENDAR_LEAGUES) {
    assert.equal(HUB_LEAGUES.filter((other) => other.key === item.key).length, 1);
    assert.equal(item.group, "winter");
  }
});

test("a day lists what is on, and an event stays scheduled until its last day is over", () => {
  const snow = league("SNOWBOARD");
  const during = calendarSlice(snow, "20261218", undefined, "20261218");
  assert.deepEqual(
    during.map((game) => [game.context?.venue, game.state]),
    [["Copper Mountain, United States", "pre"]],
  );
  const later = calendarSlice(snow, "20261218", undefined, "20261220");
  assert.equal(later[0].state, "post");
  assert.equal(later[0].dateOnly, "2026-12-17");
  assert.equal(later[0].away.name, "");
});

test("coming events start on or after the day, soonest first, and nothing is called live", () => {
  const coming = calendarSlice(league("FIGURE_SKATING"), "20261215", "upcoming", "20261215");
  assert.deepEqual(
    coming.map((game) => game.dateOnly),
    ["2027-01-25", "2027-02-09"],
  );
  assert.deepEqual(calendarSlice(league("SNOWBOARD"), "20261218", "live", "20261218"), []);
});

test("a range of days keeps its own calendar days in any time zone", () => {
  const text = calendarDates({ start: "2026-10-30", end: "2026-11-01" }, "en-US");
  assert.match(text, /30/);
  assert.match(text, /Nov/);
  assert.doesNotMatch(calendarDates({ start: "2026-12-19", end: "2026-12-19" }, "en-US"), /20/);
});

// Trimmed from Wikipedia's "2026–27 figure skating season" (CC BY-SA), read on 15 December 2026.
const WIKI = `== Season ==
{{FS skater|USA|Not a medalist}}
== International medalists ==
=== Men's singles ===
{| class="wikitable"
! Competition
|-
! scope="row" | {{#invoke:flag|icon|SUI}} [[2027 European Figure Skating Championships|European Championships]]
|
|
|
|-
! scope="row" | {{#invoke:flag|icon|CAN}} [[2026 Skate Canada International|Skate Canada International]]
|{{FS skater|FRA|Kevin Aymoz}}
|{{FS skater|JPN|Rio Nakata}}
|{{FS skater|EST|Mihhail Selevko}}
|<ref>{{cite web |title=Results |url=https://results.isu.org/}}</ref>
|-
! scope="row" | {{#invoke:flag|icon|CHN}} [[2026–27 ISU Junior Grand Prix#JGP China|JGP China]]
|{{#invoke:flag|icon|AIN}} [[Lev Lazarev]]
|{{#invoke:flag|icon|NZL}} [[Yanhao Li (skater)|Yanhao Li]]
|{{#invoke:flag|icon|JPN}} [[Daiya Ebihara]]
|}
=== Ice dance ===
{|
|-
! scope="row" | {{#invoke:flag|icon|CAN}} [[2026 Skate Canada International|Skate Canada International]]
|{{FS skater|GBR|Lilah Fear|Lewis Gibson}}
|{{FS skater|FRA|Evgeniia Lopareva|Geoffrey Brissaud}}
|{{FS skater|USA|Caroline Green|Michael Parsons}}
|}
== Records ==
{{FS skater|USA|Also not a medalist}}`;

test("medals land on their event, with couples as one entry and empty rows left out", () => {
  const podiums = parseSkatingMedals(WIKI);
  const at = (city: string) => [...podiums].find(([id]) => id.endsWith(`|${city}`))?.[1];
  assert.equal(podiums.size, 2);
  assert.deepEqual(
    at("Kelowna")?.map((podium) => [podium.category, podium.places[0].name]),
    [
      ["Men", "Kevin Aymoz"],
      ["Ice dance", "Lilah Fear & Lewis Gibson"],
    ],
  );
  assert.deepEqual(at("Xi'an")?.[0].places[1], { name: "Yanhao Li", nation: "NZL" });
  assert.equal(parseSkatingMedals("nothing here").size, 0);
});
