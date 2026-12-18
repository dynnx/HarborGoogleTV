import type { BigPictureRoute, BigPictureTabKind } from "@/lib/big-picture";

// Where every page stands in Studio's floating menu: the Mac app's order, with
// Library and More as groups that open in place. A page without a place goes to
// More, so a new one can never end up without a way in.

export type BpNavKind = BigPictureTabKind | Extract<BigPictureRoute["kind"], `more-${string}`>;
export type BpMenuGroupId = "library" | "more";

export type BpMenuPlaces = {
  search: BpNavKind[];
  pinned: BpNavKind[];
  library: BpNavKind[];
  more: BpNavKind[];
  foot: BpNavKind[];
};

const ORDER: BpMenuPlaces = {
  search: ["search"],
  pinned: ["home", "movies", "shows", "anime", "manga", "discover", "live", "sports"],
  library: ["library", "more-books", "more-audiobooks", "collections", "more-calendar"],
  more: [
    "more-kids",
    "more-sites",
    "more-addons",
    "more-extensions",
    "more-together",
    "more-phone",
    "more-account",
  ],
  foot: ["settings"],
};

/** The pages this profile can open, each in its place. The More page itself closes its group. */
export function bpMenuPlaces(open: readonly BpNavKind[]): BpMenuPlaces {
  const here = (kinds: readonly BpNavKind[]) => kinds.filter((kind) => open.includes(kind));
  const placed = new Set<BpNavKind>([...Object.values(ORDER).flat(), "more"]);
  const homeless = [...new Set(open)].filter((kind) => !placed.has(kind));
  return {
    search: here(ORDER.search),
    pinned: here(ORDER.pinned),
    library: here(ORDER.library),
    more: [...here(ORDER.more), ...homeless, ...here(["more"])],
    foot: here(ORDER.foot),
  };
}

/** Top to bottom, as the page keys walk it. Search comes last: it would stop the keys by typing. */
export function bpMenuOrder(places: BpMenuPlaces): BpNavKind[] {
  return [...places.pinned, ...places.library, ...places.more, ...places.foot, ...places.search];
}

/** The menu entry the open page belongs to. */
export function bpNavActive(stack: readonly string[], kinds: readonly BpNavKind[]): BpNavKind {
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const at = stack[i];
    const own = kinds.find((k) => k === at);
    if (own) return own;
    const parent =
      at === "tmdb-collection"
        ? "collections"
        : at.startsWith("manga-")
          ? "manga"
          : at.startsWith("more-")
            ? "more"
            : null;
    const hit = parent && kinds.find((k) => k === parent);
    if (hit) return hit;
  }
  return "home";
}
