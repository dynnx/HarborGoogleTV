import { esportsTeamKey, type FollowedEsportsTeam } from "./esports-followed-teams";
import type { EsportsGameId, EsportsMatch } from "./esports-feeds";
import { esportsRailGames } from "./esports-match-rail";

// The teams offered when someone picks favorites: the game's ranking first, then whoever is on the
// schedule, then well-known names. Rocket League, R6, Overwatch and Call of Duty have no ranking
// Harbor can read, and between seasons their schedules are empty too.

export const ESPORTS_PICK_GAMES: readonly EsportsGameId[] = [
  "valorant",
  "rocketleague",
  "lol",
  "cs2",
  "dota2",
  "r6",
  "overwatch",
  "cod",
];

const KNOWN: Partial<Record<EsportsGameId, readonly string[]>> = {
  rocketleague: [
    "Karmine Corp",
    "Team Vitality",
    "Team Falcons",
    "NRG",
    "Dignitas",
    "FURIA",
    "Spacestation Gaming",
    "Gen.G",
    "Shopify Rebellion",
    "Twisted Minds",
    "Ninjas in Pyjamas",
    "FaZe Clan",
    "Team Heretics",
    "Manchester City Esports",
    "MIBR",
    "PWR",
    "Wolves Esports",
    "All Gamers Global",
  ],
  r6: [
    "FaZe Clan",
    "Team Secret",
    "G2 Esports",
    "Team Falcons",
    "FURIA",
    "Ninjas in Pyjamas",
    "Spacestation Gaming",
    "Shopify Rebellion",
    "DarkZero",
    "M80",
    "Wildcard",
    "Virtus.pro",
  ],
  overwatch: [
    "T1",
    "ZETA DIVISION",
    "Crazy Raccoon",
    "Dallas Fuel",
    "Team Falcons",
    "Team Liquid",
    "Spacestation Gaming",
    "Twisted Minds",
    "Virtus.pro",
    "Team Peps",
    "Disguised",
    "Weibo Gaming",
    "JD Gaming",
    "All Gamers",
    "Milk Tea",
  ],
  cod: [
    "OpTic Texas",
    "Los Angeles Thieves",
    "FaZe Vegas",
    "Toronto KOI",
    "Boston Breach",
    "Carolina Royal Ravens",
    "Cloud9 New York",
    "G2 Minnesota",
    "Miami Heretics",
    "Paris Gentle Mates",
    "Riyadh Falcons",
    "Vancouver Surge",
  ],
};

/** Games to offer teams for: the picked ones first. Nothing when no esports are picked. */
export function esportsPickGames(leagueKeys: readonly string[]): EsportsGameId[] {
  const picked = esportsRailGames(leagueKeys) ?? [];
  if (!picked.length) return [];
  return [...picked, ...ESPORTS_PICK_GAMES.filter((game) => !picked.includes(game))];
}

const decided = (name: string) => !!name.trim() && !/^(?:tbd|tba|unknown|winner|loser)\b/i.test(name.trim());

export function esportsTeamChoices(
  game: EsportsGameId,
  ranked: readonly { id: string; name: string; logo: string }[],
  matches: readonly EsportsMatch[],
): FollowedEsportsTeam[] {
  const byKey = new Map<string, FollowedEsportsTeam>();
  const add = (id: string, name: string, logo: string) => {
    if (!decided(name)) return;
    const key = esportsTeamKey(name);
    const held = byKey.get(key);
    if (!held) byKey.set(key, { game, id, name, logo });
    // Valve's ranking has no crests; the schedule does.
    else if (!held.logo && logo) byKey.set(key, { ...held, logo });
  };
  for (const team of ranked) add(team.id, team.name, team.logo);
  const playing = matches
    .filter((match) => match.game === game)
    .flatMap((match) => match.teams)
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const team of playing) add(team.id, team.name, team.logo ?? "");
  for (const name of KNOWN[game] ?? []) add("", name, "");
  return [...byKey.values()];
}
