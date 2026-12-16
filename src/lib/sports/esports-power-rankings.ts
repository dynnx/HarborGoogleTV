import { extractRiotObjects, type EsportsGameId } from "./esports-feeds";
import { esportsTeamKey } from "./esports-followed-teams";

// World rankings from the publishers: Riot's Global Power Rankings for League of Legends and
// VALORANT, Valve's Regional Standings for Counter-Strike. Dota 2 has none, so OpenDota's rating.

export type PowerRankedTeam = {
  id: string;
  name: string;
  logo: string;
  region: string;
  rank: number;
  points: number;
  /** Places gained since the previous list; absent when the team was not on it. */
  change?: number;
  wins?: number;
  losses?: number;
  roster: string[];
};
export type PowerRanking = {
  game: PowerRankedGame;
  sourceName: string;
  sourceUrl: string;
  updatedAt: number;
  fetchedAt: number;
  teams: PowerRankedTeam[];
};
export type PowerRankedGame = Exclude<EsportsGameId, "rocketleague">;
export const POWER_RANKED_GAMES: readonly PowerRankedGame[] = ["valorant", "lol", "cs2", "dota2"];

const DAY = 86_400_000;
const FRESH_MS = 12 * 3_600_000;
/** Rankings move slowly: an old list, shown with its date, beats none. */
const KEEP_MS = 60 * DAY;
const MAX_TEAMS = 100;
const VALVE_REPO = "ValveSoftware/counter-strike_regional_standings";
const VALVE_PAGE = `https://github.com/${VALVE_REPO}`;

const whole = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === "") return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : undefined;
};
const secure = (value: unknown): string => {
  const url = String(value ?? "").replace(/^http:/, "https:");
  return url.startsWith("https://") ? url : "";
};

export function parseRiotPowerRanking(html: string): Pick<PowerRanking, "teams" | "updatedAt"> {
  const teams = new Map<string, PowerRankedTeam>();
  let updatedAt = 0;
  for (const row of extractRiotObjects(html, "TeamGPR") as any[]) {
    const rank = whole(row.currentTeamGPR?.rank);
    const points = whole(row.currentTeamGPR?.gprScore);
    const name = String(row.team?.name ?? "").trim();
    const id = String(row.team?.id ?? "");
    if (!rank || points === undefined || !name || teams.has(id)) continue;
    const before = whole(row.previousTeamGPR?.rank);
    updatedAt = Math.max(updatedAt, Date.parse(row.currentTeamGPR.dateCalculated) || 0);
    teams.set(id, {
      id,
      name,
      logo: secure(row.team.image),
      region: String(row.team.homeLeague?.name ?? ""),
      rank,
      points,
      change: before ? before - rank : undefined,
      wins: whole(row.teamMatchRecord?.wins),
      losses: whole(row.teamMatchRecord?.losses),
      roster: [],
    });
  }
  return {
    teams: [...teams.values()].sort((a, b) => a.rank - b.rank).slice(0, MAX_TEAMS),
    updatedAt,
  };
}

/** Rows read "| 1 | 1959 | MOUZ | PR, Spinx, torzsi | [details](…) |". */
export function parseValveStandings(markdown: string, previous = ""): PowerRankedTeam[] {
  const rows = (text: string) =>
    text.split("\n").flatMap((line) => {
      const cells = line.split("|").map((cell) => cell.trim());
      const rank = Number(cells[1]);
      const points = Number(cells[2]);
      if (cells.length < 6 || !cells[3] || !cells[1] || !Number.isInteger(rank)) return [];
      if (!Number.isFinite(points)) return [];
      return [{ rank, points, name: cells[3], roster: cells[4] }];
    });
  const before = new Map<string, number>();
  for (const row of rows(previous)) {
    const key = esportsTeamKey(row.name);
    if (!before.has(key)) before.set(key, row.rank);
  }
  const teams = new Map<string, PowerRankedTeam>();
  for (const row of rows(markdown)) {
    const key = esportsTeamKey(row.name);
    if (teams.has(key)) continue;
    const old = before.get(key);
    teams.set(key, {
      id: key,
      name: row.name,
      logo: "",
      region: "",
      rank: row.rank,
      points: row.points,
      change: old ? old - row.rank : undefined,
      roster: row.roster.split(",").flatMap((name) => name.trim() || []),
    });
  }
  return [...teams.values()].slice(0, MAX_TEAMS);
}

/** Teams that played in the last two months and have enough games for a rating to mean something. */
export function parseDotaRatings(raw: unknown, now = Date.now()): PowerRankedTeam[] {
  const teams = new Map<string, PowerRankedTeam>();
  const active = (Array.isArray(raw) ? raw : [])
    .filter(
      (team: any) =>
        team?.name &&
        now - Number(team.last_match_time) * 1000 < KEEP_MS &&
        Number(team.wins) + Number(team.losses) >= 20,
    )
    .sort((a: any, b: any) => Number(b.rating) - Number(a.rating));
  for (const team of active as any[]) {
    const key = esportsTeamKey(team.name);
    if (teams.has(key)) continue;
    teams.set(key, {
      id: String(team.team_id),
      name: String(team.name).trim(),
      logo: secure(team.logo_url),
      region: "",
      rank: teams.size + 1,
      points: Math.round(Number(team.rating) || 0),
      wins: whole(team.wins),
      losses: whole(team.losses),
      roster: [],
    });
    if (teams.size >= MAX_TEAMS) break;
  }
  return [...teams.values()];
}

type ReadText = (url: string) => Promise<string>;

async function readRiot(game: "lol" | "valorant", read: ReadText) {
  const base = `https://${game === "lol" ? "lolesports" : "valorantesports"}.com/en-US/gpr`;
  // The short address only redirects to this one, which a new season may not have yet.
  const html = await read(`${base}/${new Date().getUTCFullYear()}/current`).catch(() => read(base));
  return {
    ...parseRiotPowerRanking(html),
    sourceName: "Riot Games · Global Power Rankings",
    sourceUrl: base,
  };
}

async function readValve(read: ReadText) {
  const year = new Date().getUTCFullYear();
  let files: string[] = [];
  for (const folder of [year, year - 1]) {
    if (files.length >= 2) break;
    const listing = await read(
      `https://api.github.com/repos/${VALVE_REPO}/contents/live/${folder}`,
    ).catch(() => "[]");
    const names = (JSON.parse(listing) as { name?: string }[])
      .map((file) => String(file.name ?? ""))
      .filter((name) => /^standings_global_\d{4}_\d{2}_\d{2}\.md$/.test(name))
      .sort()
      .map((name) => `${folder}/${name}`);
    files = [...names, ...files];
  }
  const newest = files.at(-1);
  if (!newest) throw new Error("Valve's standings are unavailable");
  const table = (file: string) =>
    read(`https://raw.githubusercontent.com/${VALVE_REPO}/main/live/${file}`);
  const older = files.at(-2);
  const [now, before] = await Promise.all([
    table(newest),
    older ? table(older).catch(() => "") : "",
  ]);
  const date = /(\d{4})_(\d{2})_(\d{2})/.exec(newest)!;
  return {
    teams: parseValveStandings(now, before),
    updatedAt: Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3]), 12),
    sourceName: "Valve · Regional Standings",
    sourceUrl: VALVE_PAGE,
  };
}

async function readDota(read: ReadText) {
  return {
    teams: parseDotaRatings(JSON.parse(await read("https://api.opendota.com/api/teams"))),
    updatedAt: Date.now(),
    sourceName: "OpenDota · Team rating",
    sourceUrl: "https://www.opendota.com/teams",
  };
}

const cacheKey = (game: PowerRankedGame) => `harbor.sports.power-rankings.v1.${game}`;

function readSaved(game: PowerRankedGame): PowerRanking | null {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey(game)) ?? "null") as PowerRanking | null;
    return saved?.game === game && Array.isArray(saved.teams) && saved.teams.length ? saved : null;
  } catch {
    return null;
  }
}

const pending = new Map<PowerRankedGame, Promise<PowerRanking>>();

export function createPowerRankingClient(read: ReadText) {
  return async (game: PowerRankedGame): Promise<PowerRanking> => {
    const saved = readSaved(game);
    const age = saved ? Date.now() - saved.fetchedAt : Infinity;
    if (saved && age < FRESH_MS) return saved;
    try {
      const fresh = await (game === "cs2"
        ? readValve(read)
        : game === "dota2"
          ? readDota(read)
          : readRiot(game, read));
      if (!fresh.teams.length) throw new Error("This ranking is unavailable");
      const ranking = { ...fresh, game, fetchedAt: Date.now() };
      try {
        localStorage.setItem(cacheKey(game), JSON.stringify(ranking));
      } catch {
        // A full store only costs the next visit a request.
      }
      return ranking;
    } catch (error) {
      if (saved && age < KEEP_MS) return saved;
      throw error;
    }
  };
}

const load = createPowerRankingClient(async (url) => {
  const { requestEsportsText } = await import("./esports-feeds");
  return requestEsportsText(url, 0);
});

/** One request per game however many views ask; leaving a view does not waste the download. */
export function fetchPowerRanking(game: PowerRankedGame): Promise<PowerRanking> {
  const running = pending.get(game);
  if (running) return running;
  const work = load(game).finally(() => pending.delete(game));
  pending.set(game, work);
  return work;
}
