import "./_localstorage-stub.ts";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import type { SportsGame } from "../src/lib/sports/espn-types.ts";
import {
  liveAlertStep,
  parseLiveAlerts,
  readLiveAlerts,
  toggleLiveAlert,
  twitchLogin,
} from "../src/lib/sports/live-alerts.ts";
import { dueReminderChannels } from "../src/lib/sports/reminder-state.ts";
import {
  readSportsReminders,
  reminderId,
  saveSportsReminder,
} from "../src/lib/sports/reminders.ts";
import { dueTeamGames } from "../src/lib/sports/team-reminders.ts";
import { gameKey } from "../src/lib/sports/hub-cache.ts";

const MINUTE = 60_000;
const START = Date.parse("2026-12-16T00:30:00Z");
const side = (id: string, name: string) => ({
  id,
  name,
  abbr: name,
  logo: "",
  score: "",
  winner: false,
});
const game = (over: Partial<SportsGame> = {}): SportsGame => ({
  id: "401",
  league: "NBA",
  state: "pre",
  detail: "",
  startMs: START,
  home: side("1", "Atlanta Hawks"),
  away: side("2", "Boston Celtics"),
  ...over,
});
const due = (games: SportsGame[], now: number, sent = {}, reminders: never[] = []) =>
  dueTeamGames(games, sent, reminders, reminderId, now);

test("a followed team's game is announced from ten minutes before until it starts", () => {
  assert.equal(due([game()], START - 11 * MINUTE).length, 0);
  assert.equal(due([game()], START - 10 * MINUTE).length, 1);
  assert.equal(due([game(), game()], START - MINUTE).length, 1, "the same game twice is one");
  assert.equal(due([game()], START).length, 0);
});

test("each game is announced once, again only when it moves, and never without a start time", () => {
  const sent = { [gameKey(game())]: START };
  assert.equal(due([game()], START - 5 * MINUTE, sent).length, 0);
  const moved = game({ startMs: START + 90 * MINUTE });
  assert.equal(due([moved], START + 85 * MINUTE, sent).length, 1);
  assert.equal(due([game({ dateOnly: "2026-12-16" })], START - 5 * MINUTE).length, 0);
  assert.equal(due([game({ state: "in" })], START - 5 * MINUTE).length, 0);
});

test("a game with its own reminder on this computer keeps the time chosen there", () => {
  const own = (channels: string[]) => [{ id: reminderId(game()), channels }] as never[];
  assert.equal(due([game()], START - 5 * MINUTE, {}, own(["desktop"])).length, 0);
  assert.equal(due([game()], START - 5 * MINUTE, {}, own(["discord"])).length, 1);
});

test("a reminder for this computer needs no webhook and survives a restart", () => {
  const startMs = Date.now() + 5 * MINUTE;
  const saved = saveSportsReminder({
    id: "espn:NBA:401",
    name: "Boston Celtics · Atlanta Hawks",
    league: "NBA",
    startMs,
    leadMinutes: 10,
    channels: ["desktop"],
    sent: {},
    attempted: {},
    failed: [],
  });
  assert.equal(saved, true);
  assert.deepEqual(dueReminderChannels(readSportsReminders()[0], Date.now()), ["desktop"]);
});

test("a channel is announced once a stream, and an unanswered check changes nothing", () => {
  const followed = [
    { login: "lck", name: "LCK" },
    { login: "eslcs", name: "ESL Counter-Strike" },
  ];
  const first = liveAlertStep({ followed, seen: [] }, new Map([["lck", true]]));
  assert.deepEqual(
    first.announce.map((channel) => channel.login),
    ["lck"],
  );
  const still = liveAlertStep({ followed, seen: first.seen }, new Map([["lck", true]]));
  assert.equal(still.announce.length, 0);
  const silent = liveAlertStep({ followed, seen: first.seen }, new Map());
  assert.deepEqual(silent, { announce: [], seen: ["lck"] });
  const ended = liveAlertStep({ followed, seen: first.seen }, new Map([["lck", false]]));
  assert.deepEqual(ended.seen, []);
});

test("following a channel already on air does not announce the stream it is in", () => {
  toggleLiveAlert({ login: "lck", name: "LCK" }, true);
  assert.deepEqual(liveAlertStep(readLiveAlerts(), new Map([["lck", true]])).announce, []);
  toggleLiveAlert({ login: "lck", name: "LCK" });
  assert.deepEqual(readLiveAlerts(), { followed: [], seen: [] });
});

test("a channel name is taken from a name or an address, and nothing else", () => {
  assert.equal(twitchLogin(" ESLcs "), "eslcs");
  assert.equal(twitchLogin("https://www.twitch.tv/eslcs?referrer=raid"), "eslcs");
  assert.equal(twitchLogin("https://example.com/eslcs"), null);
  assert.equal(twitchLogin("no spaces allowed"), null);
  assert.deepEqual(parseLiveAlerts('{"followed":[{"login":"../x"}],"seen":["y"]}'), {
    followed: [],
    seen: [],
  });
});
