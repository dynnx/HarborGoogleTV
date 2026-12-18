import { composeSeanimeStream } from "@/lib/addon-formats/seanime-stream";
import { composeSeanimeTorrent } from "@/lib/addon-formats/seanime-torrent";
import { missingSettings, type SeanimeMeta } from "@/lib/addon-formats/shared/seanime";
import { composeSora } from "@/lib/addon-formats/sora";
import type { InstalledPlugin } from "@/lib/manga/plugins/types";
import { getSecret } from "@/lib/secret-store";
import { composeHarborSource, composeProviderSource } from "./provider-compat/prelude";
import type { InstalledStreamPlugin } from "./types";

export const SECRET_PREFIX = "harbor.plugin.secret.v1";

export function settingsValuesFor(plugin: InstalledStreamPlugin): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = { ...plugin.settingsValues };
  for (const key of plugin.secretKeys) {
    const v = getSecret(`${SECRET_PREFIX}.${plugin.id}.${key}`);
    if (v != null) out[key] = v;
  }
  return out;
}

function seanimeMeta(plugin: InstalledStreamPlugin): SeanimeMeta {
  return {
    id: plugin.entryId,
    name: plugin.name,
    fields: plugin.foreign?.fields,
    requiresConfig: plugin.foreign?.requiresConfig,
    settings: settingsValuesFor(plugin),
  };
}

/** Names of the settings an add-on can't work without, still to be filled in. */
export function settingsStillNeeded(plugin: InstalledStreamPlugin): string[] {
  return plugin.foreign?.requiresConfig ? missingSettings(seanimeMeta(plugin)) : [];
}

/** Seanime add-ons run on a half-megabyte runtime, loaded when one is first started. */
export function lateSource(plugin: InstalledStreamPlugin): (() => Promise<string>) | undefined {
  const compose =
    plugin.format === "seanime-stream"
      ? composeSeanimeStream
      : plugin.format === "seanime-torrent"
        ? composeSeanimeTorrent
        : null;
  if (!compose) return undefined;
  return async () => {
    const runtime = await import("@/assets/manga-extensions/runtime.js?raw");
    return compose(plugin.code, seanimeMeta(plugin), runtime.default);
  };
}

export function composedSource(plugin: InstalledStreamPlugin): string {
  if (plugin.format === "sora") {
    return composeSora(plugin.code, {
      id: plugin.entryId,
      name: plugin.name,
      module: plugin.foreign?.module ?? {},
      settings: settingsValuesFor(plugin),
    });
  }
  // Built by lateSource instead.
  if (plugin.format === "seanime-stream" || plugin.format === "seanime-torrent") return "";
  if (plugin.format === "provider-script") {
    return composeProviderSource(plugin.code, {
      id: plugin.entryId,
      name: plugin.name,
      settings: settingsValuesFor(plugin),
    });
  }
  return composeHarborSource(plugin.code);
}

export function workerPluginFor(plugin: InstalledStreamPlugin): InstalledPlugin {
  return {
    id: plugin.id,
    name: plugin.name,
    version: plugin.version,
    lang: plugin.lang[0] ?? "en",
    nsfw: plugin.nsfw,
    icon: plugin.icon,
    repoUrl: plugin.repoUrl,
    source: composedSource(plugin),
    hash: plugin.hash,
    enabled: plugin.enabled,
    hasTags: false,
  };
}

export function settingsFingerprint(plugin: InstalledStreamPlugin): string {
  const text = JSON.stringify(settingsValuesFor(plugin));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
