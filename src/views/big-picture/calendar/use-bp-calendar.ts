import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth";
import { getBigPictureState, subscribeBigPicture } from "@/lib/big-picture";
import { todayLocalISO, type CalendarFilter } from "@/lib/calendar-core";
import { subscribeLocalCw } from "@/lib/local-cw";
import { subscribeManualWatched } from "@/lib/manual-watched";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";
import { useSimkl } from "@/lib/simkl/provider";
import { useTrakt } from "@/lib/trakt/provider";
import { subscribeWatchlist } from "@/lib/watchlist";
import { forgetBpPosition, forgetBpRowPosition } from "../bp-restore";
import {
  addDays,
  filterEntries,
  mergeFeeds,
  monthOf,
  sameMonth,
  sortEntries,
  type BpCalendarEntry,
  type BpCalendarScope,
  type BpCalendarSource,
  type BpMonth,
} from "./bp-calendar-days";
import {
  activeSources,
  chipSources,
  fetchFeed,
  followedLocally,
  type BpCalendarAccounts,
} from "./bp-calendar-feeds";
import { createCalendarStore, type FeedState } from "./bp-calendar-store";

export const ROUTE = "more-calendar";
export const GRID_ROW = "calendar-days";

type View = {
  month: BpMonth;
  scope: BpCalendarScope;
  media: CalendarFilter;
  /** The day whose list is open, and how far down the page the grid was. */
  day: string | null;
  scrollTop: number;
};

const freshView = (): View => ({
  month: monthOf(todayLocalISO()),
  scope: "all",
  media: "all",
  day: null,
  scrollTop: 0,
});

const store = createCalendarStore();
let saved: View | null = null;

// Opening a title keeps the room as it is for Back; leaving the room starts it over.
subscribeBigPicture(() => {
  if (!saved || getBigPictureState().stack.some((route) => route.kind === ROUTE)) return;
  saved = null;
  forgetBpPosition(ROUTE);
  forgetBpRowPosition(ROUTE, GRID_ROW);
});

export function useBpCalendarView() {
  const [view, setView] = useState<View>(() => (saved ??= freshView()));
  const change = useCallback((next: Partial<View>) => {
    saved = { ...(saved ?? freshView()), ...next };
    setView(saved);
  }, []);
  return { view, change };
}

function useToday(): string {
  const [today, setToday] = useState(todayLocalISO);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayLocalISO()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
}

const LIBRARY_SETTLE_MS = 2000;

function useFollowed(profile: string): string {
  const [followed, setFollowed] = useState(() => followedLocally().join());
  useEffect(() => {
    let timer = 0;
    setFollowed(followedLocally().join());
    // Library changes come in bursts.
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFollowed(followedLocally().join()), LIBRARY_SETTLE_MS);
    };
    const stops = [subscribeWatchlist(soon), subscribeLocalCw(soon), subscribeManualWatched(soon)];
    return () => {
      window.clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, [profile]);
  return followed;
}

export type BpFeedSummary = {
  entries: BpCalendarEntry[];
  loading: boolean;
  failed: BpCalendarSource[];
  titles: FeedState["titles"];
};

// Turning several months in a row asks for the one that is stayed on.
const MONTH_SETTLE_MS = 350;

export function useBpCalendar({ month, scope, media }: View) {
  const { authKey } = useAuth();
  const { settings } = useSettings();
  const { activeProfile } = useProfiles();
  const { isConnected: trakt } = useTrakt();
  const { isConnected: simkl } = useSimkl();
  const today = useToday();
  const profile = activeProfile?.id ?? "";
  const followed = useFollowed(profile);
  const { tmdbKey, region } = settings;
  const hideAnime = settings.hideContent.anime;

  const accounts = useMemo<BpCalendarAccounts>(
    () => ({ profile, authKey, tmdbKey, region, trakt, simkl }),
    [profile, authKey, tmdbKey, region, trakt, simkl],
  );
  const active = useMemo(() => activeSources(accounts), [accounts]);
  const chips = useMemo(() => chipSources(accounts), [accounts]);
  const version = useSyncExternalStore(store.subscribe, store.version);

  const load = useCallback(
    (wanted: BpMonth, retry = false) =>
      store.load(
        { owner: JSON.stringify(accounts), month: wanted, sources: active, followed, retry },
        (source, at, report) => fetchFeed(source, accounts, at, report),
      ),
    [accounts, active, followed],
  );

  const weekEnd = addDays(today, 6);
  const weekMonths = useMemo(() => {
    const first = monthOf(today);
    const last = monthOf(weekEnd);
    return sameMonth(first, last) ? [first] : [first, last];
  }, [today, weekEnd]);

  useEffect(() => {
    for (const one of weekMonths) load(one);
  }, [load, weekMonths]);

  useEffect(() => {
    const timer = window.setTimeout(() => load(month), MONTH_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [load, month]);

  const summary = useCallback(
    (at: BpMonth, which: BpCalendarScope): BpFeedSummary => {
      void version;
      const sources = which === "all" ? active : active.filter((source) => source === which);
      const feeds = sources.map((source) => store.feed(at, source));
      const lists = feeds.map((feed) => feed?.entries ?? []);
      return {
        entries: which === "all" ? mergeFeeds(lists) : sortEntries(lists.flat()),
        loading: feeds.some((feed) => !feed || feed.status === "loading"),
        failed: sources.filter((_, i) => feeds[i]?.status === "failed"),
        titles: feeds.find((feed) => feed?.status === "loading" && feed.titles)?.titles ?? null,
      };
    },
    [active, version],
  );

  const shown = useMemo(() => {
    const one = summary(month, scope);
    const all = filterEntries(one.entries, "all", hideAnime);
    return { ...one, all, entries: filterEntries(all, media, hideAnime) };
  }, [summary, month, scope, media, hideAnime]);

  const week = useMemo(() => {
    const feeds = weekMonths.map((one) => summary(one, "all"));
    const entries = feeds
      .flatMap((feed) => feed.entries)
      .filter((entry) => entry.releaseDate >= today && entry.releaseDate <= weekEnd);
    return {
      entries: filterEntries(entries, media, hideAnime),
      loading: feeds.some((feed) => feed.loading),
    };
  }, [summary, weekMonths, today, weekEnd, media, hideAnime]);

  const library = store.feed(month, "library");
  // The library feed counts the titles it looks up, so no count means it found none.
  const followsNothing = library?.status === "ready" && !library.titles && !trakt && !simkl;

  return {
    today,
    chips,
    shown,
    week,
    followsNothing,
    hasTmdb: !!tmdbKey,
    hideAnime,
    mondayFirst: settings.weekStartsMonday,
    retry: useCallback(() => load(month, true), [load, month]),
    /** Undefined while there is nothing to count: loading, not answered, or no key for it. */
    countOf: (which: BpCalendarScope): number | undefined => {
      const one = summary(month, which);
      const count = filterEntries(one.entries, media, hideAnime).length;
      const waiting =
        one.loading || one.failed.length > 0 || (which !== "all" && !active.includes(which));
      return waiting && count === 0 ? undefined : count;
    },
  };
}
