// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import assert from "node:assert/strict";
// @ts-expect-error Node test types are intentionally outside the browser-only tsconfig.
import test from "node:test";
import {
  fetchLolGame,
  latestWindowTime,
  parseLolGame,
  preferredVods,
} from "../src/lib/sports/esports-lol-stats.ts";
import type { RiotVod } from "../src/lib/sports/esports-riot-api.ts";
import { esportsEmbedUrl } from "../src/lib/sports/esports-streams.ts";

// Trimmed from game one of the 2026 World Championship final, Gen.G against Bilibili Gaming.
const person = (participantId: number, summonerName: string, championId: string) => ({
  participantId,
  summonerName,
  championId,
  role: "mid",
});
const side = (gold: number, kills: number, id: number) => ({
  totalGold: gold,
  totalKills: kills,
  towers: 9,
  barons: 1,
  dragons: ["ocean", "chemtech"],
  participants: [
    { participantId: id, totalGold: 15699, level: 18, kills: 6, deaths: 1, assists: 11 },
  ],
});
const first = {
  gameMetadata: {
    patchVersion: "16.20.826.3891",
    blueTeamMetadata: {
      esportsTeamId: "100205573495116443",
      participantMetadata: [person(3, "GEN Chovy", "Syndra")],
    },
    redTeamMetadata: {
      esportsTeamId: "99566404853854212",
      participantMetadata: [person(8, "BLG Knight", "Locke")],
    },
  },
  frames: [
    {
      rfc460Timestamp: "2026-11-14T19:53:15.072Z",
      gameState: "in_game",
      blueTeam: side(0, 0, 3),
      redTeam: side(0, 0, 8),
    },
  ],
};
const last = {
  frames: [{ gameState: "finished", blueTeam: side(80011, 19, 3), redTeam: side(65956, 4, 8) }],
};

test("names come from the first window and numbers from the last frame", () => {
  const game = parseLolGame(first, last)!;
  assert.equal(game.finished, true);
  assert.equal(game.artVersion, "16.20.1");
  assert.deepEqual([game.blue.kills, game.red.kills, game.blue.dragons], [19, 4, 2]);
  assert.equal(game.blue.players[0].champion, "Syndra");
  assert.equal(game.blue.players[0].assists, 11);
  assert.equal(parseLolGame(first), null);
  assert.equal(parseLolGame({}), null);
});

test("the end of a game is asked for on a ten second mark, never in the future", async () => {
  const start = "2026-11-14T19:53:15.072Z";
  assert.equal(latestWindowTime(start), "2026-11-14T21:28:10.000Z");
  assert.equal(
    latestWindowTime(start, Date.parse("2026-11-14T20:10:07Z")),
    "2026-11-14T20:09:00.000Z",
  );
  const asked: string[] = [];
  const game = await fetchLolGame(
    "115660540726095134",
    new AbortController().signal,
    async (url) => {
      asked.push(url);
      return asked.length === 1 ? first : last;
    },
  );
  assert.equal(game?.blue.gold, 80011);
  assert.ok(asked[1].includes("startingTime="));
});

test("each game offers one replay, in the viewer's language when there is one", () => {
  const vod = (gameNumber: number, locale: string): RiotVod => ({
    gameId: `${gameNumber}`,
    gameNumber,
    locale,
    title: locale,
    platform: "youtube",
    url: `${locale}${gameNumber}`,
    startMs: 0,
  });
  const vods = [vod(2, "ko-KR"), vod(1, "ko-KR"), vod(1, "en-US"), vod(1, "fr-FR")];
  assert.deepEqual(
    preferredVods(vods, "fr").map((item) => item.url),
    ["fr-FR1", "ko-KR2"],
  );
  assert.deepEqual(
    preferredVods(vods, "de").map((item) => item.url),
    ["en-US1", "ko-KR2"],
  );
});

test("a replay opens where its game starts", () => {
  const url = "https://www.youtube.com/watch?v=c5ZgeZ0QdDI&t=2855";
  const embed = esportsEmbedUrl({ title: "x", url, platform: "youtube" }, "localhost");
  assert.equal(new URL(embed!).searchParams.get("start"), "2855");
});
