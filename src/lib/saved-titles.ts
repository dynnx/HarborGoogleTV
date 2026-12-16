import type { DownloadItem } from "@/lib/download/downloads-store";
import type { MangaDownloadGroup } from "@/lib/manga-downloads";
import type { MangaChapter } from "@/lib/manga/model";

/** A film, show or manga with everything of it that is saved on this device. */
export type SavedTitle = {
  key: string;
  kind: "video" | "manga";
  /** The catalogue id a video or manga goes by. */
  id: string;
  title: string;
  poster?: string;
  parts: Array<{ id: string; label: string; watchAs?: { season: number; episode: number } }>;
};

export function savedVideos(items: readonly DownloadItem[]): SavedTitle[] {
  const titles = new Map<string, DownloadItem[]>();
  const newestFirst = items
    .filter((item) => item.status === "done" && item.kind !== "ebook")
    .sort((a, b) => b.startedAt - a.startedAt);
  for (const item of newestFirst) {
    const held = titles.get(item.metaId);
    // The same episode saved twice is one part: the newer copy.
    if (held?.some((one) => one.season === item.season && one.episode === item.episode)) continue;
    titles.set(item.metaId, [...(held ?? []), item]);
  }
  return [...titles].map(([id, parts]) => ({
    key: `v:${id}`,
    kind: "video",
    id,
    title: parts[0].title,
    poster: parts.find((part) => part.poster)?.poster ?? undefined,
    parts: parts
      .sort((a, b) => (a.season ?? 0) - (b.season ?? 0) || (a.episode ?? 0) - (b.episode ?? 0))
      .map((part) => ({
        id: part.id,
        label: part.subtitle ?? part.title,
        watchAs:
          part.season != null && part.episode != null
            ? { season: part.season, episode: part.episode }
            : undefined,
      })),
  }));
}

/** Chapters as the reader takes them. One still downloading can't be read yet. */
export function savedChapters(group: MangaDownloadGroup): MangaChapter[] {
  return group.chapters
    .filter((chapter) => !chapter.rec || chapter.rec.status === "done")
    .map((chapter) => ({
      id: chapter.chapterId,
      chapter: chapter.chapterRaw === undefined ? null : chapter.chapterRaw,
      pages: chapter.pages,
      language: "en",
    }));
}

export function savedManga(groups: readonly MangaDownloadGroup[]): SavedTitle[] {
  return groups.flatMap((group) => {
    const readable = new Set(savedChapters(group).map((chapter) => chapter.id));
    if (readable.size === 0) return [];
    return [
      {
        key: `m:${group.key}`,
        kind: "manga" as const,
        id: group.key,
        title: group.title,
        poster: group.cover,
        parts: group.chapters
          .filter((chapter) => readable.has(chapter.chapterId))
          .map((chapter) => ({ id: chapter.chapterId, label: chapter.label })),
      },
    ];
  });
}

/** Where reading goes on among the saved chapters: the one being read, else the first one after it. */
export function savedPlace(
  chapters: readonly MangaChapter[],
  place: { chapterId: string; chapterNumber: string | null; completed?: boolean } | undefined,
): number {
  if (!place) return 0;
  const at = place.chapterNumber ? Number(place.chapterNumber) : NaN;
  const here = chapters.findIndex((chapter) => chapter.id === place.chapterId);
  if (here >= 0 && !place.completed) return here;
  const next = chapters.findIndex((chapter) =>
    chapter.chapter === null || Number.isNaN(at) ? false : Number(chapter.chapter) > at,
  );
  return next >= 0 ? next : Math.max(0, here);
}
