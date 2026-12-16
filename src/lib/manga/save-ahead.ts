import { isTauri } from "@tauri-apps/api/core";
import { isAndroidTv } from "@/lib/platform";
import { setItemWithRecovery } from "@/lib/storage-recovery";
import { getMangaReadingPrefs } from "./reading-prefs";
import type { MangaChapter } from "./model";

// Chapters read to the end whose download goes once the reader is closed.
const SPENT_KEY = "harbor.manga.spent.v1";
const SPENT_CAP = 200;

export type SpentChapter = { pid: string; mangaId: string; chapterId: string };

/** The next unread chapters after the finished one. `chapters` is in reading order. */
export function chaptersToSave(
  chapters: MangaChapter[],
  finishedId: string,
  count: number,
  isRead: (id: string) => boolean,
): MangaChapter[] {
  const at = chapters.findIndex((c) => c.id === finishedId);
  if (at < 0 || count <= 0) return [];
  return chapters
    .slice(at + 1)
    .filter((c) => !c.serverRead && !isRead(c.id))
    .slice(0, count);
}

export function spentChapters(): SpentChapter[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SPENT_KEY) || "[]");
    return Array.isArray(raw)
      ? raw.filter((one) => one && typeof one.chapterId === "string" && one.mangaId && one.pid)
      : [];
  } catch {
    return [];
  }
}

function keepSpent(list: SpentChapter[]): void {
  try {
    if (list.length === 0) localStorage.removeItem(SPENT_KEY);
    else setItemWithRecovery(SPENT_KEY, JSON.stringify(list.slice(-SPENT_CAP)));
  } catch {
    /* the download simply stays */
  }
}

// One at a time, so finishing chapters quickly doesn't start a crowd of downloads.
let queue: Promise<void> = Promise.resolve();

/** A chapter was read to the end: fetch what comes next and let go of what is done. */
export function afterChapterFinished(
  pid: string,
  manga: { id: string; title: string; cover?: string },
  chapters: MangaChapter[],
  finishedId: string,
): void {
  const { saveAhead, deleteRead } = getMangaReadingPrefs();
  // A TV stick has no room to spare, and nowhere to look after downloads.
  if (!isTauri() || isAndroidTv() || (!saveAhead && !deleteRead)) return;
  queue = queue
    .then(async () => {
      const [downloads, progress, { mangaContextSource }, sources] = await Promise.all([
        import("@/lib/manga-downloads"),
        import("@/lib/manga-progress"),
        import("@/lib/manga-context-actions"),
        import("./sources"),
      ]);
      if (deleteRead && downloads.mangaDownloadStatus(finishedId).status === "done") {
        const rest = spentChapters().filter((one) => one.chapterId !== finishedId);
        keepSpent([...rest, { pid, mangaId: manga.id, chapterId: finishedId }]);
      }
      const read = new Set(progress.listReadMangaChapters(pid, manga.id));
      for (const chapter of chaptersToSave(chapters, finishedId, saveAhead, (id) => read.has(id))) {
        const source = mangaContextSource(
          chapter.id,
          sources.listMangaSources(),
          sources.activeMangaSourceId(),
        );
        // Comics from a folder are on this computer already.
        if (!source || source.kind === "local") continue;
        if (downloads.mangaDownloadStatus(chapter.id).status !== "idle") continue;
        await downloads.downloadChapter(manga.id, chapter.id, {
          title: manga.title,
          cover: manga.cover,
          chapter: chapter.chapter,
        });
      }
    })
    .catch((error) => console.warn("[manga] could not save ahead", error));
}

/** With the reader closed. A chapter marked unread in the meantime is kept. */
export async function sweepReadDownloads(): Promise<void> {
  const spent = spentChapters();
  if (spent.length === 0) return;
  keepSpent([]);
  if (!getMangaReadingPrefs().deleteRead) return;
  const [downloads, progress] = await Promise.all([
    import("@/lib/manga-downloads"),
    import("@/lib/manga-progress"),
  ]);
  for (const { pid, mangaId, chapterId } of spent)
    if (progress.listReadMangaChapters(pid, mangaId).includes(chapterId))
      downloads.deleteMangaDownload(chapterId);
}
