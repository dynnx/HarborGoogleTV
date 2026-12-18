import { safeFetch } from "@/lib/safe-fetch";

/**
 * Richer game pages for the NHL and MLB from the leagues' own public data feeds
 * (api-web.nhle.com and statsapi.mlb.com). They need no key but they are unofficial and can change
 * without notice, so every failure here simply returns null and the page keeps ESPN's data.
 * For personal, non-commercial use only. MLB's terms: gdx.mlb.com/components/copyright.txt
 */
export type LeagueSide = "home" | "away";
export type LeaguePlay = {
  id: string;
  time: string;
  text: string;
  side: LeagueSide | null;
  key: boolean;
};
export type PitchRow = {
  id: string;
  atBat: number;
  inning: string;
  batter: string;
  pitcher: string;
  pitcherId: number | null;
  number: number;
  type: string;
  call: string;
  speed: number | null;
  /** Feet from the middle of the plate (positive = catcher's right) and above the ground. */
  px: number | null;
  pz: number | null;
  zoneTop: number | null;
  zoneBottom: number | null;
  kind: "ball" | "strike" | "play";
  count: string;
};
export type AtBat = { index: number; label: string; result: string; pitches: PitchRow[] };
export type PitchMixRow = { pitcher: string; type: string; count: number; avg: number; max: number };
export type LeagueFeed = {
  league: "NHL" | "MLB";
  plays: LeaguePlay[];
  atBats: AtBat[];
  mix: PitchMixRow[];
};

type Json = Record<string, any>;
const rows = (value: unknown): Json[] =>
  Array.isArray(value) ? value.filter((row) => row && typeof row === "object") : [];
const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

export type GameRef = {
  league: string;
  startMs: number;
  dateOnly?: string;
  state: "pre" | "in" | "post";
  home: { name: string; abbr: string };
  away: { name: string; abbr: string };
};

export function easternDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

function dateFor(game: GameRef): string | null {
  if (game.startMs > 0) return easternDate(game.startMs);
  return game.dateOnly && /^\d{4}-\d{2}-\d{2}$/.test(game.dateOnly) ? game.dateOnly : null;
}

const same = (a: string, b: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
/** ESPN says "Boston Bruins"; the NHL calls the team "Bruins" and the MLB "Boston Red Sox". */
function sameTeam(espn: { name: string; abbr: string }, names: string[], abbrs: string[]): boolean {
  const name = espn.name.toLowerCase();
  if (abbrs.some((abbr) => same(abbr, espn.abbr))) return true;
  return names.some((candidate) => {
    const part = candidate.toLowerCase();
    return !!part && (name === part || name.endsWith(` ${part}`) || part.endsWith(` ${name}`));
  });
}

async function getJson(url: string, signal?: AbortSignal): Promise<Json | null> {
  try {
    const response = await safeFetch(url, { signal, headers: { Accept: "application/json" } });
    if (!response.ok) return null;
    return (await response.json()) as Json;
  } catch {
    return null;
  }
}

/* ------------------------------- NHL ------------------------------- */

export function findNhlGameId(schedule: Json | null, game: GameRef): number | null {
  for (const week of rows(schedule?.gameWeek)) {
    for (const entry of rows(week.games)) {
      const home = entry.homeTeam ?? {};
      const away = entry.awayTeam ?? {};
      const homeNames = [str(home.commonName?.default), str(home.placeName?.default)];
      const awayNames = [str(away.commonName?.default), str(away.placeName?.default)];
      if (
        sameTeam(game.home, [homeNames[0]], [str(home.abbrev)]) &&
        sameTeam(game.away, [awayNames[0]], [str(away.abbrev)]) &&
        typeof entry.id === "number"
      )
        return entry.id;
    }
  }
  return null;
}

const NHL_KEPT = new Set([
  "goal",
  "penalty",
  "shot-on-goal",
  "missed-shot",
  "blocked-shot",
  "hit",
  "takeaway",
  "giveaway",
]);

function titleCase(value: string): string {
  return value
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .trim();
}

export function parseNhlPlays(data: Json | null): LeaguePlay[] {
  if (!data) return [];
  const home = Number(data.homeTeam?.id);
  const away = Number(data.awayTeam?.id);
  const names = new Map<number, string>();
  for (const spot of rows(data.rosterSpots)) {
    const last = str(spot.lastName?.default);
    if (typeof spot.playerId === "number" && last) names.set(spot.playerId, last);
  }
  const who = (id: unknown) => (typeof id === "number" ? (names.get(id) ?? "") : "");
  const out: LeaguePlay[] = [];
  for (const play of rows(data.plays)) {
    const kind = str(play.typeDescKey);
    if (!NHL_KEPT.has(kind)) continue;
    const d: Json = play.details ?? {};
    const owner = Number(d.eventOwnerTeamId);
    const side: LeagueSide | null = owner === home ? "home" : owner === away ? "away" : null;
    const shot = str(d.shotType);
    let text = "";
    let key = false;
    if (kind === "goal") {
      key = true;
      const assists = [who(d.assist1PlayerId), who(d.assist2PlayerId)].filter(Boolean);
      text = `Goal: ${who(d.scoringPlayerId) || "Unknown"}${shot ? ` (${shot})` : ""}${
        assists.length ? `, assists ${assists.join(" and ")}` : ", unassisted"
      } (${num(d.awayScore) ?? "?"}-${num(d.homeScore) ?? "?"})`;
    } else if (kind === "penalty") {
      key = true;
      const minutes = num(d.duration);
      text = `Penalty: ${who(d.committedByPlayerId) || "Bench"} ${titleCase(str(d.descKey))}${
        minutes ? `, ${minutes} min` : ""
      }`;
    } else if (kind === "shot-on-goal") {
      text = `Shot on goal: ${who(d.shootingPlayerId)}${shot ? ` (${shot})` : ""}`;
    } else if (kind === "missed-shot") {
      text = `Shot missed: ${who(d.shootingPlayerId)}${shot ? ` (${shot})` : ""}`;
    } else if (kind === "blocked-shot") {
      text = `Shot blocked: ${who(d.shootingPlayerId)}${who(d.blockingPlayerId) ? ` by ${who(d.blockingPlayerId)}` : ""}`;
    } else if (kind === "hit") {
      text = `Hit: ${who(d.hittingPlayerId)} on ${who(d.hitteePlayerId)}`;
    } else {
      text = `${titleCase(kind)}: ${who(d.playerId)}`;
    }
    const period = play.periodDescriptor ?? {};
    const label =
      period.periodType === "OT"
        ? "OT"
        : period.periodType === "SO"
          ? "SO"
          : `P${num(period.number) ?? "?"}`;
    out.push({
      id: `${play.eventId ?? out.length}`,
      time: `${label} ${str(play.timeInPeriod)}`.trim(),
      text: text.replace(/\s+/g, " ").replace(/:\s*$/, ""),
      side,
      key,
    });
  }
  return out.reverse().slice(0, 400);
}

async function loadNhl(game: GameRef, signal?: AbortSignal): Promise<LeagueFeed | null> {
  const date = dateFor(game);
  if (!date) return null;
  const schedule = await getJson(`https://api-web.nhle.com/v1/schedule/${date}`, signal);
  const id = findNhlGameId(schedule, game);
  if (!id) return null;
  const plays = parseNhlPlays(await getJson(`https://api-web.nhle.com/v1/gamecenter/${id}/play-by-play`, signal));
  return plays.length ? { league: "NHL", plays, atBats: [], mix: [] } : null;
}

/* ------------------------------- MLB ------------------------------- */

export function findMlbGamePk(schedule: Json | null, game: GameRef): number | null {
  let best: { pk: number; gap: number } | null = null;
  for (const day of rows(schedule?.dates)) {
    for (const entry of rows(day.games)) {
      const home = entry.teams?.home?.team ?? {};
      const away = entry.teams?.away?.team ?? {};
      if (
        !sameTeam(game.home, [str(home.name), str(home.teamName)], [str(home.abbreviation)]) ||
        !sameTeam(game.away, [str(away.name), str(away.teamName)], [str(away.abbreviation)]) ||
        typeof entry.gamePk !== "number"
      )
        continue;
      const when = Date.parse(str(entry.gameDate));
      const gap = game.startMs > 0 && Number.isFinite(when) ? Math.abs(when - game.startMs) : 0;
      if (!best || gap < best.gap) best = { pk: entry.gamePk, gap };
    }
  }
  return best?.pk ?? null;
}

export function parseMlbFeed(data: Json | null): {
  plays: LeaguePlay[];
  atBats: AtBat[];
  mix: PitchMixRow[];
} {
  const empty = { plays: [], atBats: [], mix: [] };
  if (!data) return empty;
  const all = rows(data.liveData?.plays?.allPlays);
  if (!all.length) return empty;
  const plays: LeaguePlay[] = [];
  const atBats: AtBat[] = [];
  const stats = new Map<string, { pitcher: string; type: string; speeds: number[]; count: number }>();
  for (const play of all) {
    const about: Json = play.about ?? {};
    const inning = `${about.isTopInning ? "Top" : "Bot"} ${num(about.inning) ?? "?"}`;
    const batter = str(play.matchup?.batter?.fullName);
    const pitcher = str(play.matchup?.pitcher?.fullName);
    const pitcherId = num(play.matchup?.pitcher?.id);
    const index = num(about.atBatIndex) ?? atBats.length;
    const result = str(play.result?.description);
    if (result) {
      plays.push({
        id: `ab-${index}`,
        time: inning,
        text: result,
        side: about.isTopInning ? "away" : "home",
        key: about.isScoringPlay === true,
      });
    }
    const pitches: PitchRow[] = [];
    for (const event of rows(play.playEvents)) {
      if (event.isPitch !== true) continue;
      const details: Json = event.details ?? {};
      const data: Json = event.pitchData ?? {};
      const type = str(details.type?.description) || "Pitch";
      const speed = num(data.startSpeed);
      const row: PitchRow = {
        id: str(event.playId) || `p-${index}-${event.index}`,
        atBat: index,
        inning,
        batter,
        pitcher,
        pitcherId,
        number: num(event.pitchNumber) ?? pitches.length + 1,
        type,
        call: str(details.call?.description) || str(details.description),
        speed,
        px: num(data.coordinates?.pX),
        pz: num(data.coordinates?.pZ),
        zoneTop: num(data.strikeZoneTop),
        zoneBottom: num(data.strikeZoneBottom),
        kind: details.isInPlay ? "play" : details.isStrike ? "strike" : "ball",
        count: `${num(event.count?.balls) ?? 0}-${num(event.count?.strikes) ?? 0}`,
      };
      pitches.push(row);
      if (speed !== null && pitcher) {
        const key = `${pitcher}|${type}`;
        const entry = stats.get(key) ?? { pitcher, type, speeds: [], count: 0 };
        entry.speeds.push(speed);
        entry.count += 1;
        stats.set(key, entry);
      }
    }
    if (pitches.length)
      atBats.push({ index, label: `${batter} vs ${pitcher}, ${inning}`, result: str(play.result?.event), pitches });
  }
  const mix = [...stats.values()]
    .map((entry) => ({
      pitcher: entry.pitcher,
      type: entry.type,
      count: entry.count,
      avg: entry.speeds.reduce((sum, value) => sum + value, 0) / entry.speeds.length,
      max: Math.max(...entry.speeds),
    }))
    .sort((a, b) => a.pitcher.localeCompare(b.pitcher) || b.count - a.count);
  return { plays: plays.reverse().slice(0, 400), atBats: atBats.reverse().slice(0, 40), mix };
}

async function loadMlb(game: GameRef, signal?: AbortSignal): Promise<LeagueFeed | null> {
  const date = dateFor(game);
  if (!date) return null;
  const schedule = await getJson(
    `https://statsapi.mlb.com/api/v1/schedule?sportId=1&date=${date}`,
    signal,
  );
  const pk = findMlbGamePk(schedule, game);
  if (!pk) return null;
  const parsed = parseMlbFeed(await getJson(`https://statsapi.mlb.com/api/v1.1/game/${pk}/feed/live`, signal));
  return parsed.plays.length || parsed.atBats.length ? { league: "MLB", ...parsed } : null;
}

/** Null for any other league, before the game starts, or when anything goes wrong. */
export async function loadLeagueFeed(game: GameRef, signal?: AbortSignal): Promise<LeagueFeed | null> {
  if (game.state === "pre") return null;
  try {
    const league = game.league.toUpperCase();
    if (league === "NHL") return await loadNhl(game, signal);
    if (league === "MLB") return await loadMlb(game, signal);
  } catch {
    /* The feeds are unofficial: ESPN's page stays as it is. */
  }
  return null;
}
