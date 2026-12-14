import type { CalendarItem } from "@/lib/calendar-core";
import type { BpCalendarEntry, BpCalendarSource, BpMonth } from "./bp-calendar-days";

export type FeedReport = {
  items: (items: CalendarItem[]) => void;
  count: (done: number, total: number) => void;
};

export type FeedState = {
  entries: BpCalendarEntry[];
  status: "loading" | "ready" | "failed";
  /** Saved titles looked up, for the feeds that go through them one by one. */
  titles: { done: number; total: number } | null;
  at: number;
  /** What was followed when this was asked for. */
  followed: string;
};

type Fetch = (
  source: BpCalendarSource,
  month: BpMonth,
  report: FeedReport,
) => Promise<CalendarItem[]>;

const FRESH_MS = 30 * 60 * 1000;
// Without a word from a feed for this long it is treated as not answering.
const SILENCE_MS = 45 * 1000;
const MONTHS_KEPT = 8;

const keyOf = (month: BpMonth) => `${month.year}-${month.month}`;
const followedMatters = (source: BpCalendarSource) => source === "library";

/**
 * Loaded months, kept outside the page: opening a title unmounts the calendar, and
 * Back has to find the month as it was left.
 */
export function createCalendarStore(
  online: () => boolean = () => navigator.onLine !== false,
  now: () => number = Date.now,
) {
  const months = new Map<string, Map<BpCalendarSource, FeedState>>();
  const listeners = new Set<() => void>();
  let owner = "";
  let version = 0;

  const changed = () => {
    version += 1;
    for (const listener of listeners) listener();
  };

  const shelfOf = (month: BpMonth) => {
    const key = keyOf(month);
    const shelf = months.get(key) ?? new Map<BpCalendarSource, FeedState>();
    // Re-inserted, so the month looked at longest ago is first in line to go.
    months.delete(key);
    months.set(key, shelf);
    for (const old of months.keys()) {
      if (months.size <= MONTHS_KEPT) break;
      months.delete(old);
    }
    return shelf;
  };

  const loadFeed = (
    shelf: Map<BpCalendarSource, FeedState>,
    source: BpCalendarSource,
    month: BpMonth,
    followed: string,
    fetch: Fetch,
  ) => {
    let state: FeedState = {
      entries: shelf.get(source)?.entries ?? [],
      status: "loading",
      titles: null,
      at: now(),
      followed,
    };
    shelf.set(source, state);
    let silence: ReturnType<typeof setTimeout> | undefined;
    const put = (next: Partial<FeedState>) => {
      // A newer request for this feed, or another account, has taken its place.
      if (shelf.get(source) !== state) return clearTimeout(silence);
      state = { ...state, ...next };
      shelf.set(source, state);
      clearTimeout(silence);
      if (state.status === "loading") listen();
      changed();
    };
    const listen = () => {
      silence = setTimeout(() => put({ status: "failed" }), SILENCE_MS);
    };
    listen();
    const own = (items: CalendarItem[]) => items.map((item) => ({ ...item, source }));
    fetch(source, month, {
      items: (items) => put({ entries: own(items) }),
      count: (done, total) => put({ titles: { done, total } }),
    }).then(
      (items) =>
        // The feeds answer "nothing" when they cannot be reached.
        put({
          entries: own(items),
          status: items.length === 0 && !online() ? "failed" : "ready",
          at: now(),
        }),
      () => put({ status: "failed" }),
    );
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => version,
    feed(month: BpMonth, source: BpCalendarSource): FeedState | undefined {
      return months.get(keyOf(month))?.get(source);
    },
    load(
      request: {
        owner: string;
        month: BpMonth;
        sources: BpCalendarSource[];
        followed: string;
        retry?: boolean;
      },
      fetch: Fetch,
    ) {
      if (request.owner !== owner) {
        owner = request.owner;
        months.clear();
      }
      const shelf = shelfOf(request.month);
      for (const source of request.sources) {
        const known = shelf.get(source);
        const outdated = followedMatters(source) && known?.followed !== request.followed;
        const usable =
          known?.status === "loading" ||
          (known?.status === "ready" && now() - known.at < FRESH_MS) ||
          (known?.status === "failed" && !request.retry);
        if (known && usable && !outdated) continue;
        loadFeed(shelf, source, request.month, request.followed, fetch);
      }
      changed();
    },
  };
}
