import { pushBigPicture } from "@/lib/big-picture";
import type { MangaListing } from "@/lib/manga/directory";
import { activeMangaSourceId } from "@/lib/manga/sources";
import { routedId, splitRouted } from "@/lib/manga/source-match";

// A franchise row's manga entries carry an AniList id, a source's own hits carry
// that source's. The title page takes either and finds the chapters by name.
export function openManga(
  id: string,
  manga: Pick<MangaListing, "title" | "cover">,
  onCommit: () => void,
): void {
  const anilistId = id.startsWith("anilist:") ? Number(id.slice("anilist:".length)) : 0;
  const routed = splitRouted(id) ? id : routedId(activeMangaSourceId(), id);
  onCommit();
  pushBigPicture({
    kind: "manga-title",
    listing: {
      key: anilistId > 0 ? `a:${anilistId}` : `s:${routed}`,
      id: anilistId,
      title: manga.title,
      altTitles: [],
      cover: manga.cover,
      genres: [],
    },
  });
}
