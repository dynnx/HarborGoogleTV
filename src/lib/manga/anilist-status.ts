import { anilistRequest } from "@/lib/anilist/client";
import { saveListEntry } from "@/lib/anilist/mutations";
import type { MediaListStatus } from "@/lib/anilist/types";

export const MANGA_LIST_STATUSES: Array<{ id: MediaListStatus; label: string }> = [
  { id: "CURRENT", label: "Reading" },
  { id: "PLANNING", label: "Plan to read" },
  { id: "COMPLETED", label: "Completed" },
  { id: "PAUSED", label: "On hold" },
  { id: "DROPPED", label: "Dropped" },
];

/** Where the signed-in reader has this title on AniList, null when it isn't listed. */
export async function mangaListStatus(id: number): Promise<MediaListStatus | null> {
  const data = await anilistRequest<{
    Media: { mediaListEntry: { status: MediaListStatus } | null } | null;
  }>(`query ($id: Int) { Media(id: $id, type: MANGA) { mediaListEntry { status } } }`, { id });
  const status = data.Media?.mediaListEntry?.status ?? null;
  return status === "REPEATING" ? "CURRENT" : status;
}

export async function setMangaListStatus(id: number, status: MediaListStatus): Promise<void> {
  await saveListEntry({ mediaId: id, status });
}
