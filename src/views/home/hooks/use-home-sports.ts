import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useSettings } from "@/lib/settings";
import {
  getSportsConsentServerSnapshot,
  getSportsConsentSnapshot,
  subscribeSportsConsent,
} from "@/lib/sports/consent";
import { useSportsEnabled } from "@/lib/sports/enabled";
import { useFavourites } from "@/lib/sports/favourites";
import { homeSportsPicks, pickHomeGames } from "@/lib/sports/home-games";
import { shownSportsLeagues } from "@/lib/sports/personalization";
import { mergeSlices } from "@/lib/sports/hub-cache";
import { dayStamp, HUB_LEAGUES } from "@/lib/sports/hub-data";
import { useTabLocked } from "@/lib/parental";
import { useSportsHub } from "@/views/sports/use-hub";

const MINUTE = 60_000;

/** Whether Home may show sports at all: allowed, reachable, and something was picked. */
export function useHomeSportsWanted(): boolean {
  const { settings } = useSettings();
  const fav = useFavourites();
  const enabled = useSportsEnabled();
  const locked = useTabLocked("sports");
  const consent = useSyncExternalStore(
    subscribeSportsConsent,
    getSportsConsentSnapshot,
    getSportsConsentServerSnapshot,
  );
  return (
    enabled &&
    !locked &&
    consent.status === "accepted" &&
    fav.teams.length + fav.leagues.length + settings.sportsLeagues.length > 0
  );
}

/** Live and coming games of the picked teams and sports, for the Home row. */
export function useHomeSports(active: boolean) {
  const { settings } = useSettings();
  const fav = useFavourites();
  const leagues = useMemo(
    () =>
      shownSportsLeagues([...fav.leagues, ...settings.sportsLeagues], settings.sportsMainSports),
    [fav.leagues, settings.sportsLeagues, settings.sportsMainSports],
  );
  const picks = useMemo(
    () => homeSportsPicks(fav, leagues, settings.sportsOnlyMyTeams),
    [fav, leagues, settings.sportsOnlyMyTeams],
  );
  const tags = useMemo(() => {
    const own = new Set(settings.sportsOnlyMyTeams && fav.teams.length > 0 ? [] : leagues);
    return new Set(HUB_LEAGUES.filter((league) => own.has(league.key)).map((league) => league.tag));
  }, [fav.teams, leagues, settings.sportsOnlyMyTeams]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, [active]);
  const today = dayStamp(new Date(now));
  const board = useSportsHub(picks.leagues, today, active, 0, "day");
  const coming = useSportsHub(picks.leagues, today, active, 0, "upcoming");
  const games = useMemo(
    () =>
      pickHomeGames(
        mergeSlices([
          { at: 1, games: coming.games },
          { at: 2, games: board.games },
        ]),
        picks.teams,
        tags,
        now,
      ),
    [board.games, coming.games, picks.teams, tags, now],
  );
  return {
    games,
    loading: games.length === 0 && board.pending + coming.pending > 0,
  };
}
