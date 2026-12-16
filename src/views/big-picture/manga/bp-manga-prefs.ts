import { useSyncExternalStore } from "react";
import type { ReaderMode } from "@/lib/manga/tv-reader";

export type BpMangaPrefs = {
  /** Chapter language, empty to follow the app's. */
  language: string;
  /** The source last picked by hand. */
  source: string;
  autoNext: boolean;
  singleCover: boolean;
  gap: boolean;
  /** 0 to 1. */
  dim: number;
  warmth: number;
  /** Index into the reader's scroll speeds. */
  speed: number;
  /** Layout and direction, kept per title. */
  modes: Record<string, ReaderMode>;
  directions: Record<string, "rtl" | "ltr">;
};

const KEY = "harbor.bp.manga.v1";
const DEFAULTS: BpMangaPrefs = {
  language: "",
  source: "",
  autoNext: true,
  singleCover: true,
  gap: false,
  dim: 0,
  warmth: 0,
  speed: 2,
  modes: {},
  directions: {},
};

function read(): BpMangaPrefs {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) || "{}");
    return raw && typeof raw === "object" ? { ...DEFAULTS, ...raw } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

let prefs: BpMangaPrefs | null = null;
const listeners = new Set<() => void>();

export function getBpMangaPrefs(): BpMangaPrefs {
  prefs ??= read();
  return prefs;
}

export function setBpMangaPrefs(patch: Partial<BpMangaPrefs>): void {
  prefs = { ...getBpMangaPrefs(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* kept for this session */
  }
  for (const fn of listeners) fn();
}

export function useBpMangaPrefs(): BpMangaPrefs {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, getBpMangaPrefs);
}
