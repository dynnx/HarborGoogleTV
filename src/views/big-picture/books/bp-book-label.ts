import type { EBookChapter } from "@/lib/ebook/providers";

export function bookChapterLabel(
  chapter: EBookChapter,
  index: number,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  return (
    // Gutenberg writes its first page as "Cover", with the marks.
    chapter.title?.trim().replace(/^"([^"]+)"$/, "$1") ||
    t("Chapter {n}", { n: chapter.chapter?.trim() || String(index + 1) })
  );
}
