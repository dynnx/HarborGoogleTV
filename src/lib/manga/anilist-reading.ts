import type { AnilistListGroup } from "@/lib/anilist/types";
import type { MangaProgressEntry } from "@/lib/manga-progress";
import { toListing, type MangaListing } from "./directory";
import { continueReading, linkedListing } from "./reading-links";
import { mangaTitleKey } from "./title";

// The Continue reading row: places in Harbor, with what AniList says is being read.

export type AnilistReading = {
  listing: MangaListing;
  /** Chapters read, by AniList's count. */
  progress: number;
  /** Milliseconds. */
  updatedAt: number;
};

export type ReadingItem =
  | { kind: "local"; entry: MangaProgressEntry }
  | { kind: "anilist"; reading: AnilistReading };

/** What AniList lists as being read that still has a chapter to go. */
export function anilistReading(groups: AnilistListGroup[]): AnilistReading[] {
  return groups
    .filter((group) => group.status === "CURRENT" || group.status === "REPEATING")
    .flatMap((group) => group.entries)
    .filter(({ progress, media }) => !media.chapters || progress < media.chapters)
    .map((entry) => ({
      listing: toListing(entry.media),
      progress: entry.progress,
      updatedAt: (entry.updatedAt ?? 0) * 1000,
    }));
}

/** One card a series, newest first. Under both, the place that is further along wins. */
export function mergeReading(
  progress: MangaProgressEntry[],
  anilist: AnilistReading[],
  hidden: Readonly<Record<string, number>> = {},
): ReadingItem[] {
  let local = continueReading(progress);
  const cards: Array<{ at: number; item: ReadingItem }> = [];
  for (const reading of anilist) {
    const { listing } = reading;
    const names = new Set([listing.title, ...listing.altTitles].map(mangaTitleKey).filter(Boolean));
    const here = local.find(({ entry }) => {
      const link = linkedListing(entry.id);
      return link?.id ? link.id === listing.id : names.has(mangaTitleKey(entry.title));
    });
    if (here && reading.progress <= (Number(here.entry.chapterNumber) || 0)) continue;
    if (hidden[listing.id] === reading.progress) continue;
    if (here) local = local.filter((one) => one !== here);
    cards.push({ at: reading.updatedAt, item: { kind: "anilist", reading } });
  }
  for (const { entry } of local)
    if (entry.titleStatus !== "completed" && entry.chapterId)
      cards.push({ at: entry.updatedAt, item: { kind: "local", entry } });
  return cards.sort((a, b) => b.at - a.at).map((card) => card.item);
}

const HIDDEN_KEY = "harbor.manga.anilist-hidden.v1.";

export function hiddenReading(pid: string): Record<string, number> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY + pid) || "{}");
    return raw && typeof raw === "object" ? (raw as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** Keeps a title off the row until AniList moves it on. */
export function hideReading(pid: string, { listing, progress }: AnilistReading): void {
  try {
    localStorage.setItem(
      HIDDEN_KEY + pid,
      JSON.stringify({ ...hiddenReading(pid), [listing.id]: progress }),
    );
  } catch {
    /* it is back next time */
  }
}
