import { SITE_BASE } from "./espn-leagues";
import { leagueOf } from "./favourites";
import { sportsJson } from "./hub-data";

/** Where a team stands: "1st in Atlantic Division" and "20-6". */
export type TeamSummaryLine = { standing: string; record: string };

export function parseTeamSummaryLine(data: unknown): TeamSummaryLine {
  const team = (data as { team?: Record<string, any> } | null)?.team ?? {};
  const items = Array.isArray(team.record?.items) ? team.record.items : [];
  const total = items.find((item: any) => item?.type === "total") ?? items[0];
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return { standing: text(team.standingSummary), record: text(total?.summary) };
}

const TTL = 10 * 60_000;
const cache = new Map<string, { at: number; value: TeamSummaryLine }>();

export async function fetchTeamSummaryLine(
  leagueKey: string,
  teamId: string,
  signal: AbortSignal,
): Promise<TeamSummaryLine | null> {
  const league = leagueOf(leagueKey);
  if (!league?.path.includes("/") || !teamId) return null;
  const key = `${leagueKey}:${teamId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const data = await sportsJson(
    `${SITE_BASE}/${league.path}/teams/${encodeURIComponent(teamId)}`,
    signal,
  );
  const value = parseTeamSummaryLine(data);
  cache.set(key, { at: Date.now(), value });
  return value;
}
