import { useSyncExternalStore } from "react";
import { getUiLanguage } from "@/lib/i18n";

/** "strip" is one long strip downwards, "long-h" sideways. */
export type TitleMode = "strip" | "long-h" | "paged" | "double" | "book";
export type ReadingDirection = "rtl" | "ltr";
/** What was picked for one title. Missing parts are still chosen for the reader. */
export type TitleLayout = { mode?: TitleMode; direction?: ReadingDirection };
export type PageBackground = "black" | "dark" | "gray" | "light";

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
  /** Layout and direction, kept per title. Use `titleLayout` and `setTitleLayout`. */
  modes: Record<string, TitleMode>;
  directions: Record<string, ReadingDirection>;
  /** Chapter language picked for one title, by listing key. */
  titleLanguages: Record<string, string>;
  /** Titles whose pages turned out to be one long strip, newest last. */
  strips: string[];
  /** MangaDex sends smaller pages. */
  dataSaver: boolean;
  /** How many chapters ahead to keep downloaded, 0 for none. */
  saveAhead: number;
  /** Remove a downloaded chapter once it has been read. */
  deleteRead: boolean;
  /** The order of chapter lists. */
  newestFirst: boolean;
  /** Behind the pages in Big Picture. */
  background: PageBackground;
};

export const SAVE_AHEAD = [0, 1, 3, 5, 10];

export function saveAheadLabel(
  count: number,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  if (count === 0) return t("Off");
  return count === 1 ? t("Next chapter") : t("Next {n} chapters", { n: count });
}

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
  titleLanguages: {},
  strips: [],
  dataSaver: false,
  saveAhead: 0,
  deleteRead: false,
  newestFirst: false,
  background: "black",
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

/** A title's entry moved to the end, so the cap drops the one untouched longest. */
function withTitle<T>(held: Record<string, T>, key: string, value: T | undefined) {
  const rest = Object.entries(held).filter(([one]) => one !== key);
  if (value !== undefined) rest.push([key, value]);
  return Object.fromEntries(rest.slice(-TITLE_CAP));
}

/** Titles go by their listing key, "a:<AniList id>" where that is known. */
export function titleLayout(titleKey: string): TitleLayout {
  const { modes, directions } = getMangaReadingPrefs();
  return { mode: modes[titleKey], direction: directions[titleKey] };
}

/** Every title something was picked for. */
export function titleLayouts(): Record<string, TitleLayout> {
  const { modes, directions } = getMangaReadingPrefs();
  return Object.fromEntries(
    [...new Set([...Object.keys(modes), ...Object.keys(directions)])].map((key) => [
      key,
      titleLayout(key),
    ]),
  );
}

/** Changes what the patch names. `undefined` leaves that part to Harbor again. */
export function setTitleLayout(titleKey: string, patch: TitleLayout): void {
  if (!titleKey) return;
  const { modes, directions } = getMangaReadingPrefs();
  setMangaReadingPrefs({
    ...("mode" in patch ? { modes: withTitle(modes, titleKey, patch.mode) } : null),
    ...("direction" in patch
      ? { directions: withTitle(directions, titleKey, patch.direction) }
      : null),
  });
}

export function setTitleLanguage(titleKey: string, language: string | undefined): void {
  if (!titleKey) return;
  const { titleLanguages } = getMangaReadingPrefs();
  setMangaReadingPrefs({ titleLanguages: withTitle(titleLanguages, titleKey, language) });
}

/** Remembers that a title is drawn as one strip, so its next chapter opens that way. */
export function noteStrip(titleKey: string): void {
  const { strips } = getMangaReadingPrefs();
  if (!titleKey || strips.includes(titleKey)) return;
  setMangaReadingPrefs({ strips: [...strips, titleKey].slice(-TITLE_CAP) });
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
  const { titleSources } = getMangaReadingPrefs();
  setMangaReadingPrefs({
    source: sourceId,
    titleSources: withTitle(titleSources, titleKey, sourceId),
  });
}
