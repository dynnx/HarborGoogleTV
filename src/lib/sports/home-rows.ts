import type { SportsGame } from "./espn-types";
import { involvesTeam, type FavouriteTeam } from "./favourites";

/** Rows of the Sports home a viewer can switch off, in the order they appear. Titles go through t(). */
export const SPORTS_HOME_ROWS = [
  { id: "live", title: "Live now" },
  { id: "watch", title: "Watch now" },
  { id: "teamCards", title: "Teams you follow" },
  { id: "teams", title: "Your teams" },
  { id: "highlights", title: "Highlights for you" },
  { id: "christmas", title: "Christmas Day" },
  { id: "playoffs", title: "Playoff picture" },
  { id: "coming", title: "Coming up" },
  { id: "fights", title: "Fight nights" },
  { id: "spotlight", title: "Match in focus" },
  { id: "esports", title: "Esports" },
  { id: "schedule", title: "Schedule" },
] as const;

export type SportsHomeRow = (typeof SPORTS_HOME_ROWS)[number]["id"];

export function showsHomeRow(hidden: readonly string[], row: SportsHomeRow): boolean {
  return !hidden.includes(row);
}

/** Following nobody must not empty the page, so the switch only counts once there is a team. */
export function showsOnlyMyTeams(onlyMine: boolean, teams: readonly FavouriteTeam[]): boolean {
  return onlyMine && teams.length > 0;
}

export function gamesOfTeams(games: SportsGame[], teams: readonly FavouriteTeam[]): SportsGame[] {
  return games.filter((game) => teams.some((team) => involvesTeam(game, team)));
}
