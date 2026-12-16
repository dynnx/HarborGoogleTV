import { useSyncExternalStore } from "react";
import type { MangaListing } from "@/lib/manga/directory";

export { mangaReadingLanguage as bpMangaLanguage } from "@/lib/manga/reading-prefs";
export {
  useAnilistMangaLists as useBpMangaLists,
  useMangaBrowse as useBpMangaBrowse,
  useMangaPicks as useBpMangaPicks,
  useMangaSourceList as useBpMangaSourceList,
} from "@/lib/manga/use-manga-catalogue";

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
