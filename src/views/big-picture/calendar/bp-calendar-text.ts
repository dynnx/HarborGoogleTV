import { addDays, entryText, type BpCalendarEntry, type BpCalendarScope } from "./bp-calendar-days";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

export const SCOPE_NAME: Record<BpCalendarScope, string> = {
  all: "All",
  releases: "Releases",
  library: "My Library",
  trakt: "My Trakt",
  anticipated: "Anticipated",
  simkl: "My Simkl",
};

function dateOf(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function longDay(iso: string, lang: string): string {
  return dateOf(iso).toLocaleDateString(lang, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function shortDay(iso: string, today: string, lang: string, t: Translate): string {
  if (iso === today) return t("Today");
  if (iso === addDays(today, 1)) return t("Tomorrow");
  return dateOf(iso).toLocaleDateString(lang, { weekday: "short", day: "numeric" });
}

export function airTime(entry: BpCalendarEntry, lang: string): string {
  if (!entry.releaseAtMs) return entry.releaseTime ?? "";
  return new Date(entry.releaseAtMs).toLocaleTimeString(lang, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function isAhead(entry: BpCalendarEntry, today: string, now: number): boolean {
  return entry.releaseAtMs ? entry.releaseAtMs > now : entry.releaseDate > today;
}

/** "S3 · E5 · The title" for an episode, "Premiere" for a new show, "Movie" for a film. */
export function episodeLine(entry: BpCalendarEntry, t: Translate): string {
  if (entry.type === "movie") return t("Movie");
  const { season, episode, episodeTitle } = entryText(entry);
  if (episode === null) return t("Premiere");
  return [`S${season}`, `E${episode}`, episodeTitle].filter(Boolean).join(" · ");
}

export function dayTotal(entries: BpCalendarEntry[], t: Translate): string {
  if (entries.length === 0) return t("No releases");
  const movies = entries.filter((entry) => entry.type === "movie").length;
  const episodes = entries.length - movies;
  return [
    movies > 0 && (movies === 1 ? t("1 movie") : t("{n} movies", { n: movies })),
    episodes > 0 && (episodes === 1 ? t("1 episode") : t("{n} episodes", { n: episodes })),
  ]
    .filter(Boolean)
    .join(" · ");
}
