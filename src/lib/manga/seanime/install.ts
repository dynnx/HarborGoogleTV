import { safeFetch } from "@/lib/safe-fetch";
import { assertSafeUrl } from "../plugins/host-http";
import { disposePlugin } from "../plugins/runtime";
import { installedPluginsSync, savePlugin } from "../plugins/store";
import type { InstalledPlugin } from "../plugins/types";
import { PluginWorker } from "../plugins/worker-host";
import { SEANIME_HTTP_POLICY, seanimeSource } from "./runtime";
import { readTypeScript } from "./typescript";
import {
  isNewerVersion,
  isSeanimePlugin,
  parseSeanimeManifest,
  rawFileUrl,
  SEANIME_PREFIX,
  seanimePreferences,
  seanimeProblem,
  type SeanimeManifest,
} from "./manifest";

const START_TIMEOUT_MS = 20_000;

async function download(address: string): Promise<string> {
  let url: string;
  try {
    url = assertSafeUrl(rawFileUrl(address));
  } catch {
    throw new Error("That isn't a web address.");
  }
  let res: Response;
  try {
    res = await safeFetch(url, { signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new Error("Couldn't reach that link. Check your connection.");
  }
  if (!res.ok) throw new Error(`That link answered with an error (${res.status}).`);
  return res.text();
}

async function readManifest(url: string): Promise<SeanimeManifest | null> {
  let json: unknown;
  try {
    json = JSON.parse(await download(url));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  return parseSeanimeManifest(json, rawFileUrl(url));
}

/** Reads a link: one extension's manifest, a `{"urls": […]}` repository, or a list of manifests. */
export async function lookUpSeanime(address: string): Promise<SeanimeManifest[]> {
  let json: unknown;
  try {
    json = JSON.parse(await download(address));
  } catch (error) {
    if (error instanceof SyntaxError)
      throw new Error(
        "That link isn't an extension. It should end in .json: the extension's manifest, or a list of them.",
      );
    throw error;
  }
  const at = rawFileUrl(address);
  const urls = (json as { urls?: unknown })?.urls;
  let found: Array<SeanimeManifest | null>;
  if (Array.isArray(json)) found = json.map((raw) => parseSeanimeManifest(raw, ""));
  else if (Array.isArray(urls))
    found = await Promise.all(
      urls
        .filter((url): url is string => typeof url === "string")
        .slice(0, 200)
        .map((url) => readManifest(url).catch(() => null)),
    );
  else found = [parseSeanimeManifest(json, at)];
  const all = found.filter((m): m is SeanimeManifest => m !== null);
  const manga = all.filter((m) => m.type === "manga-provider" && m.language !== "go");
  if (manga.length > 0) return manga;
  throw new Error(
    all.length === 0
      ? "There are no extensions at that link."
      : all.some((m) => /^(onlinestream|anime-torrent)-provider$/.test(m.type))
        ? "That link is for watching, not reading. Add it in Settings, under Plugins."
        : "There are no manga extensions at that link.",
  );
}

async function prove(plugin: InstalledPlugin): Promise<void> {
  const worker = new PluginWorker(plugin, {
    source: () => seanimeSource(plugin),
    httpPolicy: SEANIME_HTTP_POLICY,
    readyTimeoutMs: START_TIMEOUT_MS,
    denyHttp: true,
  });
  try {
    await worker.meta();
  } finally {
    worker.dispose();
  }
}

/** Downloads the extension's current code, checks that it starts, and adds it or replaces the older copy. */
export async function installSeanime(listed: SeanimeManifest): Promise<InstalledPlugin> {
  const current = listed.manifestUrl ? await readManifest(listed.manifestUrl) : null;
  const manifest = current?.id === listed.id ? current : listed;
  const problem = seanimeProblem(manifest);
  if (problem) throw new Error(problem);
  let code = manifest.payloadUrl ? await download(manifest.payloadUrl) : (manifest.payload ?? "");
  if (!code.trim()) throw new Error("The extension's manifest has no code in it.");
  if (manifest.language === "typescript") {
    try {
      code = await readTypeScript(code);
    } catch {
      throw new Error("The extension's TypeScript couldn't be read.");
    }
  }
  const id = SEANIME_PREFIX + manifest.id.toLowerCase();
  const held = installedPluginsSync().find((p) => p.id === id);
  const plugin: InstalledPlugin = {
    id,
    name: manifest.name,
    version: manifest.version,
    lang: manifest.lang ?? "en",
    nsfw: false,
    icon: manifest.icon,
    repoUrl: manifest.manifestUrl,
    baseUrl: manifest.website,
    source: code,
    hash: "",
    enabled: held?.enabled ?? true,
    hasTags: false,
    config: seanimePreferences(manifest),
    format: "seanime",
  };
  await prove(plugin);
  disposePlugin(id);
  await savePlugin(plugin);
  return plugin;
}

/** Installed extensions whose own address offers a newer version, by plugin id. */
export async function findSeanimeUpdates(): Promise<Map<string, SeanimeManifest>> {
  const out = new Map<string, SeanimeManifest>();
  await Promise.all(
    installedPluginsSync()
      .filter((p) => isSeanimePlugin(p) && p.repoUrl)
      .map(async (p) => {
        const fresh = await readManifest(p.repoUrl).catch(() => null);
        if (fresh && SEANIME_PREFIX + fresh.id.toLowerCase() === p.id)
          if (isNewerVersion(fresh.version, p.version)) out.set(p.id, fresh);
      }),
  );
  return out;
}
