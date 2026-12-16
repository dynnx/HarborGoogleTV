import type { SportsGame } from "./espn-types";
import { gameKey } from "./hub-cache";
import type { SportsReminder } from "./reminder-state";

// "Remind me of every game": one notification on this computer shortly before a followed team plays.

export const TEAM_REMINDER_LEAD_MS = 10 * 60_000;
const KEY = "harbor.sports.team-reminders.v1";
const KEEP_MS = 2 * 86_400_000;

/** When each reminder already shown was due to start, by game. */
export type SentReminders = Record<string, number>;

export function readSentReminders(now = Date.now()): SentReminders {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([, start]) => typeof start === "number" && start > now - KEEP_MS,
      ),
    );
  } catch {
    return {};
  }
}

export function writeSentReminders(sent: SentReminders): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(sent));
  } catch {
    /* Without storage the reminder still shows; it may show again after a restart. */
  }
}

/**
 * Games starting within ten minutes that have not been announced. A game moved by an hour or more is
 * announced again, and one with its own reminder on this computer keeps the time chosen there.
 */
export function dueTeamGames(
  games: SportsGame[],
  sent: SentReminders,
  reminders: Pick<SportsReminder, "id" | "channels">[],
  idOf: (game: SportsGame) => string,
  now: number,
): SportsGame[] {
  const seen = new Set<string>();
  return games.filter((game) => {
    const key = gameKey(game);
    if (seen.has(key) || game.state !== "pre" || game.dateOnly !== undefined) return false;
    seen.add(key);
    if (!(game.startMs - TEAM_REMINDER_LEAD_MS <= now && now < game.startMs)) return false;
    if (key in sent && Math.abs(sent[key] - game.startMs) < 3_600_000) return false;
    return !reminders.some(
      (reminder) => reminder.id === idOf(game) && reminder.channels.includes("desktop"),
    );
  });
}
