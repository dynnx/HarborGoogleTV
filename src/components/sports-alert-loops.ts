import { useEffect } from "react";
import { t } from "@/lib/i18n";
import { useSettings } from "@/lib/settings";
import { hasDesktopNotifyPermission, sendDesktopNotification } from "@/lib/calendar";
import type { SportsGame } from "@/lib/sports/espn-types";
import { involvesTeam, readFavourites } from "@/lib/sports/favourites";
import { followsEsportsMatch, readFollowedEsportsTeams } from "@/lib/sports/esports-followed-teams";
import { reminderId, readSportsReminders } from "@/lib/sports/reminders";
import { dueTeamGames, readSentReminders, writeSentReminders } from "@/lib/sports/team-reminders";
import {
  fetchLiveChannels,
  liveAlertStep,
  readLiveAlerts,
  recordSeenLive,
} from "@/lib/sports/live-alerts";
import { gameKey } from "@/lib/sports/hub-cache";

const SCHEDULE_MS = 15 * 60_000;
const DUE_MS = 30_000;
const LIVE_MS = 2 * 60_000;

/** One window does the work when several are open. */
async function alone(name: string, run: () => Promise<void>): Promise<void> {
  if (navigator.locks)
    await navigator.locks.request(name, { ifAvailable: true }, (lock) =>
      lock ? run() : undefined,
    );
  else await run();
}

/** The coming games of every followed team, esports included. */
async function followedGames(leagues: string[], signal: AbortSignal): Promise<SportsGame[]> {
  const [{ fetchHubSlice, dayStamp, HUB_LEAGUES }, esports, { esportsSportsGame }] =
    await Promise.all([
      import("@/lib/sports/hub-data"),
      import("@/lib/sports/esports-feeds"),
      import("@/lib/sports/esports-sports-game"),
    ]);
  const { teams } = readFavourites();
  const groups = new Set(
    teams.map((team) => HUB_LEAGUES.find((def) => def.key === team.leagueKey)?.group),
  );
  // A club also plays in the cups and Europe, so its games are looked for in the picked soccer leagues.
  const keys = new Set([
    ...teams.map((team) => team.leagueKey),
    ...(groups.has("soccer")
      ? leagues.filter((key) => HUB_LEAGUES.find((def) => def.key === key)?.group === "soccer")
      : []),
  ]);
  const day = dayStamp(new Date());
  const followed = readFollowedEsportsTeams();
  const answers = await Promise.allSettled([
    ...[...keys].map((key) =>
      fetchHubSlice(`${key}@${day}@upcoming`, signal).then((games) =>
        games.filter((game) => teams.some((team) => involvesTeam(game, team))),
      ),
    ),
    ...[...new Set(followed.map((team) => team.game))].map((game) =>
      esports
        .fetchEsportsFeed(game, { signal })
        .then((feed) =>
          feed.matches
            .filter((match) => followsEsportsMatch(followed, match))
            .map(esportsSportsGame),
        ),
    ),
  ]);
  return answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
}

export function useTeamReminders(allowed: boolean): void {
  const { settings } = useSettings();
  const on = allowed && settings.sportsTeamReminders;
  const leagues = settings.sportsLeagues.join(",");
  useEffect(() => {
    if (!on) return;
    const controller = new AbortController();
    let games: SportsGame[] = [];
    let loadedAt = 0;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        if (Date.now() - loadedAt >= SCHEDULE_MS) {
          games = await followedGames(leagues.split(",").filter(Boolean), controller.signal);
          loadedAt = Date.now();
        }
        await alone("harbor-sports-team-reminders", async () => {
          const sent = readSentReminders();
          const due = dueTeamGames(games, sent, readSportsReminders(), reminderId, Date.now());
          if (!due.length || controller.signal.aborted || !(await hasDesktopNotifyPermission()))
            return;
          for (const game of due) {
            const shown = await sendDesktopNotification(
              `${game.away.name} · ${game.home.name}`,
              [startsIn(game.startMs), game.league].join(" · "),
            );
            if (shown) sent[gameKey(game)] = game.startMs;
          }
          writeSentReminders(sent);
        });
      } catch {
        /* The next tick tries again. */
      } finally {
        busy = false;
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), DUE_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [on, leagues]);
}

export function startsIn(startMs: number, now = Date.now()): string {
  const minutes = Math.ceil((startMs - now) / 60_000);
  return minutes > 0 ? t("Starts in {n} minutes", { n: minutes }) : t("Starting now");
}

/** Announces each followed Twitch channel once when it comes on air. */
export function useLiveAlerts(allowed: boolean): void {
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    let busy = false;
    const tick = async () => {
      if (busy || !readLiveAlerts().followed.length) return;
      busy = true;
      try {
        await alone("harbor-sports-live-alerts", async () => {
          const live = await fetchLiveChannels(
            readLiveAlerts().followed.map((item) => item.login),
            AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
          );
          if (controller.signal.aborted || !live.size) return;
          const { announce, seen } = liveAlertStep(readLiveAlerts(), live);
          if (announce.length && (await hasDesktopNotifyPermission()))
            for (const channel of announce)
              await sendDesktopNotification(
                t("{name} is live", { name: channel.name }),
                `twitch.tv/${channel.login}`,
              );
          recordSeenLive(seen);
        });
      } finally {
        busy = false;
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), LIVE_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [allowed]);
}
