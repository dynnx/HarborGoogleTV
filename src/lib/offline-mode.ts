import { useSyncExternalStore } from "react";

// Whether Harbor should live off what is saved here: there is no connection, or the
// user said so, for a plane's Wi-Fi that leads nowhere or to spare a data plan.

const FORCED_KEY = "harbor.offline.forced";
// Moving between networks drops out for a moment.
const GRACE_MS = 2_000;

let connected = true;
let forced = false;
let losing: ReturnType<typeof setTimeout> | null = null;
let started = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of listeners) fn();
}

function start(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  connected = navigator.onLine !== false;
  try {
    forced = localStorage.getItem(FORCED_KEY) === "1";
  } catch {
    /* only by hand for this visit */
  }
  window.addEventListener("online", () => {
    if (losing) clearTimeout(losing);
    losing = null;
    connected = true;
    notify();
  });
  window.addEventListener("offline", () => {
    if (losing) return;
    losing = setTimeout(() => {
      losing = null;
      connected = false;
      notify();
    }, GRACE_MS);
  });
}

export function isOffline(): boolean {
  start();
  return forced || !connected;
}

export function isOfflineByChoice(): boolean {
  start();
  return forced;
}

export function setOfflineByChoice(on: boolean): void {
  start();
  forced = on;
  try {
    if (on) localStorage.setItem(FORCED_KEY, "1");
    else localStorage.removeItem(FORCED_KEY);
  } catch {
    /* it holds until Harbor closes */
  }
  notify();
}

function subscribe(fn: () => void): () => void {
  start();
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useOffline(): boolean {
  return useSyncExternalStore(subscribe, isOffline, () => false);
}

export function useOfflineByChoice(): boolean {
  return useSyncExternalStore(subscribe, isOfflineByChoice, () => false);
}

let homeStuck = false;

/** Home gave up loading although there is a connection, so offline mode is worth offering. */
export function setHomeStuck(stuck: boolean): void {
  if (homeStuck === stuck) return;
  homeStuck = stuck;
  notify();
}

export function useHomeStuck(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => homeStuck,
    () => false,
  );
}
