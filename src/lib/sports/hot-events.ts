import type { SportsGame } from "./espn-types";
import { eventCards } from "./hub-cache";
import { hubLeague } from "./hub-data";

export type HotEvent = {
  game: SportsGame;
  reason: string;
  icon: string;
  score: number;
  group: string;
  /** One of the followed teams is playing. */
  mine: boolean;
};

const localDay = (ms: number) => {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

/** Calendar-only events retain their published day, independent of the viewer's timezone. */
export function hotEventCalendarParts(game: SportsGame, locale: string) {
  const date = new Date(game.dateOnly ? `${game.dateOnly}T12:00:00Z` : game.startMs);
  return {
    dateTime: game.dateOnly || date.toISOString(),
    day: game.dateOnly ? date.getUTCDate() : date.getDate(),
    month: date.toLocaleDateString(locale, {
      month: "short",
      ...(game.dateOnly ? { timeZone: "UTC" } : {}),
    }),
  };
}

const ESPORTS_TAGS = new Set(["DOTA2", "CS2", "CSGO", "LOL", "VALORANT", "RLCS", "R6", "OWCS", "CDL"]);
const FINALS =
  /\b(?:grand final|finals|championship|world cup|super bowl)\b|(?:^|\s)final(?:\s|$)/i;

export const hotEventGroup = (league: string) =>
  ESPORTS_TAGS.has(league) ? "esports" : hubLeague(league)?.group || "other";

/**
 * What is coming up in someone's own sports: their teams first, then the big events of what they
 * picked. Pass only games from their picks. `narrowed` marks games in a league where they follow a
 * team; there the other teams' games only appear when a title is on the line.
 */
export function hotEvents(
  games: SportsGame[],
  now: number,
  follows: (game: SportsGame) => boolean = () => false,
  narrowed: (game: SportsGame) => boolean = () => false,
): HotEvent[] {
  const candidates = eventCards(
    games.filter(
      (game) =>
        Number.isFinite(game.startMs) &&
        game.state !== "post" &&
        (game.state === "in"
          ? game.savedAt === undefined && game.startMs > now - 86400000
          : game.dateOnly
            ? game.dateOnly >= localDay(now)
            : game.startMs >= now) &&
        game.startMs < now + 30 * 86400000,
    ),
  )
    .flatMap((game) => {
      const group = hotEventGroup(game.league);
      // Esports leagues are often named "… Championship Series", so only the stage counts there.
      const title =
        group === "esports"
          ? `${game.context?.round || ""} ${game.detail}`
          : `${game.context?.name || ""} ${game.context?.round || ""} ${game.detail}`;
      const mine = follows(game);
      const decider = !!game.context?.major || FINALS.test(title);
      if (!mine && !decider && narrowed(game)) return [];
      let reason = "From your sports",
        icon = "trophy",
        score = 10;
      if (decider) {
        reason = "Championship stage";
        icon = "trophy";
        score += 55;
      } else if (game.league === "UFC" && /^UFC\s+\d+\b/i.test(title)) {
        reason = "Numbered UFC event";
        icon = "combat";
        score += 48;
      } else if (game.league === "F1") {
        reason = "Grand Prix weekend";
        icon = "motorsport";
        score += 42;
      } else if (["boxing", "combat"].includes(group)) {
        reason = "Fight night";
        icon = "boxing";
        score += 30;
      }
      if (mine) {
        score += 100;
        if (reason === "From your sports") {
          reason = "Your team";
          icon = "crown";
        }
      }
      if (game.state === "in") {
        score += 28;
        reason = "Live now";
      }
      const days = Math.max(0, (game.startMs - now) / 86400000);
      score += Math.max(0, 14 - days);
      return [{ game, reason, icon, score, group, mine }];
    })
    .sort(
      (a, b) =>
        b.score - a.score || a.game.startMs - b.game.startMs || a.game.id.localeCompare(b.game.id),
    );
  // A full slate in one league must not crowd every other sport off the page.
  const counts = new Map<string, number>();
  return candidates
    .filter((item) => {
      if (item.mine) return true;
      const count = counts.get(item.group) || 0;
      counts.set(item.group, count + 1);
      return count < 6;
    })
    .slice(0, 24);
}
