import type { LeagueDef, SportsGame } from "./espn-types";

/** An intentionally empty selection must not silently restore the starter sports. */
export function selectedSportsLeagues(
  catalog: readonly LeagueDef[],
  saved: readonly string[],
  personalized: boolean,
  defaults: readonly string[],
) {
  const known = new Set(catalog.map((league) => league.key));
  return [...new Set(saved.length || personalized ? saved : defaults)].filter((key) =>
    known.has(key),
  );
}

/** The sports most people look for. Someone who only picked esports still sees these games. */
export const MAIN_SPORTS = [
  "NFL",
  "NCAAF",
  "NBA",
  "NCAAB",
  "WNBA",
  "NHL",
  "MLB",
  "EPL",
  "UCL",
  "LALIGA",
  "SERIEA",
  "BUNDESLIGA",
  "LIGUE1",
  "MLS",
  "UFC",
  "BOXING",
  "F1",
  "NASCAR",
  "TENNIS",
  "TENNIS_WTA",
  "PGA",
];

/**
 * What the sports pages show: the picks first, then the main sports while that switch is on.
 * The picks are shared with the phone and the TV, so they are only read here, never changed.
 * Picking nothing at all stays nothing.
 */
export function shownSportsLeagues(picked: readonly string[], mainSports: boolean): string[] {
  if (!mainSports || picked.length === 0) return [...picked];
  return [...new Set([...picked, ...MAIN_SPORTS])];
}

/** Browsing a sport from Explore is temporary; saved preferences remain unchanged. */
export function sportsSelectionScope(
  catalog: readonly LeagueDef[],
  selected: readonly string[],
  requestedGroup: string,
  browsing: boolean,
  requestedLeague: string,
) {
  const followed = new Set(selected);
  const groups = new Set(
    catalog.filter((league) => followed.has(league.key)).map((league) => league.group),
  );
  const group =
    requestedGroup === "all" || groups.has(requestedGroup) || browsing ? requestedGroup : "all";
  const options = catalog.filter(
    (league) =>
      (browsing && group !== "all" ? league.group === group : followed.has(league.key)) &&
      (group === "all" || league.group === group),
  );
  const leagueFilter = options.some((league) => league.key === requestedLeague)
    ? requestedLeague
    : "";
  const leagues = leagueFilter ? [leagueFilter] : options.map((league) => league.key);
  return { group, groups, options, leagueFilter, leagues };
}

/** The aggregate football feed is efficient to fetch, but must not widen a personal selection. */
export function gamesInSportsSelection(
  games: SportsGame[],
  catalog: readonly LeagueDef[],
  keys: readonly string[],
) {
  const selected = new Set(keys);
  const tags = new Set(
    catalog.filter((league) => selected.has(league.key)).map((league) => league.tag),
  );
  return games.filter((game) => tags.has(game.league));
}
