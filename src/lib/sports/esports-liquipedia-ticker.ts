import type { EsportsMatch, EsportsTeam, LiquipediaFeedGame } from "./esports-feeds";
import { LIQUIPEDIA_WIKI, liquipediaHtml } from "./esports-liquipedia";

const PAGE = "Liquipedia:Matches";
const TTL = 15 * 60_000;

const text = (node: Element | null | undefined) =>
  (node?.textContent ?? "").replace(/\s+/g, " ").trim();

/** The match cards of a wiki's matches page. Text only: the pictures are not ours to show. */
export function parseLiquipediaTicker(
  html: string,
  game: LiquipediaFeedGame,
  now = Date.now(),
): EsportsMatch[] {
  const page = new DOMParser().parseFromString(html, "text/html");
  return [...page.querySelectorAll(".match-ticker-card[data-match-timestamp]")].flatMap((card) => {
    const startMs = Number(card.getAttribute("data-match-timestamp")) * 1000;
    const sides = [...card.querySelectorAll(".match-ticker-card__opponent")];
    const event = card.querySelector(".match-ticker-card-tournament-name a");
    if (!(startMs > 0) || sides.length !== 2 || !event) return [];
    const over = !!card.querySelector('[data-finished="finished"]');
    const state = over ? "recent" : startMs <= now ? "live" : "upcoming";
    const teams = sides.map((side): EsportsTeam => {
      const name = text(side.querySelector(".team-name"));
      const score = text(side.querySelector(".match-ticker-card__opponent-score"));
      return {
        id: name,
        name,
        code: text(side.querySelector(".team-shortname")) || undefined,
        score: state !== "upcoming" && /^\d+$/.test(score) ? Number(score) : undefined,
        winner: over ? side.classList.contains("winner") : undefined,
      };
    }) as [EsportsTeam, EsportsTeam];
    if (teams.some((team) => !team.name)) return [];
    const header = text(card.querySelector(".match-ticker-card__header > div")).split(" - ");
    const bestOf = Number(/^Bo(\d+)$/.exec(header.at(-1) ?? "")?.[1]) || undefined;
    const path = event.getAttribute("href") ?? "";
    return [
      {
        id: `${startMs / 1000}-${teams[0].name}-${teams[1].name}`,
        game,
        state,
        startMs,
        event: {
          id: path.split("#")[0],
          name: text(event),
          stage: (bestOf ? header.slice(0, -1) : header).join(" · ") || undefined,
        },
        teams,
        bestOf,
        streams: [],
        sourceUrl: path.startsWith("/")
          ? `https://liquipedia.net${path}`
          : `https://liquipedia.net/${LIQUIPEDIA_WIKI[game]}/${PAGE}`,
      } satisfies EsportsMatch,
    ];
  });
}

export async function liquipediaMatches(game: LiquipediaFeedGame): Promise<EsportsMatch[]> {
  const page = await liquipediaHtml(LIQUIPEDIA_WIKI[game], PAGE, TTL);
  const matches = parseLiquipediaTicker(page.text, game);
  // An old copy cannot vouch for "live" any more.
  return page.stale ? matches.filter((match) => match.state !== "live") : matches;
}
