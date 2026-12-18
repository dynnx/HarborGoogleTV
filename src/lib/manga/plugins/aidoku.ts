import { openAix, MAX_ARCHIVE } from "@/lib/addon-formats/aidoku/archive";
import { composeAidoku } from "@/lib/addon-formats/aidoku/compose";
import { parseAidokuListing } from "@/lib/addon-formats/aidoku/listing";
import type { AidokuPackage } from "@/lib/addon-formats/aidoku/package";
import { paintPage } from "@/lib/addon-formats/aidoku/paint";
import { toBase64 } from "@/lib/addon-formats/aidoku/runtime/bytes";
import type { PaintPlan } from "@/lib/addon-formats/aidoku/runtime/engine";
import { aidokuFields } from "@/lib/addon-formats/aidoku/settings";
import type { AddonField } from "@/lib/addon-formats/shared/text";
import { safeFetchBytes } from "@/lib/safe-fetch";
import { SUBTITLE_PUBLIC_NETWORK_HEADER } from "@/lib/subtitles/provider-url";
import { assertSafeUrl, type PluginHttpPolicy } from "./host-http";
import { setPageWork } from "./page-work";
import { installedPluginsSync, savePlugin } from "./store";
import type { InstalledPlugin, PluginManifest } from "./types";
import { PluginWorker } from "./worker-host";

// An Aidoku source is a WebAssembly module and a few JSON files. Harbor keeps them together as one
// JSON text in `source`, and the person's choices in `config`.

export const AIDOKU_PREFIX = "ad-";
export const AIDOKU_HTTP_POLICY: PluginHttpPolicy = { publicOnly: true, openHeaders: true };
/** One call can be many requests, each one a fresh run of the module. */
export const AIDOKU_CALL_MS = 90_000;
const START_MS = 30_000;
const PAGE_MS = 30_000;

export async function aidokuSource(plugin: InstalledPlugin): Promise<string> {
  const runtime = await import("@/assets/addon-formats/aidoku-runtime.js?raw");
  return composeAidoku(
    JSON.parse(plugin.source) as AidokuPackage,
    { id: plugin.id, name: plugin.name, settings: plugin.config },
    runtime.default,
  );
}

/** The entries of an Aidoku list in the shape of Harbor's own, or null when it isn't one. */
export function aidokuManifests(json: unknown, url: string): PluginManifest[] | null {
  const entries = parseAidokuListing(json, url);
  if (!entries.length) return null;
  return entries.map((e) => ({
    id: AIDOKU_PREFIX + e.id,
    name: e.name,
    version: e.version,
    lang: e.lang.length === 1 ? e.lang[0]! : "multi",
    langs: e.lang,
    nsfw: e.nsfw,
    icon: e.icon,
    entry: e.codeUrl!,
    format: "aidoku",
  }));
}

async function download(entry: string, repoUrl: string): Promise<Uint8Array> {
  const res = await safeFetchBytes(
    assertSafeUrl(new URL(entry, repoUrl).href),
    { headers: { [SUBTITLE_PUBLIC_NETWORK_HEADER]: "1" }, signal: AbortSignal.timeout(60_000) },
    60_000,
    MAX_ARCHIVE,
  );
  if (!res.ok) throw new Error(`That link answered with an error (${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

async function prove(plugin: InstalledPlugin): Promise<boolean> {
  const worker = new PluginWorker(plugin, {
    source: () => aidokuSource(plugin),
    readyTimeoutMs: START_MS,
    denyHttp: true,
  });
  try {
    const said = (await worker.call("check", [], START_MS)) as { tags?: boolean } | null;
    return said?.tags === true;
  } finally {
    worker.dispose();
  }
}

/** Downloads a source, refuses what can't run here, and adds it or replaces the older copy. */
export async function buildAidoku(
  manifest: PluginManifest,
  repoUrl: string,
): Promise<InstalledPlugin> {
  const { source, problem } = openAix(await download(manifest.entry, repoUrl));
  if (problem) throw new Error(problem);
  const held = installedPluginsSync().find((p) => p.id === manifest.id);
  const plugin: InstalledPlugin = {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    lang: manifest.lang,
    nsfw: manifest.nsfw,
    icon: manifest.icon,
    repoUrl,
    baseUrl: source.info.url || undefined,
    source: JSON.stringify(source),
    hash: "",
    enabled: held?.enabled ?? true,
    hasTags: false,
    config: held?.config,
    format: "aidoku",
  };
  plugin.hasTags = await prove(plugin);
  return plugin;
}

export function aidokuPluginFields(plugin: InstalledPlugin): AddonField[] {
  try {
    return aidokuFields(JSON.parse(plugin.source) as AidokuPackage);
  } catch {
    return [];
  }
}

export async function saveAidokuSettings(
  plugin: InstalledPlugin,
  values: Record<string, string | boolean>,
): Promise<void> {
  await savePlugin({ ...plugin, config: { ...plugin.config, ...values } });
}

type RawPage = { url?: unknown; headers?: unknown; process?: { context?: unknown } };

/** Notes which of a chapter's pages the source has to put back together after download. */
export function noteAidokuPages(worker: PluginWorker, value: unknown): void {
  if (!Array.isArray(value)) return;
  for (const raw of value as RawPage[]) {
    if (!raw || typeof raw.url !== "string") continue;
    const url = raw.url.trim();
    const { process } = raw;
    setPageWork(
      url,
      process
        ? async (bytes) => {
            const plan = (await worker.call(
              "pageImage",
              [url, raw.headers ?? {}, process.context ?? null, toBase64(bytes)],
              PAGE_MS,
            )) as PaintPlan | null;
            return plan ? paintPage(bytes, plan) : bytes;
          }
        : null,
    );
  }
}
