export type LockableTab =
  | "discover"
  | "movies"
  | "shows"
  | "sports"
  | "anime"
  | "manga"
  | "liveTv"
  | "calendar"
  | "library"
  | "addons"
  | "settings";

export type LockableTabMeta = {
  key: LockableTab;
  label: string;
  iconKey: LockableTab;
};

export const LOCKABLE_TABS: LockableTabMeta[] = [
  { key: "discover", label: "Discover", iconKey: "discover" },
  { key: "movies", label: "Movies", iconKey: "movies" },
  { key: "shows", label: "Shows", iconKey: "shows" },
  { key: "sports", label: "Sports", iconKey: "sports" },
  { key: "anime", label: "Anime", iconKey: "anime" },
  { key: "manga", label: "Manga", iconKey: "manga" },
  { key: "liveTv", label: "Live TV", iconKey: "liveTv" },
  { key: "calendar", label: "Calendar", iconKey: "calendar" },
  { key: "library", label: "My Library", iconKey: "library" },
  { key: "addons", label: "Addons", iconKey: "addons" },
  { key: "settings", label: "Settings", iconKey: "settings" },
];

export type HiddenTabs = Record<LockableTab, boolean>;

export const DEFAULT_HIDDEN: HiddenTabs = {
  discover: false,
  movies: false,
  shows: false,
  sports: false,
  anime: false,
  manga: false,
  liveTv: false,
  calendar: false,
  library: false,
  addons: false,
  settings: false,
};

/** Saved locks with every tab filled in. Manga went with Anime until it got a lock of its own. */
export function fillHiddenTabs(saved: Partial<HiddenTabs> | null | undefined): HiddenTabs {
  return { ...DEFAULT_HIDDEN, manga: !!saved?.anime, ...saved };
}

export function anyTabLocked(tabs: HiddenTabs | null | undefined): boolean {
  if (!tabs) return false;
  return LOCKABLE_TABS.some(({ key }) => Boolean(tabs[key]));
}
