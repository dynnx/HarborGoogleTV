import { useEffect, useMemo, useRef, useState } from "react";
import { isNuvioProviderActive } from "@/lib/active-profile-id";
import { isCorruptAnimeEntry } from "@/lib/anime-cw-repair";
import { useAuth } from "@/lib/auth";
import { useInstallFeatures, useInstallFeaturesReady } from "@/lib/features/install";
import { isRowHidden } from "@/lib/home-customization";
import type { MangaListing } from "@/lib/manga/directory";
import { continueReading } from "@/lib/manga/reading-links";
import {
  CONTINUE_READING_LIMIT,
  useMangaProgressList,
  type MangaProgressEntry,
} from "@/lib/manga-progress";
import type { NewEpisode } from "@/lib/new-episodes";
import { useParental } from "@/lib/parental";
import { useSettings } from "@/lib/settings";
import { libraryIfChanged, type LibraryItem } from "@/lib/stremio";
import type { HomeRow } from "@/views/home/home-types";
import { useEpisodeRows, useEpisodeRowsStore } from "@/views/home/hooks/use-episode-rows";
import { bpOwnRowSlots, safeHomeRows, type BpOwnRowKey } from "./bp-home-rows";

export type BpRead = { entry: MangaProgressEntry; listing: MangaListing };

/** A row of Harbor's own with its place on Home. Switched off or empty, it stays with nothing in it. */
export type BpOwnRow = {
  key: BpOwnRowKey;
  after: string | null;
  name?: string;
  reads: BpRead[];
  episodes: NewEpisode[];
};

const NO_LIBRARY: LibraryItem[] = [];
const NO_READS: BpRead[] = [];
const NO_EPISODES: NewEpisode[] = [];
const NO_ROWS: BpOwnRow[] = [];

/** The account's saved shows. Nuvio's and this TV's own lists reach the rows by other ways. */
function useStremioLibrary(enabled: boolean): LibraryItem[] {
  const { authKey } = useAuth();
  const [held, setHeld] = useState({ key: "", items: NO_LIBRARY });
  const key = enabled && authKey && !isNuvioProviderActive() ? authKey : "";
  useEffect(() => {
    if (!key) return;
    let alive = true;
    libraryIfChanged(key)
      .then((items) => {
        if (alive) setHeld({ key, items: items.filter((item) => !isCorruptAnimeEntry(item)) });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);
  return key && held.key === key ? held.items : NO_LIBRARY;
}

/**
 * The same list until something the rows read in it changes. Continue Watching builds its list
 * anew on every draw; passed as it is, each answer of the episode rows would ask for the next.
 */
function useSettledItems(items: LibraryItem[]): LibraryItem[] {
  const held = useRef({ mark: "", items });
  const mark = items
    .map(({ _id, type, name, state, upNext, waitingForAir }) =>
      [
        _id,
        type,
        name,
        state?.lastWatched,
        state?.video_id,
        state?.season,
        state?.episode,
        upNext,
        waitingForAir,
      ].join("|"),
    )
    .join("\n");
  if (held.current.mark !== mark) held.current = { mark, items };
  return held.current.items;
}

/** Whether this profile may see manga on this TV, by the same rules as the Manga page. */
export function useBpMangaAllowed(): boolean {
  const { settings } = useSettings();
  const features = useInstallFeatures();
  const ready = useInstallFeaturesReady();
  const { locked, hiddenTabs } = useParental();
  return settings.mangaEnabled && ready && features.manga && !(locked && hiddenTabs.manga);
}

/** Continue Reading, New Releases and Coming Up for Home, in the order and places saved for them. */
export function useBpOwnRows(
  enabled: boolean,
  cwItems: LibraryItem[],
  catalog: readonly HomeRow[],
): BpOwnRow[] {
  const { settings } = useSettings();
  const custom = useMemo(() => safeHomeRows(settings.homeRows), [settings.homeRows]);
  const wantsEpisodes =
    enabled && !(isRowHidden(custom, "new-episodes") && isRowHidden(custom, "coming-up"));
  const library = useStremioLibrary(wantsEpisodes);
  useEpisodeRows(library, useSettledItems(cwItems), wantsEpisodes);
  const { fresh, coming } = useEpisodeRowsStore();
  const progress = useMangaProgressList();
  const manga = useBpMangaAllowed() && enabled && !isRowHidden(custom, "home-manga");
  const reads = useMemo(
    () => (manga ? continueReading(progress).slice(0, CONTINUE_READING_LIMIT) : NO_READS),
    [manga, progress],
  );

  return useMemo(() => {
    if (!enabled) return NO_ROWS;
    const slots = bpOwnRowSlots(
      custom,
      catalog.map((row) => row.key),
    );
    return slots.map(({ key, after }) => {
      const on = !isRowHidden(custom, key);
      const episodes = key === "new-episodes" ? fresh : key === "coming-up" ? coming : NO_EPISODES;
      return {
        key,
        after,
        name: custom.renamed[key],
        reads: key === "home-manga" ? reads : NO_READS,
        episodes: on ? episodes : NO_EPISODES,
      };
    });
  }, [enabled, custom, catalog, reads, fresh, coming]);
}

export const bpOwnRowShown = (row: BpOwnRow): boolean =>
  row.reads.length > 0 || row.episodes.length > 0;
