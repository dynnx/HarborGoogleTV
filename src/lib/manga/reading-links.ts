import { setItemWithRecovery } from "@/lib/storage-recovery";
import type { MangaProgressEntry } from "@/lib/manga-progress";
import type { MangaListing } from "./directory";
import { mangaTitleKey } from "./title";

// Which catalogue entry a source's copy of a title belongs to. One title read in
// two sources is one series: its newest reading place wins, wherever it was.
const KEY = "harbor.manga.listings.v1";
const CAP = 400;

type Links = Record<string, MangaListing>;

function read(): Links {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Links) : {};
  } catch {
    return {};
  }
}

export function linkListing(mangaId: string, listing: MangaListing): void {
  const links = read();
  if (links[mangaId]?.key === listing.key) return;
  // Synopses are long and come back with the listing; the card needs none.
  const { synopsis: _synopsis, ...card } = listing;
  const entries = Object.entries(links).filter(([id]) => id !== mangaId);
  entries.push([mangaId, { ...card, altTitles: card.altTitles.slice(0, 6) }]);
  try {
    setItemWithRecovery(KEY, JSON.stringify(Object.fromEntries(entries.slice(-CAP))));
  } catch {
    /* a card that can't be linked still opens by its title */
  }
}

export function linkedListing(mangaId: string): MangaListing | null {
  return read()[mangaId] ?? null;
}

export function linkedListings(): Readonly<Record<string, MangaListing>> {
  return read();
}

/** The ids sources know a series by, newest first. */
export function linkedIds(listingKey: string): string[] {
  return Object.entries(read())
    .filter(([, listing]) => listing.key === listingKey)
    .map(([id]) => id)
    .reverse();
}

/** The reader's places in one series, newest first, from every source it was read in. */
export function placesFor(
  listing: MangaListing,
  progress: MangaProgressEntry[],
): MangaProgressEntry[] {
  const links = read();
  const keys = new Set([listing.title, ...listing.altTitles].map(mangaTitleKey).filter(Boolean));
  return progress
    .filter((entry) => {
      const link = links[entry.id];
      if (link) return link.key === listing.key;
      return listing.key === `s:${entry.id}` || keys.has(mangaTitleKey(entry.title));
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** One card per series for the Continue reading row, newest first. */
export function continueReading(
  progress: MangaProgressEntry[],
): Array<{ entry: MangaProgressEntry; listing: MangaListing }> {
  const links = read();
  const seen = new Set<string>();
  return [...progress]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .flatMap((entry) => {
      const listing = links[entry.id] ?? {
        key: `s:${entry.id}`,
        id: 0,
        title: entry.title,
        altTitles: [],
        cover: entry.cover,
        genres: [],
      };
      const key = links[entry.id] ? listing.key : mangaTitleKey(entry.title) || listing.key;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ entry, listing: { ...listing, cover: listing.cover ?? entry.cover } }];
    });
}
