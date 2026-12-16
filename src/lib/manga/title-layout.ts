import { isCatalogueId } from "./catalogue-title";
import { linkedListing } from "./reading-links";
import type { TitleMode } from "./reading-prefs";
import { defaultMode } from "./tv-reader";

/** The name a title's choices are kept under, the same for every source it is read in. */
export function titleKeyOf(mangaId: string): string {
  return isCatalogueId(mangaId)
    ? `a:${mangaId.slice(4)}`
    : (linkedListing(mangaId)?.key ?? `s:${mangaId}`);
}

/**
 * The layout to read a title in when none was picked for it: a strip for what is drawn
 * as one, pages for Japanese manga, and the usual layout where neither is known.
 */
export function chosenLayout(title: {
  country: string | undefined;
  /** The pages of this chapter, or of one read earlier, are one long strip. */
  strip: boolean;
  usual: TitleMode;
}): TitleMode {
  const { country, strip, usual } = title;
  const scrolls = usual === "strip" || usual === "long-h";
  if (strip || defaultMode(country) === "strip") return scrolls ? usual : "strip";
  return country === "JP" && scrolls ? "paged" : usual;
}

/** Korean and Chinese comics read left to right whatever the usual direction is. */
export function usualDirection(country: string | undefined, rtl: boolean): boolean {
  return rtl && defaultMode(country) !== "strip";
}
