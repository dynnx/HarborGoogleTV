import type { MangaChapter } from "./model";

/** A number finds that chapter and its parts: "12" is 12 and 12.5, not 112. */
export function matchesChapter(
  chapter: Pick<MangaChapter, "chapter" | "title">,
  query: string,
): boolean {
  const asked = query.trim().toLowerCase();
  if (!asked) return true;
  const title = chapter.title?.toLowerCase() ?? "";
  if (title.includes(asked)) return true;
  if (chapter.chapter == null) return "oneshot".includes(asked);
  const words = asked.replace(/^(chapter|ch\.?)\s*/, "");
  if (!words) return true;
  const number = chapter.chapter.trim().toLowerCase();
  return number === words || number.startsWith(words.includes(".") ? words : `${words}.`);
}
