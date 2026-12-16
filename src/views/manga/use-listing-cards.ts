import { useCallback, useMemo } from "react";
import { listingSummary } from "@/lib/manga/catalogue-title";
import { listingKeys, type MangaListing } from "@/lib/manga/directory";
import type { MangaSummary } from "@/lib/manga/model";
import { linkedListings } from "@/lib/manga/reading-links";
import { mangaTitleKey } from "@/lib/manga/title";
import { useMangaFavorites } from "@/lib/manga-favorites";

/** Catalogue titles as cards. A title already in the favorites keeps the id it has there. */
export function useListingCards(): (listing: MangaListing) => MangaSummary & { sourceId?: string } {
  const { items } = useMangaFavorites();
  const saved = useMemo(() => {
    const links = linkedListings();
    const ids = new Map<string, { id: string; sourceId?: string }>();
    for (const fav of items.values()) {
      const key = links[fav.id]?.key ?? mangaTitleKey(fav.title);
      if (key) ids.set(key, { id: fav.id, sourceId: fav.sourceId });
    }
    return ids;
  }, [items]);
  return useCallback(
    (listing) => {
      const fav = [listing.key, ...listingKeys(listing)].flatMap((key) => saved.get(key) ?? [])[0];
      return { ...listingSummary(listing), ...fav };
    },
    [saved],
  );
}
