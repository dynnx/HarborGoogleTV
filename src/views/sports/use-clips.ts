import { useEffect, useState } from "react";
import { useSettings } from "@/lib/settings";
import { clipsFromScoreboard, orderClips, type SportsClip } from "@/lib/sports/clips";
import { SITE_BASE } from "@/lib/sports/espn-leagues";
import type { FavouriteTeam } from "@/lib/sports/favourites";
import { addDays, dayStamp, HUB_LEAGUES, sportsJson } from "@/lib/sports/hub-data";

const TTL = 10 * 60_000;
const MAX_LEAGUES = 6;
const cache = new Map<string, { at: number; clips: SportsClip[] }>();

/** Highlights of the last days, from the scoreboards of the leagues the viewer picked. */
export function useSportsClips(
  leagueKeys: readonly string[],
  teams: readonly FavouriteTeam[],
  onlyMine: boolean,
  active: boolean,
  refresh: number,
): SportsClip[] {
  const { settings } = useSettings();
  const region = settings.region || "US";
  const followed = new Set(teams.map((team) => team.leagueKey));
  const leagues = HUB_LEAGUES.filter(
    (league) =>
      league.path.includes("/") &&
      !["combat", "tennis"].includes(league.group) &&
      (followed.has(league.key) || (!onlyMine && leagueKeys.includes(league.key))),
  )
    .sort((a, b) => Number(followed.has(b.key)) - Number(followed.has(a.key)))
    .slice(0, MAX_LEAGUES);
  const key = [
    region,
    onlyMine,
    ...leagues.map((league) => league.key),
    ...teams.map((team) => `${team.leagueKey}:${team.id}`),
  ].join("|");
  const [found, setFound] = useState<{ key: string; clips: SportsClip[] }>(() => ({
    key,
    clips: cache.get(key)?.clips ?? [],
  }));
  useEffect(() => {
    if (!active || !leagues.length) return;
    const hit = cache.get(key);
    if (hit) setFound({ key, clips: hit.clips });
    if (hit && Date.now() - hit.at < TTL) return;
    const controller = new AbortController();
    const today = dayStamp(new Date());
    void Promise.allSettled(
      leagues.flatMap((league) =>
        // A followed team may not have played since the day before yesterday.
        (followed.has(league.key) ? [0, -1, -2] : [0, -1]).map((offset) =>
          sportsJson(
            `${SITE_BASE}/${league.path}/scoreboard?dates=${addDays(today, offset)}`,
            controller.signal,
          ).then((data) => clipsFromScoreboard(data, league, teams, { region })),
        ),
      ),
    ).then((results) => {
      if (controller.signal.aborted) return;
      const answered = results.filter((result) => result.status === "fulfilled");
      if (!answered.length) return;
      const clips = orderClips(
        answered.flatMap((result) => result.value),
        onlyMine,
      );
      cache.set(key, { at: Date.now(), clips });
      setFound({ key, clips });
    });
    return () => controller.abort();
  }, [key, active, refresh]);
  return found.key === key ? found.clips : [];
}
