import { useMemo } from "react";
import type { SportsGame } from "@/lib/sports/espn-types";
import { followsEsportsMatch } from "@/lib/sports/esports-followed-teams";
import type { EsportsGameId, EsportsMatch } from "@/lib/sports/esports-feeds";
import { esportsRailGames } from "@/lib/sports/esports-match-rail";
import { esportsSportsGame } from "@/lib/sports/esports-sports-game";
import { involvesTeam, type FavouriteTeam } from "@/lib/sports/favourites";
import { hotEventGroup, hotEvents } from "@/lib/sports/hot-events";
import { gameKey, mergeSlices } from "@/lib/sports/hub-cache";
import { HUB_LEAGUES } from "@/lib/sports/hub-data";
import { gamesInSportsSelection } from "@/lib/sports/personalization";
import { useFollowedEsportsTeams } from "./esports-follow-button";
import { useEsports } from "./use-esports";
import { useSportsHub } from "./use-hub";

const LEAGUE_LIMIT = 40;
const decided = (match: EsportsMatch) =>
  match.teams.some((team) => team.name.trim() && !/^tb[da]\b/i.test(team.name.trim()));

/** The leagues to read for "Your events": picks plus the followed teams' leagues. Esports are read apart. */
export function yourEventLeagues(picked: readonly string[], teams: readonly FavouriteTeam[]) {
  const wanted = new Set([...teams.map((team) => team.leagueKey), ...picked]);
  return [...wanted]
    .filter((key) =>
      HUB_LEAGUES.some((league) => league.key === key && league.group !== "esports"),
    )
    .slice(0, LEAGUE_LIMIT);
}

/** Coming up in someone's own sports and esports. Shared by the desktop and the TV screens. */
export function useYourEvents({
  seed,
  picked,
  teams,
  active,
  refresh,
  day,
  now,
}: {
  seed: SportsGame[];
  picked: readonly string[];
  teams: readonly FavouriteTeam[];
  active: boolean;
  refresh: number;
  day: string;
  now: number;
}) {
  const esportsTeams = useFollowedEsportsTeams();
  const leagues = useMemo(() => yourEventLeagues(picked, teams), [picked, teams]);
  const games = useMemo<EsportsGameId[]>(
    () => [
      ...new Set([...esportsTeams.map((team) => team.game), ...(esportsRailGames(picked) ?? [])]),
    ],
    [esportsTeams, picked],
  );
  const feed = useSportsHub(leagues, day, active, refresh, "upcoming");
  const arena = useEsports("all", active, refresh, { profiles: false, games, onRequest: true });
  const events = useMemo(() => {
    if (!active) return [];
    const matches = games
      .flatMap((game) => arena.feeds[game]?.matches ?? [])
      .filter((match) => match.state !== "recent" && decided(match));
    const esports = matches.map((match) => ({ match, game: esportsSportsGame(match) }));
    const followed = new Set(
      esports
        .filter(({ match }) => followsEsportsMatch(esportsTeams, match))
        .map(({ game }) => gameKey(game)),
    );
    const narrowed = new Set([
      ...HUB_LEAGUES.filter((league) => teams.some((team) => team.leagueKey === league.key)).map(
        (league) => league.tag,
      ),
      ...esports
        .filter(({ match }) => esportsTeams.some((team) => team.game === match.game))
        .map(({ game }) => game.league),
    ]);
    const sports = gamesInSportsSelection(
      mergeSlices([
        { at: 1, games: seed },
        { at: 2, games: feed.games },
      ]),
      HUB_LEAGUES,
      leagues,
    ).filter((game) => hotEventGroup(game.league) !== "esports");
    return hotEvents(
      [...sports, ...esports.map(({ game }) => game)],
      now,
      (game) => followed.has(gameKey(game)) || teams.some((team) => involvesTeam(game, team)),
      (game) => narrowed.has(game.league),
    );
  }, [active, arena.feeds, esportsTeams, feed.games, games, leagues, now, seed, teams]);
  return {
    events,
    loading: feed.pending > 0 || arena.pending.length > 0,
    stale: feed.stale,
    failed: feed.failed > 0,
    failedKeys: feed.failedKeys,
    at: feed.at,
    /** Whether any team is followed; without one the page can only go by leagues. */
    hasTeams: teams.length > 0 || esportsTeams.length > 0,
  };
}
