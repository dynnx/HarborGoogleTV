import type { MangaChapter } from "@/lib/manga/model";
import { chapterName } from "@/lib/manga/tv-reader";

export function bpChapterLabel(
  chapter: Pick<MangaChapter, "chapter" | "title">,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  const { number, title } = chapterName(chapter);
  if (!number) return title ?? t("Chapter");
  return t("Chapter {n}", { n: number });
}
