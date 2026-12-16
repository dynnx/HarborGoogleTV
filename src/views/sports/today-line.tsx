import { useMemo } from "react";
import { useT, useUiLanguage } from "@/lib/i18n";
import type { SportsGame } from "@/lib/sports/espn-types";
import { useFavourites } from "@/lib/sports/favourites";
import { pickHomeGames } from "@/lib/sports/home-games";

const NO_TAGS: ReadonlySet<string> = new Set();

/** One line about today: how many games are on, and when the person's own team plays next. */
export function SportsTodayLine({ games }: { games: SportsGame[] }) {
  const t = useT();
  const locale = useUiLanguage();
  const { teams } = useFavourites();
  const line = useMemo(() => {
    const now = new Date();
    const today = games.filter(
      (game) => new Date(game.startMs).toDateString() === now.toDateString(),
    );
    const live = games.filter((game) => game.state === "in" && game.savedAt === undefined).length;
    const later = today.filter((game) => game.state === "pre" && game.startMs > now.getTime());
    const own = pickHomeGames(games, teams, NO_TAGS, now.getTime()).find(
      (game) => game.state === "pre" && game.startMs > now.getTime(),
    );
    const at = own && new Date(own.startMs);
    return [
      live > 0 && t("{n} live now", { n: live }),
      later.length > 0 && t("{n} more today", { n: later.length }),
      own &&
        at &&
        t("Next for you: {away} at {home}, {when}", {
          away: own.away.name,
          home: own.home.name,
          when: at.toLocaleString(locale, {
            ...(at.toDateString() === now.toDateString() ? {} : { weekday: "short" }),
            ...(own.dateOnly ? {} : { hour: "numeric", minute: "2-digit" }),
          }),
        }),
    ]
      .filter(Boolean)
      .join(" · ");
  }, [games, teams, t, locale]);
  return line ? <p className="sh-today">{line}</p> : null;
}
