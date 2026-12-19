// Harbor for Google TV updates itself from dynnx/pier-google-tv's GitHub releases.
// This is the only updater on the television: src/lib/updater is the desktop one,
// points at upstream Harbor, and is never imported by the TV entry.

import { useSyncExternalStore } from "react";
import { askNativeInfo, nativeUpdaterAvailable, onNativeUpdate, tellNative } from "./native";
import {
  autoCheckDue,
  formatVersion,
  parseReleases,
  pickAsset,
  pickUpdate,
  type Release,
  type UpdateChannel,
} from "./version";

export const TV_UPDATE_REPO = "dynnx/pier-google-tv";
const FEED = `https://api.github.com/repos/${TV_UPDATE_REPO}/releases?per_page=20`;
const SAVED = "harbor.tvUpdate.v1";
const DOWNLOAD_FAILURES = new Set(["network", "corrupt", "signature", "space", "cancelled"]);

export type CheckState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "current" }
  | { kind: "found" }
  | { kind: "failed" };

export type InstallState =
  | { kind: "none" }
  | { kind: "downloading"; done: number; total: number }
  | { kind: "waiting" }
  | { kind: "permission" }
  | { kind: "installing" }
  | { kind: "confirm" }
  | { kind: "failed"; reason: string; message: string };

export type TvUpdateState = {
  channel: UpdateChannel;
  current: string;
  native: boolean;
  asset: string | null;
  lastCheck: number;
  dismissed: string | null;
  check: CheckState;
  update: Release | null;
  install: InstallState;
  /** The found update should be offered in a dialog. */
  prompt: boolean;
};

type Saved = { channel?: unknown; lastCheck?: unknown; dismissed?: unknown };

function load(): Pick<TvUpdateState, "channel" | "lastCheck" | "dismissed"> {
  let saved: Saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(SAVED) ?? "{}") as Saved;
  } catch {}
  return {
    channel: saved.channel === "beta" ? "beta" : "public",
    lastCheck: typeof saved.lastCheck === "number" ? saved.lastCheck : 0,
    dismissed: typeof saved.dismissed === "string" ? saved.dismissed : null,
  };
}

function bundledVersion(): string {
  return typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";
}

let state: TvUpdateState = {
  ...load(),
  current: bundledVersion(),
  native: false,
  asset: null,
  check: { kind: "idle" },
  update: null,
  install: { kind: "none" },
  prompt: false,
};
const subscribers = new Set<() => void>();
let downloaded = false;
let playing = false;
let started: Promise<void> | null = null;

function set(patch: Partial<TvUpdateState>): void {
  state = { ...state, ...patch };
  if ("channel" in patch || "lastCheck" in patch || "dismissed" in patch) {
    try {
      const { channel, lastCheck, dismissed } = state;
      localStorage.setItem(SAVED, JSON.stringify({ channel, lastCheck, dismissed }));
    } catch {}
  }
  for (const listener of subscribers) listener();
}

export function getTvUpdateState(): TvUpdateState {
  return state;
}

export function subscribeTvUpdate(listener: () => void): () => void {
  subscribers.add(listener);
  return () => subscribers.delete(listener);
}

export function useTvUpdate(): TvUpdateState {
  return useSyncExternalStore(subscribeTvUpdate, getTvUpdateState, getTvUpdateState);
}

/** Reads the installed version and wires the native side; safe to call often. */
export function prepareTvUpdate(): Promise<void> {
  return startNative();
}

function startNative(): Promise<void> {
  if (started) return started;
  started = (async () => {
    if (!nativeUpdaterAvailable()) return;
    onNativeUpdate((e) => {
      if (e.t === "progress")
        set({ install: { kind: "downloading", done: e.done, total: e.total } });
      else if (e.t === "ready") {
        downloaded = true;
        installNow();
      } else if (e.t === "permission") set({ install: { kind: "permission" } });
      else if (e.t === "installing") set({ install: { kind: "installing" } });
      else if (e.t === "confirm") set({ install: { kind: "confirm" } });
      else if (e.t === "failed") {
        // The checked file stays on the TV after an install fails or is declined.
        if (DOWNLOAD_FAILURES.has(e.reason)) downloaded = false;
        set({
          install:
            e.reason === "cancelled"
              ? { kind: "none" }
              : { kind: "failed", reason: e.reason, message: e.message },
        });
      }
    });
    const info = await askNativeInfo();
    if (info) set({ native: true, asset: info.asset, current: info.version || state.current });
  })();
  return started;
}

export async function fetchTvReleases(
  get: typeof fetch = fetch,
  timeoutMs = 15000,
): Promise<Release[]> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  try {
    const res = await get(FEED, {
      headers: { Accept: "application/vnd.github+json" },
      signal: stop.signal,
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    return parseReleases(await res.json());
  } finally {
    clearTimeout(timer);
  }
}

/** `manual` is the Check now button: it also brings back a version put off with Later. */
export async function checkForTvUpdate(manual: boolean): Promise<void> {
  if (state.check.kind === "checking") return;
  await startNative();
  set({ check: { kind: "checking" } });
  try {
    const releases = await fetchTvReleases();
    const update = pickUpdate(
      releases,
      state.channel,
      state.current,
      manual ? null : state.dismissed,
    );
    set({
      lastCheck: Date.now(),
      check: { kind: update ? "found" : "current" },
      update,
      prompt: !manual && update !== null,
    });
  } catch {
    set({ check: { kind: "failed" } });
  }
}

export function tvAutoCheckDue(now = Date.now()): boolean {
  return autoCheckDue(now, state.lastCheck);
}

export function setTvUpdateChannel(channel: UpdateChannel): void {
  if (channel === state.channel) return;
  set({ channel, update: null, check: { kind: "idle" }, prompt: false });
}

export function dismissTvUpdate(): void {
  const update = state.update;
  set({ prompt: false, dismissed: update ? formatVersion(update.version) : state.dismissed });
}

export function hideTvUpdatePrompt(): void {
  set({ prompt: false });
}

export function tvUpdateBusy(s: TvUpdateState = state): boolean {
  const k = s.install.kind;
  return k === "downloading" || k === "installing" || k === "confirm";
}

function installNow(): void {
  if (playing) {
    set({ install: { kind: "waiting" } });
    return;
  }
  tellNative({ c: "install" });
}

/** Never starts while something is playing. */
export function startTvUpdate(): void {
  const update = state.update;
  if (!update || playing || tvUpdateBusy()) return;
  if (downloaded) {
    installNow();
    return;
  }
  const asset = pickAsset(update.assets, state.asset);
  if (!state.native || !asset) {
    set({
      install: { kind: "failed", reason: state.native ? "no-file" : "no-native", message: "" },
    });
    return;
  }
  set({ install: { kind: "downloading", done: 0, total: asset.size } });
  tellNative({
    c: "download",
    tag: update.tag,
    asset: asset.name,
    sha256: asset.digest ?? "",
    size: asset.size,
  });
}

/** Playback stops a download (the stream needs the bandwidth) and holds back an install. */
export function setTvUpdatePlayback(active: boolean): void {
  if (active === playing) return;
  playing = active;
  if (active && state.install.kind === "downloading") {
    tellNative({ c: "cancel" });
    set({ install: { kind: "none" } });
  }
  if (!active && state.install.kind === "waiting") installNow();
}

/** Back from Android's "install unknown apps" screen: carry on if it was allowed. */
export async function resumeTvUpdateAfterPermission(): Promise<void> {
  // Android does not always report a confirm screen closed with Back; a success
  // would have restarted Harbor, so being back on screen means it did not install.
  if (state.install.kind === "confirm") {
    set({ install: { kind: "failed", reason: "aborted", message: "" } });
    return;
  }
  if (state.install.kind !== "permission") return;
  const info = await askNativeInfo();
  if (info?.canInstall) installNow();
}

export function openTvInstallPermission(): void {
  tellNative({ c: "permission" });
}
