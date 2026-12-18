import { composeLnreader } from "@/lib/addon-formats/lnreader/compose";
import { parseLnreaderListing } from "@/lib/addon-formats/lnreader/listing";
import type { AddonField } from "@/lib/addon-formats/shared/text";
import type { PluginHttpPolicy } from "@/lib/manga/plugins/host-http";
import type { InstalledPlugin } from "@/lib/manga/plugins/types";
import { PluginWorker } from "@/lib/manga/plugins/worker-host";
import type { EBookPluginManifest } from "./extensions";

// An LNReader plugin is one CommonJS script. Harbor keeps the script as it came and puts its own
// runtime around it each time it starts.

export const LNREADER_PREFIX = "ln-";
export const LNREADER_HTTP_POLICY: PluginHttpPolicy = {
  publicOnly: true,
  openHeaders: true,
  // Some sites put every chapter of a long book, or every book they have, in one answer.
  maxBytes: 16 * 1024 * 1024,
};
/** Reading one book can mean hundreds of pages of chapters. */
export const LNREADER_CALL_MS = 120_000;
const START_MS = 20_000;

export async function lnreaderSource(plugin: InstalledPlugin): Promise<string> {
  const runtime = await import("@/assets/addon-formats/lnreader-runtime.js?raw");
  return composeLnreader(
    plugin.source,
    { id: plugin.id, name: plugin.name, site: plugin.baseUrl, settings: plugin.config },
    runtime.default,
  );
}

/** The entries of an LNReader list in the shape of Harbor's own, or null when it isn't one. */
export function lnreaderManifests(json: unknown): EBookPluginManifest[] | null {
  const entries = parseLnreaderListing(json);
  if (!entries.length) return null;
  return entries.map((e) => ({
    id: LNREADER_PREFIX + e.id,
    name: e.name,
    version: e.version,
    lang: e.lang[0] ?? "multi",
    nsfw: e.nsfw,
    icon: e.icon,
    entry: e.codeUrl!,
    format: "lnreader",
    site: e.description,
  }));
}

/** Starts the plugin once with no network, which also tells which settings it has. */
export async function proveLnreader(plugin: InstalledPlugin): Promise<AddonField[]> {
  const worker = new PluginWorker(plugin, {
    source: () => lnreaderSource(plugin),
    readyTimeoutMs: START_MS,
    denyHttp: true,
  });
  try {
    const fields = await worker.call("settings", [], START_MS);
    return Array.isArray(fields) ? (fields as AddonField[]) : [];
  } finally {
    worker.dispose();
  }
}
