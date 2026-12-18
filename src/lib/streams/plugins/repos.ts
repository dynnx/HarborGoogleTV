import { assertSafeUrl } from "@/lib/manga/plugins/host-http";
import { fetchRepoJson } from "./fetch-json";
import { currentForeignEntry, foreignEntries, foreignListing, isForeignFormat } from "./foreign";
import {
  normalizeRepoUrl,
  parseAndroidExtensionList,
  parseStreamRepoManifest,
  pluginIdFor,
  repoUrlCandidates,
  type ParsedStreamRepo,
} from "./manifest";
import { uninstallStreamPlugin } from "./install";
import {
  installedStreamPluginsSync,
  saveStreamPlugin,
  deleteStreamRepoRecord,
  loadStreamRepoRecords,
  saveStreamRepoRecord,
} from "./store";
import { PluginError, type StreamRepoEntry, type StreamRepoRecord } from "./types";

let repos: StreamRepoRecord[] = [];
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of listeners) l();
}

export function subscribeStreamRepos(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function streamReposSync(): StreamRepoRecord[] {
  return repos;
}

export function streamRepoByUrl(url: string): StreamRepoRecord | undefined {
  return repos.find((r) => r.url === url);
}

export async function loadStreamRepos(): Promise<StreamRepoRecord[]> {
  repos = await loadStreamRepoRecords();
  notify();
  return repos;
}

async function resolveLists(repo: ParsedStreamRepo): Promise<ParsedStreamRepo> {
  const entries: StreamRepoEntry[] = [...repo.entries];
  const seen = new Set(entries.map((e) => e.id));
  for (const listUrl of repo.lists ?? []) {
    let listed: StreamRepoEntry[];
    try {
      listed = parseAndroidExtensionList(await fetchRepoJson(listUrl), listUrl);
    } catch {
      continue;
    }
    for (const entry of listed) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      entries.push(entry);
    }
  }
  return { ...repo, entries };
}

async function resolveManifests(repo: ParsedStreamRepo, url: string): Promise<ParsedStreamRepo> {
  const read = await Promise.all(
    (repo.manifests ?? []).map(async (link) => {
      try {
        return foreignListing(await fetchRepoJson(link), link) ?? [];
      } catch {
        return [];
      }
    }),
  );
  const found = read.flat();
  if (!found.length) throw new PluginError("no-answer");
  const seen = new Set<string>();
  const listed = foreignEntries(found, url);
  return {
    ...repo,
    ...listed,
    entries: listed.entries.filter((e) => !seen.has(e.id) && seen.add(e.id)),
  };
}

export async function fetchStreamRepoManifest(url: string): Promise<ParsedStreamRepo> {
  const target = assertSafeUrl(url);
  const parsed = await fetchRepoJson(target);
  const repo = parseStreamRepoManifest(parsed, target);
  if (repo.manifests?.length) return resolveManifests(repo, target);
  return repo.lists?.length ? resolveLists(repo) : repo;
}

/** A list of add-ons made for other apps leaves the versions out, so an update to an installed one
 * only shows in its own manifest. */
async function withInstalledVersions(
  url: string,
  entries: StreamRepoEntry[],
): Promise<StreamRepoEntry[]> {
  const held = new Set(
    installedStreamPluginsSync()
      .filter((p) => p.repoUrl === url && isForeignFormat(p.format))
      .map((p) => p.id),
  );
  if (!held.size) return entries;
  return Promise.all(
    entries.map(async (entry) => {
      if (entry.version || !held.has(pluginIdFor(url, entry.id))) return entry;
      const current = await currentForeignEntry(entry, fetchRepoJson).catch(() => null);
      return current ? { ...entry, version: current.entry.version } : entry;
    }),
  );
}

async function syncInstalled(record: StreamRepoRecord): Promise<void> {
  const listed = new Map(record.entries.map((e) => [pluginIdFor(record.url, e.id), e]));
  for (const plugin of installedStreamPluginsSync()) {
    if (plugin.repoUrl !== record.url) continue;
    const entry = listed.get(plugin.id);
    const next = {
      ...plugin,
      repoName: record.name,
      listed: !!entry,
      repoDisabled: entry ? !entry.enabled : plugin.repoDisabled,
      updateVersion: entry?.version && entry.version !== plugin.version ? entry.version : null,
    };
    if (
      next.listed !== plugin.listed ||
      next.repoDisabled !== plugin.repoDisabled ||
      next.updateVersion !== plugin.updateVersion ||
      next.repoName !== plugin.repoName
    ) {
      await saveStreamPlugin(next);
    }
  }
}

async function upsert(url: string, parsed: ParsedStreamRepo): Promise<StreamRepoRecord> {
  const record: StreamRepoRecord = {
    url,
    name: parsed.name,
    homepage: parsed.homepage,
    format: parsed.format,
    entries: await withInstalledVersions(url, parsed.entries),
    skipped: parsed.skipped || undefined,
    checkedAt: Date.now(),
    error: null,
  };
  await saveStreamRepoRecord(record);
  repos = [...repos.filter((r) => r.url !== url), record];
  await syncInstalled(record);
  notify();
  return record;
}

export async function addStreamRepo(rawUrl: string): Promise<StreamRepoRecord> {
  const candidates = repoUrlCandidates(normalizeRepoUrl(rawUrl));
  if (candidates.some((u) => repos.some((r) => r.url === u)))
    throw new PluginError("already-added");
  let lastError: unknown = null;
  for (const url of candidates) {
    try {
      const parsed = await fetchStreamRepoManifest(url);
      if (parsed.entries.length > 0 || url === candidates[candidates.length - 1])
        return await upsert(url, parsed);
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError ?? new PluginError("no-answer");
}

export async function refreshStreamRepo(url: string): Promise<StreamRepoRecord> {
  const current = streamRepoByUrl(url);
  try {
    const parsed = await fetchStreamRepoManifest(url);
    return await upsert(url, parsed);
  } catch (e) {
    if (!current) throw e;
    const failed: StreamRepoRecord = {
      ...current,
      checkedAt: Date.now(),
      error: e instanceof PluginError ? e.code : "no-answer",
    };
    await saveStreamRepoRecord(failed);
    repos = repos.map((r) => (r.url === url ? failed : r));
    notify();
    return failed;
  }
}

export async function removeStreamRepo(url: string): Promise<void> {
  for (const p of installedStreamPluginsSync().filter((x) => x.repoUrl === url)) {
    await uninstallStreamPlugin(p.id);
  }
  await deleteStreamRepoRecord(url);
  repos = repos.filter((r) => r.url !== url);
  notify();
}

export function normalizeStreamRepoUrl(raw: string): string {
  return normalizeRepoUrl(raw);
}
