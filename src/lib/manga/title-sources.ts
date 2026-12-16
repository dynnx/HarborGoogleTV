import { chapterSourceIdFromId } from "./chapter-identity";
import type { MangaChapter } from "./model";
import { bestSource, type SourceRow } from "./source-match";

/** Every chapter, whichever source it comes from. */
export const ALL_SOURCES = "all";

/** What each source has of one title, from the chapters that have come in so far. */
export function titleSourceRows(
  providers: Array<{ id: string; name: string }>,
  chapters: MangaChapter[],
  answers: ReadonlyMap<string, "found" | "missing" | "failed">,
  pending: boolean,
): SourceRow[] {
  const bySource = new Map<string, MangaChapter[]>();
  for (const chapter of chapters) {
    const id = chapterSourceIdFromId(chapter.id);
    const list = bySource.get(id);
    if (list) list.push(chapter);
    else bySource.set(id, [chapter]);
  }
  return providers.map(({ id, name }) => {
    const list = bySource.get(id);
    if (list)
      return {
        id,
        name,
        state: { kind: "found", manga: { id: "", title: "" }, chapters: list },
      };
    const answer = answers.get(id);
    if (answer === "failed") return { id, name, state: { kind: "failed" } };
    return { id, name, state: { kind: pending && !answer ? "looking" : "missing" } };
  });
}

/**
 * The source a title opens on: the one picked for it by hand, else where it was
 * being read, else the best one. Null while an answer worth waiting for is on its way.
 */
export function openingSource(
  rows: SourceRow[],
  language: string,
  from: { picked?: string; reading?: string; near?: string; settled: boolean },
): string | null {
  if (from.picked === ALL_SOURCES) return ALL_SOURCES;
  for (const id of [from.picked, from.reading]) {
    const row = id ? rows.find((one) => one.id === id) : undefined;
    if (row?.state.kind === "found") return row.id;
    if (row?.state.kind === "looking") return null;
  }
  return from.settled ? (bestSource(rows, language, from.near)?.id ?? null) : null;
}
