import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fetchMangaListCollection, readCachedMangaCollection } from "@/lib/anilist/manga-lists";
import { useAnilist } from "@/lib/anilist/provider";
import type { AnilistListGroup } from "@/lib/anilist/types";
import { getUiLanguage } from "@/lib/i18n";
import {
  browseManga,
  MANGA_SHELVES,
  recommendedListings,
  toListing,
  type MangaFilter,
  type MangaListing,
} from "@/lib/manga/directory";
import {
  ensureMangaSources,
  hasAnyMangaSource,
  listMangaSources,
  mangaSourcesState,
  subscribeMangaSources,
  type MangaSource,
} from "@/lib/manga/sources";
import { getBpMangaPrefs } from "./bp-manga-prefs";

const RETRY_MS = [0, 4_000, 15_000];
const MAX_PAGES = 12;

/** The language chapters are read in. */
export function bpMangaLanguage(): string {
  return getBpMangaPrefs().language || getUiLanguage().split("-")[0].toLowerCase();
}

// What the room shows outlives it, so Back from a title lands on the same grid
// with the same card under the ring.
type Shelf = { filter: MangaFilter; items: MangaListing[]; page: number; hasMore: boolean };
const room: { shelf: string; shelves: Map<string, Shelf> } = {
  shelf: MANGA_SHELVES[0].id,
  shelves: new Map(),
};

const LAST_KEY = "harbor.bp.manga.last.v1";

function lastList(): MangaListing[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LAST_KEY) || "[]");
    return Array.isArray(raw) ? (raw as MangaListing[]) : [];
  } catch {
    return [];
  }
}

function keepList(items: MangaListing[]): void {
  try {
    localStorage.setItem(
      LAST_KEY,
      JSON.stringify(
        items.slice(0, 24).map((m) => ({
          ...m,
          synopsis: m.synopsis?.slice(0, 320),
          altTitles: m.altTitles.slice(0, 6),
        })),
      ),
    );
  } catch {
    /* only speeds up the next start */
  }
}

export type BpMangaBrowse = {
  shelf: string;
  filter: MangaFilter;
  items: MangaListing[];
  loading: boolean;
  failed: boolean;
  hasMore: boolean;
  pick: (id: string, filter: MangaFilter) => void;
  more: () => void;
  retry: () => void;
};

export function useBpMangaBrowse(): BpMangaBrowse {
  const [shelf, setShelf] = useState(room.shelf);
  const [, redraw] = useState(0);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  const busy = useRef(false);
  const alive = useRef(true);

  let current = room.shelves.get(shelf);
  if (!current) {
    const filter = MANGA_SHELVES.find((s) => s.id === shelf)?.filter ?? MANGA_SHELVES[0].filter;
    current = { filter, items: [], page: 0, hasMore: true };
    room.shelves.set(shelf, current);
  }

  const load = useCallback(async (id: string) => {
    const target = room.shelves.get(id);
    if (!target || busy.current || !target.hasMore) return;
    busy.current = true;
    setState("loading");
    let done = false;
    for (const wait of RETRY_MS) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      if (!alive.current || room.shelf !== id) break;
      try {
        const next = await browseManga(target.filter, target.page + 1);
        const seen = new Set(target.items.map((m) => m.key));
        target.items = [...target.items, ...next.items.filter((m) => !seen.has(m.key))];
        target.page += 1;
        target.hasMore = next.hasMore && target.page < MAX_PAGES;
        if (id === MANGA_SHELVES[0].id && target.page === 1) keepList(target.items);
        done = true;
        break;
      } catch {
        /* AniList limits how often it answers; the next wait is longer */
      }
    }
    busy.current = false;
    if (!alive.current) return;
    if (room.shelf !== id) {
      void load(room.shelf);
      return;
    }
    setState(done ? "idle" : "failed");
    redraw((n) => n + 1);
  }, []);

  useEffect(() => {
    alive.current = true;
    if (!room.shelves.get(shelf)?.page) void load(shelf);
    return () => {
      alive.current = false;
      busy.current = false;
    };
  }, [shelf, load]);

  const stale = current.page === 0 && shelf === MANGA_SHELVES[0].id ? lastList() : [];
  return {
    shelf,
    filter: current.filter,
    items: current.items.length > 0 ? current.items : stale,
    loading: state === "loading",
    failed: state === "failed",
    hasMore: current.hasMore && current.page > 0,
    pick: (id, filter) => {
      if (id === "custom") {
        room.shelves.set(id, { filter, items: [], page: 0, hasMore: true });
      }
      room.shelf = id;
      setShelf(id);
      setState("idle");
      if (id === "custom" || !room.shelves.get(id)?.page) void load(id);
      redraw((n) => n + 1);
    },
    more: () => void load(shelf),
    retry: () => void load(shelf),
  };
}

export function useBpMangaSourceList(): {
  sources: MangaSource[];
  any: boolean;
  ready: boolean;
} {
  const [, redraw] = useState(0);
  useEffect(() => {
    const off = subscribeMangaSources(() => redraw((n) => n + 1));
    void ensureMangaSources().then(() => redraw((n) => n + 1));
    return off;
  }, []);
  return {
    sources: listMangaSources().filter((s) => s.id !== "all"),
    any: hasAnyMangaSource(),
    ready: mangaSourcesState() !== "loading",
  };
}

/** The reader's AniList: what is being read and what is planned. */
export function useBpMangaLists(): { reading: MangaListing[]; planned: MangaListing[] } {
  const { isConnected, session } = useAnilist();
  const userId = isConnected ? session?.userId : undefined;
  const [groups, setGroups] = useState<AnilistListGroup[]>(() =>
    userId ? (readCachedMangaCollection(userId) ?? []) : [],
  );
  useEffect(() => {
    if (!userId) {
      setGroups([]);
      return;
    }
    let stopped = false;
    setGroups(readCachedMangaCollection(userId) ?? []);
    fetchMangaListCollection(userId)
      .then((next) => {
        if (!stopped) setGroups(next);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [userId]);
  const of = (status: string) =>
    groups
      .filter((g) => g.status === status)
      .flatMap((g) => g.entries)
      .map((entry) => toListing(entry.media));
  return { reading: of("CURRENT"), planned: of("PLANNING") };
}

const picked = new Map<string, MangaListing[]>();

/** Titles AniList's readers recommend after the ones read here. */
export function useBpMangaPicks(readIds: number[], known: Set<string>): MangaListing[] {
  const ids = readIds.slice(0, 3);
  const key = ids.join(",");
  const [items, setItems] = useState<MangaListing[]>(() => picked.get(key) ?? []);
  useEffect(() => {
    const hit = picked.get(key);
    if (hit || !key) {
      setItems(hit ?? []);
      return;
    }
    let stopped = false;
    void (async () => {
      const lanes: MangaListing[][] = [];
      for (const id of key.split(",")) {
        lanes.push(await recommendedListings(Number(id)).catch(() => []));
      }
      const seen = new Set<string>();
      const mixed: MangaListing[] = [];
      for (let i = 0; i < 18; i += 1) {
        for (const lane of lanes) {
          const one = lane[i];
          if (one && !seen.has(one.key)) {
            seen.add(one.key);
            mixed.push(one);
          }
        }
      }
      if (mixed.length > 0) picked.set(key, mixed);
      if (!stopped) setItems(mixed);
    })();
    return () => {
      stopped = true;
    };
  }, [key]);
  return items.filter((m) => !known.has(m.key)).slice(0, 20);
}

// The title under the ring, for the room's header. A store rather than state in
// the room: every step of the ring would otherwise render every card.
let focused: MangaListing | null = null;
let timer = 0;
const watchers = new Set<() => void>();

export function focusBpManga(listing: MangaListing): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(
    () => {
      if (focused?.key === listing.key) return;
      focused = listing;
      for (const fn of watchers) fn();
    },
    focused ? 140 : 0,
  );
}

export function useFocusedBpManga(): MangaListing | null {
  return useSyncExternalStore(
    (fn) => {
      watchers.add(fn);
      return () => watchers.delete(fn);
    },
    () => focused,
  );
}
