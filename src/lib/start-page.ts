/** The pages Harbor can open on, as their view names. */
export const START_PAGES = [
  { key: "home", label: "Home" },
  { key: "discover", label: "Discover" },
  { key: "movies", label: "Movies" },
  { key: "shows", label: "Shows" },
  { key: "anime", label: "Anime" },
  { key: "manga", label: "Manga" },
  { key: "live", label: "Live TV" },
  { key: "sports", label: "Sports" },
  { key: "calendar", label: "Calendar" },
  { key: "library", label: "My Library" },
] as const;

export type StartPage = (typeof START_PAGES)[number]["key"];

/** A saved start page, or Home for one this version does not know. */
export function startPageOf(saved: unknown): StartPage {
  return START_PAGES.find((page) => page.key === saved)?.key ?? "home";
}
