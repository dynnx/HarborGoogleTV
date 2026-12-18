import { t } from "@/lib/i18n";
import type { MangaChapter } from "@/lib/manga/types";

/**
 * Some series start again at chapter 1 in every volume. The screens treat two chapters with the same
 * number as copies of one another, so those get their volume in the name instead of a bare number.
 * The volume comes last, because the reader orders nameless parts by the last number in the name.
 */
export function separateVolumes(chapters: MangaChapter[]): MangaChapter[] {
  const seen = new Set<string>();
  const restarts = chapters.some((chapter) => {
    if (chapter.chapter == null) return false;
    const number = String(Number.parseFloat(chapter.chapter));
    if (seen.has(number)) return true;
    seen.add(number);
    return false;
  });
  if (!restarts) return chapters;
  return chapters.map((chapter) =>
    chapter.chapter != null && chapter.volume
      ? {
          ...chapter,
          chapter: null,
          title: `${t("Chapter {n}", { n: chapter.chapter })}, ${t("Volume {n}", { n: chapter.volume })}`,
        }
      : chapter,
  );
}

const ARCHIVE_ENDING = /\.(?:cbz|cbr|cb7|zip|rar|pdf|epub)$/i;

/** Finds "12" in names like "Series #12", "Ch. 12" or "Series v03 (2020)". */
export function numbersInTitle(
  title: string,
  series = "",
): { chapter: string | null; volume?: string } {
  let rest = title.replace(ARCHIVE_ENDING, "");
  if (series && rest.toLowerCase().startsWith(series.toLowerCase())) rest = rest.slice(series.length);
  rest = rest.replace(/\((?:19|20)\d\d\)/g, " ");
  const clean = (value?: string) => (value == null ? undefined : String(Number.parseFloat(value)));
  const volume = clean(/\b(?:vol(?:ume)?\.?\s*|v)(\d+(?:\.\d+)?)/i.exec(rest)?.[1]);
  const named = clean(
    /(?:\bchapter\s*|\bchap?\.?\s*|\bissue\s*|\bc(?=\d)|#\s*|\bno\.?\s*)(\d+(?:\.\d+)?)/i.exec(rest)?.[1],
  );
  if (named) return { chapter: named, volume };
  if (volume) return { chapter: null, volume };
  return { chapter: clean(/(?:^|[\s_-])(\d{1,4}(?:\.\d+)?)(?=$|[\s_)\]-])/.exec(rest)?.[1]) ?? null };
}
