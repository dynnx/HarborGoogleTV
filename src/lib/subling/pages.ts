/** The pages of the Subling section, at their addresses under public/subling. */
export const SUBLING_PAGES = [
  { id: "home", label: "Home", path: "home/home.html" },
  { id: "cards", label: "Cards", path: "cards/cards.html" },
  { id: "words", label: "Words", path: "library/library.html#words" },
  { id: "bookmarks", label: "Bookmarks", path: "library/library.html#bookmarks" },
  { id: "history", label: "History", path: "library/library.html#history" },
  { id: "reader", label: "Reader", path: "reader/reader.html" },
  { id: "settings", label: "Settings", path: "options/options.html" },
] as const;

export type SublingPageId = (typeof SUBLING_PAGES)[number]["id"];

/** Opens the Subling section (App.tsx listens), at the page last asked for. */
export const OPEN_SUBLING_EVENT = "harbor:open-subling";

let asked: string | null = null;

export function openSublingPage(path: string): void {
  asked = path;
  window.dispatchEvent(new Event(OPEN_SUBLING_EVENT));
}

/** The page asked for since the last time, if any. */
export function takeAskedPage(): string | null {
  const path = asked;
  asked = null;
  return path;
}

/** Which tab an address under public/subling belongs to. */
export function pageOf(path: string): SublingPageId {
  const [file, hash = ""] = path.split("#");
  const tab = hash.split("/")[0];
  const same = SUBLING_PAGES.filter((page) => page.path.split("#")[0] === file);
  return (same.find((page) => page.path.endsWith(`#${tab}`)) ?? same[0] ?? SUBLING_PAGES[0]).id;
}
