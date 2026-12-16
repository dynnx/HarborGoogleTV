import { SITE_BASE } from "./espn-leagues";
import { hubLeague, sportsJson } from "./hub-data";
import { parseInjury, type MatchInjury } from "./match-extras";
import type { TeamIdentity } from "./team-profile";

// Injuries and news of one team, asked for only when their tab is opened.

export type TeamArticle = {
  id: string;
  headline: string;
  summary: string;
  image: string;
  url: string;
  published: number;
};

/** The league's ESPN path, when this team and its id come from ESPN. */
export function espnTeamPath(team: TeamIdentity): string | null {
  const path = hubLeague(team.league)?.path ?? "";
  const espn = !team.source || team.source === "espn";
  return espn && path.includes("/") && /^\d+$/.test(team.id) ? path : null;
}

export function parseTeamInjuries(data: any, team: { id: string; name: string }): MatchInjury[] {
  const entries: any[] = Array.isArray(data?.injuries) ? data.injuries : [];
  const entry = entries.find(
    (row) => String(row?.id) === team.id || (!!team.name && row?.displayName === team.name),
  );
  const list: any[] = Array.isArray(entry?.injuries) ? entry.injuries : [];
  return list.flatMap((row) => parseInjury(row) ?? []);
}

export function parseTeamNews(data: any): TeamArticle[] {
  const articles: any[] = Array.isArray(data?.articles) ? data.articles : [];
  return articles.flatMap((article) => {
    const url = String(article?.links?.web?.href ?? "");
    // "Media" items are clips without a story behind them.
    if (!article?.headline || article.type === "Media" || !url.startsWith("https://")) return [];
    return [
      {
        id: String(article.id ?? url),
        headline: String(article.headline),
        summary: String(article.description ?? ""),
        image: String(article.images?.[0]?.url ?? ""),
        url,
        published: Date.parse(article.published) || 0,
      },
    ];
  });
}

export async function fetchTeamInjuries(
  team: TeamIdentity,
  signal: AbortSignal,
): Promise<MatchInjury[]> {
  const path = espnTeamPath(team);
  if (!path) return [];
  return parseTeamInjuries(await sportsJson(`${SITE_BASE}/${path}/injuries`, signal), team);
}

export async function fetchTeamNews(
  team: TeamIdentity,
  signal: AbortSignal,
): Promise<TeamArticle[]> {
  const path = espnTeamPath(team);
  if (!path) return [];
  return parseTeamNews(
    await sportsJson(`${SITE_BASE}/${path}/news?team=${team.id}&limit=12`, signal),
  );
}
