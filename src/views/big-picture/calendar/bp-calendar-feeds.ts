import { monthRangeISO, type CalendarItem } from "@/lib/calendar-core";
import { listLocalCw } from "@/lib/local-cw";
import { manualWatchedLibraryItems } from "@/lib/manual-watched";
import { readLocalEntries } from "@/lib/watchlist";
import type { BpCalendarSource, BpMonth } from "./bp-calendar-days";
import type { FeedReport } from "./bp-calendar-store";

/** Who is asking: a change to any of these makes every loaded month wrong. */
export type BpCalendarAccounts = {
  profile: string;
  authKey: string | null;
  tmdbKey: string;
  region: string;
  trakt: boolean;
  simkl: boolean;
};

/** Feeds that can answer with the accounts and keys at hand. */
export function activeSources(accounts: BpCalendarAccounts): BpCalendarSource[] {
  return [
    ...(accounts.tmdbKey ? (["releases"] as const) : []),
    "library",
    ...(accounts.trakt ? (["trakt"] as const) : []),
    "anticipated",
    ...(accounts.simkl ? (["simkl"] as const) : []),
  ];
}

/** Feeds offered as chips: Releases always, so the room can say what a TMDB key adds. */
export function chipSources(accounts: BpCalendarAccounts): BpCalendarSource[] {
  const active = activeSources(accounts);
  return active.includes("releases") ? active : ["releases", ...active];
}

export function followedLocally(): string[] {
  return [
    ...readLocalEntries().map((entry) => entry.id),
    ...listLocalCw().map((entry) => entry.id),
    ...manualWatchedLibraryItems().map((item) => item._id),
  ].sort();
}

export async function fetchFeed(
  source: BpCalendarSource,
  accounts: BpCalendarAccounts,
  { year, month }: BpMonth,
  report: FeedReport,
): Promise<CalendarItem[]> {
  const saved = { tmdbKey: accounts.tmdbKey, onProgress: report.items, onCount: report.count };
  if (source === "library") {
    const { fetchLibraryCalendar } = await import("@/lib/calendar-library");
    return fetchLibraryCalendar(accounts.authKey ?? "", year, month, {
      ...saved,
      includeTrakt: accounts.trakt,
    });
  }
  if (source === "releases") {
    const { fetchCalendarRange } = await import("@/lib/calendar");
    const { start, end } = monthRangeISO(year, month);
    return fetchCalendarRange(accounts.tmdbKey, start, end, accounts.region);
  }
  const feeds = await import("@/lib/calendar-sources");
  if (source === "trakt") return feeds.fetchTraktCalendar(year, month);
  if (source === "simkl") return feeds.fetchSimklCalendar(year, month, saved);
  return feeds.fetchAnticipatedCalendar(year, month);
}
