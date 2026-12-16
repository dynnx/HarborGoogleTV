import type { SportsGame } from "./espn-types";
import { involvesTeam, type FavouriteTeam, type SportsFavourites } from "./favourites";
import { eventCards, gameKey } from "./hub-cache";
import { diverseEvents } from "./hub-discovery";

const DAY = 86_400_000;
const TEAM_AHEAD = 14 * DAY;
const SPORT_AHEAD = 2 * DAY;
const LIVE_LIMIT = 10;
const ROW_LIMIT = 18;
// Every league is a request of its own, so a very long list is cut short on Home.
const LEAGUE_LIMIT = 24;

export type HomeSportsPicks = { teams: FavouriteTeam[]; leagues: string[] };

/** What the person picked themselves. The starter sports do not count as a choice. */
export function homeSportsPicks(
  fav: SportsFavourites,
  sportsLeagues: readonly string[],
  onlyMyTeams: boolean,
): HomeSportsPicks {
  const own = fav.teams.map((team) => team.leagueKey);
  const sports = onlyMyTeams && fav.teams.length > 0 ? [] : [...fav.leagues, ...sportsLeagues];
  return { teams: fav.teams, leagues: [...new Set([...own, ...sports])].slice(0, LEAGUE_LIMIT) };
}

/** Live games first, then each team's next one, then what the picked sports play soon. */
export function pickHomeGames(
  games: SportsGame[],
  teams: readonly FavouriteTeam[],
  tags: ReadonlySet<string>,
  now: number,
): SportsGame[] {
  const mine = (game: SportsGame) => teams.some((team) => involvesTeam(game, team));
  const wanted = (game: SportsGame) => tags.has(game.league) || mine(game);
  const live = games.filter((game) => game.state === "in" && game.savedAt === undefined);
  const next = games
    .filter((game) => game.state === "pre" && game.startMs >= now - DAY / 4)
    .sort((a, b) => a.startMs - b.startMs);
  const nextOfTeams = teams.flatMap((team) => {
    const game = next.find((one) => involvesTeam(one, team) && one.startMs < now + TEAM_AHEAD);
    return game ? [game] : [];
  });
  const soon = eventCards(
    next.filter((game) => tags.has(game.league) && game.startMs < now + SPORT_AHEAD),
  );
  const seen = new Set<string>();
  return [
    ...live.filter(mine),
    ...diverseEvents(live.filter((game) => !mine(game) && wanted(game)), LIVE_LIMIT),
    ...nextOfTeams.sort((a, b) => a.startMs - b.startMs),
    ...diverseEvents(soon),
  ]
    .filter((game) => {
      const key = gameKey(game);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, ROW_LIMIT);
}
