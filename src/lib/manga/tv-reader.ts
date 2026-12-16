import type { MangaProgressEntry } from "@/lib/manga-progress";
import type { MangaChapter } from "./model";
import type { TitleMode } from "./reading-prefs";

export type ReaderMode = "paged" | "double" | "strip";
export type PageSize = { w: number; h: number };

export const READER_MODES: ReaderMode[] = ["paged", "double", "strip"];

/** Big Picture has one kind of strip and one of two pages; the desktop has more. */
export function tvMode(mode: TitleMode): ReaderMode {
  if (mode === "long-h" || mode === "strip") return "strip";
  return mode === "paged" ? "paged" : "double";
}

/** The next press of the layout button. Undefined hands the choice back to Harbor. */
export function nextPick(
  picked: ReaderMode | undefined,
  automatic: ReaderMode,
): ReaderMode | undefined {
  if (picked === automatic) return undefined;
  const at = READER_MODES.indexOf(picked ?? automatic);
  return READER_MODES[(at + 1) % READER_MODES.length];
}

/** Webtoons come as tall slices, so a chapter of them reads as one long strip. */
export function looksLikeStrip(sizes: PageSize[]): boolean {
  if (sizes.length < 3) return false;
  return sizes.filter(({ w, h }) => h > w * 2.2).length * 2 > sizes.length;
}

/** Korean and Chinese comics scroll down; the rest turn pages. */
export function defaultMode(country: string | undefined): ReaderMode {
  return country === "KR" || country === "CN" || country === "TW" ? "strip" : "paged";
}

/** Only Japanese comics read right to left. An unknown origin is most likely one. */
export function readsRightToLeft(country: string | undefined): boolean {
  return country === undefined || country === "JP";
}

/** Which pages are on screen together. A spread drawn as one wide page stands alone. */
export function spreadsOf(
  total: number,
  wide: (page: number) => boolean,
  singleCover: boolean,
): number[][] {
  const out: number[][] = [];
  let page = 0;
  while (page < total) {
    const alone = (page === 0 && singleCover) || wide(page) || page + 1 >= total || wide(page + 1);
    out.push(alone ? [page] : [page, page + 1]);
    page += alone ? 1 : 2;
  }
  return out;
}

export type ReadingStart = {
  index: number;
  /** 0-based page in the copy it was read in. */
  page: number;
  /** How many pages that copy had, 0 to start at the top. */
  total: number;
};

/** Where to go on reading: the saved chapter, or the one after it once finished. */
export function startFrom(
  chapters: MangaChapter[],
  place: MangaProgressEntry | undefined,
): ReadingStart {
  const top = { index: 0, page: 0, total: 0 };
  if (!place) return top;
  let index = chapters.findIndex((c) => c.id === place.chapterId);
  if (index < 0 && place.chapterNumber != null) {
    index = chapters.findIndex(
      (c) => c.chapter != null && Number(c.chapter) === Number(place.chapterNumber),
    );
  }
  if (index < 0) {
    // This source skips that chapter: the next one it has is where reading goes on.
    const at = Number(place.chapterNumber);
    const later = chapters.findIndex((c) => c.chapter != null && Number(c.chapter) > at);
    return Number.isFinite(at) && place.chapterNumber != null && later >= 0
      ? { index: later, page: 0, total: 0 }
      : top;
  }
  if (place.completed) {
    return { index: Math.min(index + 1, chapters.length - 1), page: 0, total: 0 };
  }
  return { index, page: Math.max(0, place.page - 1), total: place.totalPages };
}

export function chapterName(chapter: Pick<MangaChapter, "chapter" | "title">): {
  number: string | null;
  title: string | null;
} {
  const title = chapter.title?.trim() || null;
  const number = chapter.chapter?.trim() || null;
  // Sources often repeat the number as the title.
  const repeats =
    !!title &&
    !!number &&
    new RegExp(
      `^(chapter|ch\\.?|episode|ep\\.?)?\\s*${number.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
      "i",
    ).test(title);
  return { number, title: repeats ? null : title };
}
