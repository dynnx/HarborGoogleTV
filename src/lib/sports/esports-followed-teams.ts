import { durableSetItem } from "@/lib/durable-store";
import type { EsportsGameId, EsportsMatch } from "./esports-feeds";

// The esports teams you follow. Feeds name a team by their own ids, so a game and a name identify it.

export type FollowedEsportsTeam = { game: EsportsGameId; id: string; name: string; logo: string };
type TeamRef = { game: string; name: string };

const KEY = "harbor.sports.esports-teams.v1";
const GAMES = new Set<string>([
  "dota2",
  "cs2",
  "valorant",
  "lol",
  "rocketleague",
  "r6",
  "overwatch",
  "cod",
]);
const MAX_TEAMS = 100;
const subscribers = new Set<() => void>();
let cacheJson: string | null = null;
let cache: FollowedEsportsTeam[] = [];

/** "Team Liquid", "Liquid" and "LIQUID Esports" are one team. */
export function esportsTeamKey(name: string): string {
  const words = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (words.length > 1 && words[0] === "team") words.shift();
  if (words.length > 1 && /^(?:esports?|gaming)$/.test(words[words.length - 1])) words.pop();
  return words.join("") || name.trim().toLowerCase();
}

export const sameEsportsTeam = (a: TeamRef, b: TeamRef): boolean =>
  a.game === b.game && esportsTeamKey(a.name) === esportsTeamKey(b.name);

export function parseFollowedTeams(raw: string | null): FollowedEsportsTeam[] {
  let value: unknown;
  try {
    value = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (team) => !!team && GAMES.has(team.game) && typeof team.name === "string" && team.name.trim(),
    )
    .slice(0, MAX_TEAMS)
    .map((team) => ({
      game: team.game,
      id: String(team.id ?? ""),
      name: team.name,
      logo: typeof team.logo === "string" ? team.logo : "",
    }));
}

export function readFollowedEsportsTeams(): FollowedEsportsTeam[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cache;
  }
  if (raw !== cacheJson) {
    cacheJson = raw;
    cache = parseFollowedTeams(raw);
  }
  return cache;
}

export function followsEsportsTeam(teams: FollowedEsportsTeam[], team: TeamRef): boolean {
  return teams.some((item) => sameEsportsTeam(item, team));
}

export function followsEsportsMatch(teams: FollowedEsportsTeam[], match: EsportsMatch): boolean {
  return match.teams.some((side) =>
    followsEsportsTeam(teams, { game: match.game, name: side.name }),
  );
}

/** The list with a team added, or taken out when it is already there. */
export function withEsportsTeamToggled(
  teams: FollowedEsportsTeam[],
  team: FollowedEsportsTeam,
): FollowedEsportsTeam[] {
  return followsEsportsTeam(teams, team)
    ? teams.filter((item) => !sameEsportsTeam(item, team))
    : [...teams, team].slice(-MAX_TEAMS);
}

export function writeFollowedEsportsTeams(teams: FollowedEsportsTeam[]): void {
  durableSetItem(KEY, JSON.stringify(teams.slice(-MAX_TEAMS)));
  subscribers.forEach((notify) => notify());
}

export function toggleFollowedEsportsTeam(team: FollowedEsportsTeam): void {
  writeFollowedEsportsTeams(withEsportsTeamToggled(readFollowedEsportsTeams(), team));
}

export function subscribeFollowedEsportsTeams(notify: () => void): () => void {
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
  };
}
