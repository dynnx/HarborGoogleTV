import { addStreamRepo, fetchStreamRepoManifest, installEntry } from "@/lib/streams/plugins";
import { isForeignFormat } from "@/lib/streams/plugins/foreign";
import { normalizeRepoUrl, repoUrlCandidates } from "@/lib/streams/plugins/manifest";
import { streamRepoByUrl } from "@/lib/streams/plugins/repos";

/** What a link pasted on the Manga page also held for watching. `ready` names a lone extension. */
export type VideoExtensions = { count: number; ready: string | null };

/** Adds the watching extensions of a link to Settings, Plugins. One on its own is installed right
 * away, as a lone manga extension is; a list waits for a choice. Null when the link has none. */
export async function addVideoExtensions(address: string): Promise<VideoExtensions | null> {
  const url = normalizeRepoUrl(address);
  const found = await fetchStreamRepoManifest(url);
  const video = found.entries.filter((e) => isForeignFormat(e.format));
  if (!video.length) return null;
  const held = repoUrlCandidates(url).map(streamRepoByUrl).find(Boolean);
  const repo = held ?? (await addStreamRepo(address));
  if (found.entries.length > 1) return { count: video.length, ready: null };
  return { count: 1, ready: (await installEntry(repo, video[0])).name };
}
