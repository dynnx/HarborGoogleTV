import { useSyncExternalStore } from "react";
import { getUiLanguage } from "@/lib/i18n";
import type { ReaderMode } from "./tv-reader";

/** How manga is read, shared by the desktop pages and Big Picture. */
export type MangaReadingPrefs = {
  /** Chapter language, empty to follow the app's. */
  language: string;
  /** The source last picked by hand. */
  source: string;
  /** The source picked by hand for one title, by listing key. */
  titleSources: Record<string, string>;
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

// The name dates from when only Big Picture had these.
const KEY = "harbor.bp.manga.v1";
const TITLE_CAP = 300;
const DEFAULTS: MangaReadingPrefs = {
  language: "",
  source: "",
  titleSources: {},
  autoNext: true,
  singleCover: true,
  gap: false,
  dim: 0,
  warmth: 0,
  speed: 2,
  modes: {},
  directions: {},
};

function read(): MangaReadingPrefs {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) || "{}");
    return raw && typeof raw === "object" ? { ...DEFAULTS, ...raw } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

let prefs: MangaReadingPrefs | null = null;
const listeners = new Set<() => void>();

export function getMangaReadingPrefs(): MangaReadingPrefs {
  prefs ??= read();
  return prefs;
}

export function setMangaReadingPrefs(patch: Partial<MangaReadingPrefs>): void {
  prefs = { ...getMangaReadingPrefs(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* kept for this session */
  }
  for (const fn of listeners) fn();
}

export function subscribeMangaReadingPrefs(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useMangaReadingPrefs(): MangaReadingPrefs {
  return useSyncExternalStore(subscribeMangaReadingPrefs, getMangaReadingPrefs);
}

/** The language chapters are read in. */
export function mangaReadingLanguage(): string {
  return getMangaReadingPrefs().language || getUiLanguage().split("-")[0].toLowerCase();
}

/** The source to prefer for a title: the one picked for it, else the one picked last. */
export function preferredSource(titleKey: string): string {
  const held = getMangaReadingPrefs();
  return held.titleSources[titleKey] || held.source;
}

export function rememberSource(titleKey: string, sourceId: string): void {
  const rest = Object.entries(getMangaReadingPrefs().titleSources).filter(
    ([key]) => key !== titleKey,
  );
  setMangaReadingPrefs({
    source: sourceId,
    titleSources: Object.fromEntries([...rest, [titleKey, sourceId]].slice(-TITLE_CAP)),
  });
}
