import {
  chapterGroupKey,
  chapterIdForms,
  chapterSourceIdFromId,
  resolveReaderChapters,
} from "./chapter-identity";
import type { MangaChapter } from "./model";
import {
  listMangaProgress,
  recordMangaChaptersRead,
  updateMangaTitleProgress,
  type MangaProgressEntry,
} from "../manga-progress";

export function readThroughPlan(chapters: MangaChapter[], target: MangaChapter) {
  const pool = chapters.filter(
    (c) =>
      c.language === target.language &&
      chapterSourceIdFromId(c.id) === chapterSourceIdFromId(target.id),
  );
  if (!pool.some((c) => c.id === target.id)) return undefined;
  const order = resolveReaderChapters(pool);
  const index = order.findIndex((c) => chapterGroupKey(c) === chapterGroupKey(target));
  if (index < 0) return undefined;
  const groups = new Set(order.slice(0, index + 1).map(chapterGroupKey));
  const ids = pool.filter((c) => groups.has(chapterGroupKey(c))).map((c) => c.id);
  return { ids, pool, next: order[index + 1] };
}

export function markMangaReadThrough(
  pid: string,
  manga: Pick<MangaProgressEntry, "id" | "title" | "cover" | "sourceId">,
  chapters: MangaChapter[],
  target: MangaChapter,
  label: (chapter: MangaChapter) => string,
): boolean {
  const plan = readThroughPlan(chapters, target);
  if (!plan || !manga.id || !manga.title) return false;
  const previous = listMangaProgress(pid).find((e) => e.id === manga.id);
  const preserve =
    previous &&
    (previous.titleStatus === "completed" ||
      (!!previous.chapterId &&
        !chapterIdForms(manga.id, previous.chapterId).some((id) => plan.ids.includes(id))));
  if (!recordMangaChaptersRead(pid, manga.id, plan.ids)) return false;
  if (preserve) return true;
  // Match the ordinary reader: next unread chapter becomes Up Next. When
  // there is no next chapter, the details page determines the title status.
  moveOn(pid, manga, target, plan.next, label);
  return true;
}

/**
 * Marks one chapter read by hand. Was it the one being read, the next one is up. Like
 * every mark made by hand this stays here: only reading tells AniList, MAL or a server.
 */
export function markMangaChapterRead(
  pid: string,
  manga: Pick<MangaProgressEntry, "id" | "title" | "cover" | "sourceId">,
  chapters: MangaChapter[],
  target: MangaChapter,
  label: (chapter: MangaChapter) => string,
): boolean {
  if (!recordMangaChaptersRead(pid, manga.id, [target.id])) return false;
  const place = listMangaProgress(pid).find((e) => e.id === manga.id);
  if (!manga.title || !place?.chapterId) return true;
  if (!chapterIdForms(manga.id, target.id).includes(place.chapterId)) return true;
  if (place.completed || place.titleStatus === "completed") return true;
  moveOn(pid, manga, target, readThroughPlan(chapters, target)?.next, label);
  return true;
}

function moveOn(
  pid: string,
  manga: Pick<MangaProgressEntry, "id" | "title" | "cover" | "sourceId">,
  target: MangaChapter,
  next: MangaChapter | undefined,
  label: (chapter: MangaChapter) => string,
): void {
  updateMangaTitleProgress(pid, {
    ...manga,
    chapterId: (next ?? target).id,
    chapterNumber: (next ?? target).chapter,
    chapterLabel: label(next ?? target),
    page: next ? 0 : Math.max(0, target.pages),
    totalPages: next ? 0 : Math.max(0, target.pages),
    completed: !next,
    upNext: !!next,
    updatedAt: Date.now(),
  });
}
