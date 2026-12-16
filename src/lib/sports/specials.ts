import { LEAGUES, SITE_BASE } from "./espn-leagues";
import { parseEvents } from "./espn-parse";
import type { SportsGame } from "./espn-types";
import { sportsJson } from "./hub-data";

// Seasonal rows: Christmas Day's NBA and NFL games, the NFL playoff race and the College Football
// Playoff bracket, all from ESPN's public feeds.

export type PlayoffTeam = {
  id: string;
  name: string;
  abbr: string;
  logo: string;
  seed: number;
  record: string;
  /** The feed's code, "x" "y" "z" or "e", and its words for it. */
  clinchCode: string;
  clinch: string;
};
export type PlayoffConference = {
  name: string;
  abbr: string;
  /** Seeds 1 to 7 would play today. */
  inToday: PlayoffTeam[];
  hunting: PlayoffTeam[];
};
export type BracketRound = { name: string; games: { game: SportsGame; bowl: string }[] };

export function showsChristmasGames(now: Date): boolean {
  return now.getMonth() === 11 && now.getDate() <= 25;
}

/** December to the middle of February. */
export function showsPlayoffs(now: Date): boolean {
  const month = now.getMonth();
  return month === 11 || month === 0 || (month === 1 && now.getDate() <= 15);
}

const CHRISTMAS_LEAGUES = ["NBA", "NFL"];
const leagueByKey = (key: string) => LEAGUES.find((league) => league.key === key);

export async function fetchChristmasGames(
  leagueKeys: readonly string[],
  now: Date,
  signal: AbortSignal,
): Promise<SportsGame[]> {
  const leagues = CHRISTMAS_LEAGUES.filter((key) => leagueKeys.includes(key)).flatMap(
    (key) => leagueByKey(key) ?? [],
  );
  const pages = await Promise.allSettled(
    leagues.map(async (league) => {
      const data = await sportsJson(
        `${SITE_BASE}/${league.path}/scoreboard?dates=${now.getFullYear()}1225`,
        signal,
      );
      return parseEvents(Array.isArray(data.events) ? data.events : [], league);
    }),
  );
  return pages
    .flatMap((page) => (page.status === "fulfilled" ? page.value : []))
    .sort((a, b) => a.startMs - b.startMs);
}

export function parseNflRace(data: any): PlayoffConference[] {
  const conferences: any[] = Array.isArray(data?.children) ? data.children : [];
  return conferences.flatMap((conference) => {
    const entries: any[] = conference?.standings?.entries ?? [];
    const teams = entries
      .flatMap((entry): PlayoffTeam[] => {
        const stats: any[] = entry?.stats ?? [];
        const stat = (name: string) => stats.find((item) => item?.name === name);
        const seed = Number(stat("playoffSeed")?.value ?? stat("playoffSeed")?.displayValue);
        if (!entry?.team?.id || !Number.isFinite(seed) || seed < 1) return [];
        const clinchCode = String(stat("clincher")?.displayValue ?? "");
        return [
          {
            id: String(entry.team.id),
            name: entry.team.displayName || "",
            abbr: entry.team.abbreviation || "",
            logo: entry.team.logos?.[0]?.href || "",
            seed,
            record: stat("overall")?.displayValue || "",
            clinchCode,
            clinch: clinchCode ? stat("clincher")?.description || "" : "",
          },
        ];
      })
      .sort((a, b) => a.seed - b.seed);
    if (!teams.length) return [];
    return [
      {
        name: conference.name || "",
        abbr: conference.abbreviation || "",
        inToday: teams.filter((team) => team.seed <= 7),
        hunting: teams.filter((team) => team.seed > 7 && team.clinchCode !== "e"),
      },
    ];
  });
}

const ROUNDS = [
  ["First Round", "First round"],
  ["Quarterfinal", "Quarterfinals"],
  ["Semifinal", "Semifinals"],
  ["National Championship", "Championship"],
] as const;

export function parseCollegePlayoff(data: any): BracketRound[] {
  const league = leagueByKey("NCAAF");
  const events: any[] = Array.isArray(data?.events) ? data.events : [];
  if (!league) return [];
  return ROUNDS.flatMap(([match, name]) => {
    const games = events
      .flatMap((event) => {
        const note = String(event?.competitions?.[0]?.notes?.[0]?.headline ?? "");
        // The earliest round named wins, so no game lands in two.
        const round = ROUNDS.find(([label]) => note.includes(label))?.[0];
        if (!note.includes("College Football Playoff") || round !== match) return [];
        const bowl = note.includes(" at the ")
          ? note.slice(note.indexOf(" at the ") + 8).replace(/ Presented by .*$/, "")
          : "";
        return parseEvents([event], league).map((game) => ({ game, bowl }));
      })
      .sort((a, b) => a.game.startMs - b.game.startMs);
    return games.length ? [{ name, games }] : [];
  });
}

export async function fetchNflRace(signal: AbortSignal): Promise<PlayoffConference[]> {
  return parseNflRace(
    await sportsJson("https://site.api.espn.com/apis/v2/sports/football/nfl/standings", signal),
  );
}

export async function fetchCollegePlayoff(signal: AbortSignal): Promise<BracketRound[]> {
  return parseCollegePlayoff(
    await sportsJson(
      `${SITE_BASE}/football/college-football/scoreboard?seasontype=3&week=1&groups=80&limit=100`,
      signal,
    ),
  );
}
