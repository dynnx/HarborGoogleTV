import type { EBookChapter } from "@/lib/ebook/providers";

export function bookChapterLabel(
  chapter: EBookChapter,
  index: number,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  return (
    chapter.title?.trim() ||
    t("Chapter {n}", { n: chapter.chapter?.trim() || String(index + 1) })
  );
}
