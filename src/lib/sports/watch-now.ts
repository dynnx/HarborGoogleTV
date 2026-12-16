import type { SportsGame } from "./espn-types";
import {
  matchChannelsForGameAsync,
  type ChannelMatch,
  type SportsChannelIndex,
} from "./iptv-match";

/** A game on now, or about to be, and the viewer's own channel that should be showing it. */
export type WatchableGame = { game: SportsGame; match: ChannelMatch };

const SOON_MS = 30 * 60_000;
const MAX_GAMES = 40;

export function gamesToWatch(games: SportsGame[], now = Date.now()): SportsGame[] {
  return games
    .filter(
      (game) =>
        game.savedAt === undefined &&
        (game.state === "in" ||
          (game.state === "pre" &&
            !game.dateOnly &&
            game.startMs > now - SOON_MS &&
            game.startMs <= now + SOON_MS)),
    )
    .slice(0, MAX_GAMES);
}

/** Certain matches first. A channel that only might carry the league is not offered. */
export async function findWatchableGames(
  games: SportsGame[],
  index: SportsChannelIndex,
  attached: Record<string, string[]>,
  signal: AbortSignal,
): Promise<WatchableGame[]> {
  const found: WatchableGame[] = [];
  for (const game of games) {
    const [match] = await matchChannelsForGameAsync(
      game,
      index,
      { attachedIds: attached[game.league] ?? [], broadcastNames: game.broadcasts, limit: 1 },
      signal,
    );
    if (match && match.tier !== "possible") found.push({ game, match });
  }
  return found.sort((a, b) => Number(b.match.tier === "exact") - Number(a.match.tier === "exact"));
}
