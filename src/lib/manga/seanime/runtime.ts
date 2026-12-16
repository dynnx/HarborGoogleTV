import type { InstalledPlugin } from "../plugins/types";
import type { PluginHttpPolicy } from "../plugins/host-http";
import { composeSeanimeSource } from "./compose";

// A provider names its own Referer, often a site other than the one that hosts the
// manifest. It holds no Harbor account or cookie, and the home network stays closed.
export const SEANIME_HTTP_POLICY: PluginHttpPolicy = { publicOnly: true, openHeaders: true };

/** The worker source for one installed extension. The runtime loads once, when a source is first used. */
export async function seanimeSource(plugin: InstalledPlugin): Promise<string> {
  const bundle = await import("@/assets/manga-extensions/runtime.js?raw");
  return composeSeanimeSource({
    id: plugin.id,
    name: plugin.name,
    runtime: bundle.default,
    code: plugin.source,
    preferences: plugin.config as Record<string, string> | undefined,
  });
}
