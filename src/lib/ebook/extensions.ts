import { sha256Hex } from "@/lib/digest";
import { safeFetch } from "@/lib/safe-fetch";
import { assertSafeUrl } from "@/lib/manga/plugins/host-http";
import { PluginWorker } from "@/lib/manga/plugins/worker-host";
import type { InstalledPlugin } from "@/lib/manga/plugins/types";
import type { AddonField } from "@/lib/addon-formats/shared/text";
import { harborEbookSource } from "./harbor-ebook";
import { lnreaderManifests, proveLnreader } from "./lnreader";

export type EBookPluginManifest = {
  id: string;
  name: string;
  version: string;
  lang: string;
  nsfw: boolean;
  icon?: string;
  entry: string;
  format?: "lnreader";
  /** The website an LNReader plugin reads. */
  site?: string;
};

export type EBookPluginRepo = { name: string; url: string; plugins: EBookPluginManifest[] };

const DB = "harbor-ebook-plugins";
const LEGACY_DB = "harbor-novel-plugins";
const REPOS = "repos";
const PLUGINS = "plugins";
const listeners = new Set<() => void>();
let dbPromise: Promise<IDBDatabase> | null = null;
let repos: string[] = [];
let plugins: InstalledPlugin[] = [];
let known = false;
let unreadable = false;

function openDb(): Promise<IDBDatabase> {
  return (dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(REPOS))
        request.result.createObjectStore(REPOS, { keyPath: "url" });
      if (!request.result.objectStoreNames.contains(PLUGINS))
        request.result.createObjectStore(PLUGINS, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

function all<T>(store: string): Promise<T[]> {
  return openDb().then(
    (db) =>
      new Promise((resolve) => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve((request.result ?? []) as T[]);
        request.onerror = () => {
          unreadable = true;
          resolve([]);
        };
      }),
  );
}

function legacy<T>(store: string): Promise<T[]> {
  return new Promise((resolve) => {
    const request = indexedDB.open(LEGACY_DB);
    request.onerror = () => resolve([]);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(store)) {
        db.close();
        resolve([]);
        return;
      }
      const rows = db.transaction(store).objectStore(store).getAll();
      rows.onsuccess = () => {
        db.close();
        resolve((rows.result ?? []) as T[]);
      };
      rows.onerror = () => {
        db.close();
        resolve([]);
      };
    };
  });
}

function put(store: string, value: unknown): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(store, "readwrite");
        transaction.objectStore(store).put(value);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      }),
  );
}

function drop(store: string, key: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve) => {
        const transaction = db.transaction(store, "readwrite");
        transaction.objectStore(store).delete(key);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => resolve();
      }),
  );
}

function notify(): void {
  for (const listener of listeners) listener();
}

const BOOK_TYPES = new Set(["ebook", "novel", "book", "books"]);
const isBookType = (value: unknown) =>
  typeof value === "string" && BOOK_TYPES.has(value.toLowerCase());

function manifest(value: unknown, ebookRepo: boolean): EBookPluginManifest | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (!ebookRepo && !isBookType(row.type) && !isBookType(row.mediaType)) return null;
  if (typeof row.id !== "string" || typeof row.name !== "string" || typeof row.entry !== "string")
    return null;
  return {
    id: row.id,
    name: row.name,
    entry: row.entry,
    version: typeof row.version === "string" ? row.version : "0",
    lang: typeof row.lang === "string" ? row.lang : "en",
    nsfw: row.nsfw === true,
    icon: typeof row.icon === "string" ? row.icon : undefined,
    site: typeof row.site === "string" ? row.site : undefined,
  };
}

export async function browseEBookRepo(url: string): Promise<EBookPluginRepo> {
  const target = assertSafeUrl(url);
  const response = await safeFetch(target, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Repository HTTP ${response.status}`);
  const value = JSON.parse(await response.text()) as Record<string, unknown>;
  const lnreader = lnreaderManifests(value);
  if (lnreader) return { name: "LNReader", url: target, plugins: lnreader };
  const isEBook = isBookType(value.type) || isBookType(value.mediaType);
  const rows = Array.isArray(value.plugins)
    ? value.plugins
    : Array.isArray(value.extensions)
      ? value.extensions
      : [];
  return {
    name: typeof value.name === "string" ? value.name : "Repository",
    url: target,
    plugins: rows
      .map((row) => manifest(row, isEBook))
      .filter((row): row is EBookPluginManifest => !!row),
  };
}

/** False until the installed extensions have been read once, without an error. */
export const ebookExtensionsKnown = (): boolean => known;

export async function loadEBookExtensions(): Promise<void> {
  unreadable = false;
  let [repoRows, pluginRows] = await Promise.all([
    all<{ url: string }>(REPOS),
    all<InstalledPlugin>(PLUGINS),
  ]);
  if (!repoRows.length) {
    repoRows = await legacy<{ url: string }>(REPOS);
    await Promise.all(repoRows.map((row) => put(REPOS, row)));
  }
  if (!pluginRows.length) {
    pluginRows = await legacy<InstalledPlugin>(PLUGINS);
    await Promise.all(pluginRows.map((plugin) => put(PLUGINS, plugin)));
  }
  repos = repoRows.map((row) => row.url);
  plugins = pluginRows;
  known = known || !unreadable;
  notify();
}

export function ebookRepoUrls(): string[] {
  return repos;
}

export function installedEBookPlugins(): InstalledPlugin[] {
  return plugins;
}

export function subscribeEBookExtensions(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function addEBookRepo(url: string): Promise<void> {
  const repo = await browseEBookRepo(url);
  await put(REPOS, { url: repo.url });
  repos = [...new Set([...repos, repo.url])];
  notify();
}

export async function removeEBookRepo(url: string): Promise<void> {
  await drop(REPOS, url);
  for (const plugin of plugins.filter((item) => item.repoUrl === url))
    await removeEBookPlugin(plugin.id);
  repos = repos.filter((item) => item !== url);
  notify();
}

export async function installEBookPlugin(
  item: EBookPluginManifest,
  repoUrl: string,
): Promise<void> {
  const target = assertSafeUrl(new URL(item.entry, repoUrl).href);
  const response = await safeFetch(target, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Extension HTTP ${response.status}`);
  const source = await response.text();
  if (source.length > 2 * 1024 * 1024) throw new Error("Extension is too large");
  const hash = await sha256Hex(source);
  const plugin =
    item.format === "lnreader"
      ? await lnreaderPlugin(item, repoUrl, source, hash)
      : await harborPlugin(item, repoUrl, source, hash);
  await put(PLUGINS, plugin);
  plugins = [...plugins.filter((current) => current.id !== plugin.id), plugin];
  notify();
}

async function lnreaderPlugin(
  { site, ...item }: EBookPluginManifest,
  repoUrl: string,
  source: string,
  hash: string,
): Promise<InstalledPlugin> {
  const held = plugins.find((current) => current.id === item.id);
  const plugin: InstalledPlugin = {
    ...item,
    repoUrl,
    baseUrl: site,
    source,
    hash,
    enabled: held?.enabled ?? true,
    hasTags: false,
    config: held?.config,
  };
  return { ...plugin, fields: await proveLnreader(plugin) };
}

async function harborPlugin(
  { site, ...item }: EBookPluginManifest,
  repoUrl: string,
  source: string,
  hash: string,
): Promise<InstalledPlugin> {
  // An update keeps whether it was on and what the person set.
  const held = plugins.find((current) => current.id === item.id);
  const plugin: InstalledPlugin = {
    ...item,
    format: undefined,
    repoUrl,
    baseUrl: site,
    source,
    hash,
    enabled: held?.enabled ?? true,
    hasTags: false,
    config: held?.config,
  };
  return { ...plugin, fields: await proveMethods(plugin) };
}

/** Starts the extension once in Harbor's book runtime, which refuses one without the methods a
 * book source needs, and reads the settings it declares. */
async function proveMethods(plugin: InstalledPlugin): Promise<AddonField[]> {
  const worker = new PluginWorker(plugin, { source: () => harborEbookSource(plugin) });
  try {
    const meta = await worker.meta();
    const methods = new Set(meta.methods ?? []);
    if (
      !["popular", "search", "detail", "chapters"].every((method) => methods.has(method)) ||
      (!methods.has("content") && !methods.has("pageUrls"))
    )
      throw new Error("Extension is missing required eBook methods");
    const fields = await worker.call("settings", [], 10_000);
    return Array.isArray(fields) ? (fields as AddonField[]) : [];
  } finally {
    worker.dispose();
  }
}

export function setEBookPluginEnabled(id: string, enabled: boolean): Promise<void> {
  return change(id, () => ({ enabled }));
}

export function saveEBookPluginSettings(
  id: string,
  values: Record<string, string | boolean>,
): Promise<void> {
  return change(id, (plugin) => ({ config: { ...plugin.config, ...values } }));
}

async function change(
  id: string,
  edit: (plugin: InstalledPlugin) => Partial<InstalledPlugin>,
): Promise<void> {
  const plugin = plugins.find((item) => item.id === id);
  if (!plugin) return;
  const next = { ...plugin, ...edit(plugin) };
  await put(PLUGINS, next);
  plugins = plugins.map((item) => (item.id === id ? next : item));
  notify();
}

export async function removeEBookPlugin(id: string): Promise<void> {
  await drop(PLUGINS, id);
  plugins = plugins.filter((item) => item.id !== id);
  notify();
}
