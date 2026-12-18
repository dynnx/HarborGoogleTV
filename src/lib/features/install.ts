import { invoke } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";

export type InstallFeatureKey = "plugins" | "games" | "music" | "ebook" | "manga";
export type InstallFeatures = Record<InstallFeatureKey, boolean>;

/** The TV app has no Music and no book reader. Both wait for the app to say otherwise. */
const DEFAULTS: InstallFeatures = {
  plugins: true,
  games: true,
  music: false,
  ebook: false,
  manga: true,
};

let snapshot: InstallFeatures = DEFAULTS;
let loading: Promise<void> | null = null;
let ready = false;
const listeners = new Set<() => void>();

export async function readInstallFeatures(): Promise<InstallFeatures> {
  const value = await invoke<Partial<InstallFeatures>>("install_features");
  return { ...DEFAULTS, ...value };
}

export function getInstallFeatures(): InstallFeatures {
  loadInstallFeatures();
  return snapshot;
}

function publish(next: InstallFeatures) {
  snapshot = next;
  ready = true;
  listeners.forEach((listener) => listener());
}

/** One read per session. Native availability combines compiled components and the install
 * marker; older builds and web previews use the defaults above. */
export function loadInstallFeatures(): Promise<void> {
  if (loading) return loading;
  loading = readInstallFeatures()
    .then(publish)
    .catch(() => {
      loading = null; // web preview or an older build: let the next mount try again
      if (!ready) publish(DEFAULTS);
    });
  return loading;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  loadInstallFeatures();
  return () => {
    listeners.delete(listener);
  };
}

export function useInstallFeatures(): InstallFeatures {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => DEFAULTS,
  );
}

/** Prevent Music startup work until native component availability is known. */
export function useInstallFeaturesReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => ready,
    () => false,
  );
}
