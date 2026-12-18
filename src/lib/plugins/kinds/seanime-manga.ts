import { installedPluginsSync, uninstallPlugin } from "@/lib/manga/plugins";
import type { InstalledPlugin } from "@/lib/manga/plugins/types";
import { SEANIME_PREFIX } from "@/lib/manga/seanime/manifest";
import { PluginError, type StreamRepoEntry } from "@/lib/streams/plugins/types";

// A Seanime list holds manga next to video. Its manga rows install into the manga sources, the
// same way the link box on the Manga page does it.

export function isSeanimeMangaId(id: string): boolean {
  return id.startsWith(SEANIME_PREFIX);
}

/** The manga source a row of a Seanime list is installed as, if it is. */
export function seanimeMangaFor(entry: Pick<StreamRepoEntry, "id">): InstalledPlugin | undefined {
  const id = SEANIME_PREFIX + entry.id.replace(/^manga\./, "").toLowerCase();
  return installedPluginsSync().find((p) => p.id === id);
}

export async function installSeanimeEntry(entry: StreamRepoEntry): Promise<void> {
  const address = entry.foreign?.manifestUrl;
  if (!address) throw new PluginError("no-answer");
  const { installSeanime, lookUpSeanime } = await import("@/lib/manga/seanime/install");
  const id = entry.id.replace(/^manga\./, "");
  try {
    const listed = (await lookUpSeanime(address)).find((m) => m.id === id);
    if (!listed) throw new PluginError("no-answer");
    await installSeanime(listed);
  } catch (error) {
    if (error instanceof PluginError) throw error;
    // The manga installer already says what went wrong in plain words.
    throw new PluginError("not-supported", error instanceof Error ? error.message : String(error));
  }
}

export async function uninstallSeanimeManga(id: string): Promise<void> {
  await uninstallPlugin(id);
}
