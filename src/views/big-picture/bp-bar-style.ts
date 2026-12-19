import type { Settings } from "@/lib/settings/types";
import { TOP_BAR_STYLES, type TopBarStyle } from "@/lib/theme";
import type { BpNavKind } from "./bp-studio-places";

// Settings → Appearance → Top bar style: how Studio's menu across the top looks, and
// which pages stand in it. "full" is the bar with everything (bp-studio-bar.tsx), the
// others are bp-bar.tsx with a short row of rooms and the rest under More.

/** The style to draw. Never picked, or a name this build does not know, is the icons. */
export function bpBarStyle(s: { theme: Pick<Settings["theme"], "topBarStyle"> }): TopBarStyle {
  const saved = s.theme.topBarStyle;
  return saved && TOP_BAR_STYLES.includes(saved) ? saved : "icons";
}

const ROOMS: readonly BpNavKind[] = [
  "home",
  "movies",
  "shows",
  "anime",
  "manga",
  "sports",
  "live",
  "library",
];

const UNDER_MORE: readonly BpNavKind[] = [
  "discover",
  "collections",
  "more-books",
  "more-audiobooks",
  "more-calendar",
  "more-kids",
  "more-sites",
  "more-addons",
  "more-extensions",
  "more-together",
  "more-phone",
  "more-account",
];

export type BpBarPlaces = {
  search: boolean;
  rooms: BpNavKind[];
  more: BpNavKind[];
  /** Every page the bar leads to, as the page keys walk them. Search is last: it would stop them by typing. */
  kinds: BpNavKind[];
};

/**
 * What stands in the bar and what goes under More, out of the pages this profile can open.
 * A menu order the person made moves the rooms it names among themselves. A page without a
 * place goes under More, so nothing can end up without a way in. The old More page is
 * listed only when the menu leaves one of its rooms out, as the last row.
 */
export function bpBarPlaces(
  open: readonly BpNavKind[],
  order: readonly string[],
  allRooms: readonly BpNavKind[],
): BpBarPlaces {
  const own = ROOMS.filter((kind) => open.includes(kind));
  const moved = own
    .filter((kind) => order.includes(kind))
    .sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const rooms = own.map((kind) => (order.includes(kind) ? (moved.shift() ?? kind) : kind));
  const placed = new Set<BpNavKind>([...ROOMS, ...UNDER_MORE, "search", "settings", "more"]);
  const more = [
    ...UNDER_MORE.filter((kind) => open.includes(kind)),
    ...[...new Set(open)].filter((kind) => !placed.has(kind)),
    ...open.filter((kind) => kind === "settings"),
    ...open.filter((kind) => kind === "more" && allRooms.some((room) => !open.includes(room))),
  ];
  const search = open.includes("search");
  return {
    search,
    rooms,
    more,
    kinds: [...rooms, ...more, ...(search ? ["search" as const] : [])],
  };
}
