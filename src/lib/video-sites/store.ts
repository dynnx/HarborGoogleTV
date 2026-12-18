import type { GrayjayConfig } from "@/lib/addon-formats/grayjay";
import { createPluginStore } from "@/lib/manga/plugins/store-factory";
import type { SignatureResult } from "./signature";

export type InstalledSite = {
  id: string;
  configUrl: string;
  config: GrayjayConfig;
  script: string;
  signature: SignatureResult;
  settings: Record<string, string>;
  addedAt: number;
  checkedAt: number;
  /** A newer version seen at the last check, until it is installed. */
  newVersion: number | null;
};

/** What a plugin asked to be reminded of. Kept apart so the script isn't rewritten every time. */
type SavedState = { url: string; state: string };

const MAX_STATE = 512 * 1024;

const store = createPluginStore<InstalledSite, SavedState>("harbor-video-sites");

export const subscribeSites = store.subscribe;
export const loadSites = store.loadPlugins;
export const saveSite = store.savePlugin;

let sortedFrom: InstalledSite[] | null = null;
let sorted: InstalledSite[] = [];

/** In the order they were added. The same array comes back until something changes. */
export function sitesSync(): InstalledSite[] {
  const list = store.pluginsSync();
  if (list !== sortedFrom && (list.length || sorted.length)) {
    sortedFrom = list;
    sorted = [...list].sort((a, b) => a.addedAt - b.addedAt);
  }
  return sorted;
}

export async function removeSite(id: string): Promise<void> {
  await store.deletePlugin(id);
  await store.deleteRepo(id);
}

export async function readSavedState(id: string): Promise<string | null> {
  return (await store.loadRepos()).find((row) => row.url === id)?.state ?? null;
}

export async function writeSavedState(id: string, state: string): Promise<void> {
  if (state.length > MAX_STATE || !sitesSync().some((site) => site.id === id)) return;
  await store.saveRepo({ url: id, state });
}
