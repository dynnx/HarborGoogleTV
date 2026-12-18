import { composeHarborEbook } from "@/lib/addon-formats/harbor-ebook/compose";
import type { InstalledPlugin } from "@/lib/manga/plugins/types";

/** A Harbor book extension wrapped in the runtime every Harbor app runs it in, with its saved settings. */
export async function harborEbookSource(plugin: InstalledPlugin): Promise<string> {
  const runtime = await import("@/assets/addon-formats/harbor-ebook-runtime.js?raw");
  return composeHarborEbook(
    plugin.source,
    { id: plugin.id, name: plugin.name, settings: plugin.config },
    runtime.default,
  );
}
