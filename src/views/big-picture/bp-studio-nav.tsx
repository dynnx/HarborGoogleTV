import { useMemo } from "react";
import {
  Blocks,
  Book,
  BookOpen,
  CalendarDays,
  Clapperboard,
  Compass,
  Ellipsis,
  Globe,
  Headphones,
  House,
  Layers,
  LayoutGrid,
  LibraryBig,
  Puzzle,
  Radio,
  Search,
  Settings,
  Smartphone,
  Smile,
  Trophy,
  Tv,
  UserRound,
  UsersRound,
  createLucideIcon,
  type LucideIcon,
} from "lucide-react";
import { goBigPictureTab, type BigPictureTabKind } from "@/lib/big-picture";
import type { LockableTab } from "@/lib/parental";
import { useHasBooks } from "./books/bp-books-state";
import { bpBarPlaces } from "./bp-bar-style";
import { bpMenuOrder, bpMenuPlaces, type BpMenuGroupId, type BpNavKind } from "./bp-studio-places";
import { visibleTabs, type BpTabGate } from "./bp-top-bar";

// What the two Studio menus show: the floating panel (bp-studio-rail.tsx, pages in
// the order of bp-studio-places.ts) and the bar across the top (bp-studio-bar.tsx,
// the groups below). Names and icons are the Mac app's. Rooms that live under More
// on the TV have a row of their own in the panel, as on the Mac.

export type { BpNavKind };

type Section = "main" | "watch" | "more" | "library" | "explore" | "manage";

export type BpNavEntry = { kind: BpNavKind; label: string; icon: LucideIcon };
export type BpNavGroup = { id: Section; label: string | null; entries: BpNavEntry[] };

export type BpStudioMenu = {
  search: BpNavEntry | null;
  pinned: BpNavEntry[];
  groups: { id: BpMenuGroupId; label: string; icon: LucideIcon; entries: BpNavEntry[] }[];
  foot: BpNavEntry[];
  /** Every page the menu leads to, in the order the page keys walk them. */
  kinds: BpNavKind[];
};

/** The short bars across the top (bp-bar.tsx): a row of rooms, and the rest under More. */
export type BpBarMenu = {
  search: BpNavEntry | null;
  rooms: BpNavEntry[];
  more: BpNavEntry[];
  kinds: BpNavKind[];
};

const GROUPS: { id: Section; label: string | null; kinds: BpNavKind[] }[] = [
  { id: "main", label: null, kinds: ["home", "anime", "manga", "search"] },
  { id: "watch", label: "Watch", kinds: ["movies", "shows", "sports", "live"] },
  { id: "more", label: "More", kinds: ["more"] },
  { id: "library", label: "Library", kinds: ["library", "collections"] },
  { id: "explore", label: "Explore", kinds: ["discover"] },
  { id: "manage", label: null, kinds: ["settings"] },
];

/** A cherry blossom for Anime, picked by the user over the desktop app's face. */
const CherryBlossom = createLucideIcon("cherry-blossom", [
  [
    "path",
    {
      d: "M10.24 9.57Q7.65 6.01 9.52 2.73L12.00 4.00L14.48 2.73Q16.35 6.01 13.76 9.57M13.76 9.57Q16.35 6.01 20.05 6.77L19.61 9.53L21.59 11.50Q19.04 14.29 14.85 12.93M14.85 12.93Q19.04 14.29 19.46 18.04L16.70 18.47L15.44 20.96Q12.00 19.40 12.00 15.00M12.00 15.00Q12.00 19.40 8.56 20.96L7.30 18.47L4.54 18.04Q4.96 14.29 9.15 12.93M9.15 12.93Q4.96 14.29 2.41 11.50L4.39 9.53L3.95 6.77Q7.65 6.01 10.24 9.57",
      key: "petals",
    },
  ],
  ["circle", { cx: "12", cy: "12", r: "1.2", key: "heart" }],
]);

const ICONS: Partial<Record<BpNavKind, LucideIcon>> = {
  home: House,
  anime: CherryBlossom,
  manga: BookOpen,
  search: Search,
  movies: Clapperboard,
  shows: Tv,
  sports: Trophy,
  live: Radio,
  "more-sites": Globe,
  "more-books": Book,
  more: LayoutGrid,
  library: LibraryBig,
  collections: Layers,
  "more-calendar": CalendarDays,
  discover: Compass,
  "more-addons": Blocks,
  "more-kids": Smile,
  "more-extensions": Puzzle,
  "more-audiobooks": Headphones,
  "more-together": UsersRound,
  "more-phone": Smartphone,
  "more-account": UserRound,
  settings: Settings,
};

// Hidden and locked the way the desktop item they mirror is. Each stays open under More.
const ROOMS: { kind: BpNavKind; label: string; navId?: string; lock?: LockableTab }[] = [
  { kind: "more-kids", label: "Kids" },
  { kind: "more-sites", label: "Video sites" },
  { kind: "more-books", label: "Books", navId: "ebook" },
  { kind: "more-audiobooks", label: "Audiobooks" },
  { kind: "more-calendar", label: "Calendar", navId: "calendar", lock: "calendar" },
  { kind: "more-addons", label: "Add-ons", navId: "addons", lock: "addons" },
  { kind: "more-extensions", label: "Extensions" },
  { kind: "more-together", label: "Watch together" },
  { kind: "more-phone", label: "Phone remote" },
  { kind: "more-account", label: "Account" },
];

/** Opens a menu entry as its own room, so Back leads to the menu and then Home. */
export function openBpNav(kind: BpNavKind): void {
  goBigPictureTab(kind as BigPictureTabKind);
}

export function bpNavIcon(kind: BpNavKind): LucideIcon {
  return ICONS[kind] ?? LayoutGrid;
}

/** The bar across the top. It has no space for the extra rooms, so it leaves them in More. */
export function useBpNavGroups(gate: BpTabGate): BpNavGroup[] {
  return useMemo(() => {
    // visibleTabs has already applied the owner's order inside each section.
    const labels = new Map<BpNavKind, string>();
    for (const tab of visibleTabs(gate)) labels.set(tab.kind, tab.label);
    const order = [...labels.keys()];
    const placed = (kinds: BpNavKind[]): BpNavKind[] => {
      const tabs = kinds.filter((k) => order.includes(k) && k !== "search");
      tabs.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      let next = 0;
      return kinds.filter((k) => labels.has(k)).map((k) => (k !== "search" ? tabs[next++] : k));
    };
    return GROUPS.map((group) => ({
      id: group.id,
      label: group.label,
      entries: placed(group.kinds).map((kind) => ({
        kind,
        label: labels.get(kind) ?? "",
        icon: bpNavIcon(kind),
      })),
    })).filter((group) => group.entries.length > 0);
  }, [gate]);
}

/** The floating panel down the side, with every page this profile can open. */
export function useBpStudioMenu(gate: BpTabGate): BpStudioMenu {
  const books = useHasBooks();
  return useMemo(() => {
    const labels = new Map<BpNavKind, string>();
    for (const tab of visibleTabs(gate)) labels.set(tab.kind, tab.label);
    for (const room of ROOMS) {
      if (room.kind === "more-books" && !books) continue;
      if (room.navId && gate.navHidden.includes(room.navId)) continue;
      if (gate.locked && room.lock && gate.hiddenTabs[room.lock]) continue;
      labels.set(room.kind, room.label);
    }
    if (labels.has("shows")) labels.set("shows", "TV");
    // The two pages that share their group's name.
    if (labels.has("library")) labels.set("library", "My Library");
    if (labels.has("more")) labels.set("more", "See all");
    const places = bpMenuPlaces([...labels.keys()]);
    const entries = (kinds: BpNavKind[]): BpNavEntry[] =>
      kinds.map((kind) => ({ kind, label: labels.get(kind) ?? "", icon: bpNavIcon(kind) }));
    const groups: BpStudioMenu["groups"] = [
      { id: "library", label: "Library", icon: LibraryBig, entries: entries(places.library) },
      { id: "more", label: "More", icon: Ellipsis, entries: entries(places.more) },
    ];
    return {
      search: entries(places.search)[0] ?? null,
      pinned: entries(places.pinned),
      groups: groups.filter((group) => group.entries.length > 0),
      foot: entries(places.foot),
      kinds: bpMenuOrder(places),
    };
  }, [gate, books]);
}

/** The same pages as the panel, split for the short bars (bp-bar-style.ts). */
export function useBpBarMenu(menu: BpStudioMenu, gate: BpTabGate): BpBarMenu {
  const books = useHasBooks();
  return useMemo(() => {
    const entries = new Map<BpNavKind, BpNavEntry>();
    for (const entry of [
      ...menu.pinned,
      ...menu.groups.flatMap((group) => group.entries),
      ...menu.foot,
    ]) {
      entries.set(entry.kind, entry.kind === "library" ? { ...entry, label: "Library" } : entry);
    }
    const rooms = ROOMS.map((room) => room.kind).filter((kind) => books || kind !== "more-books");
    const places = bpBarPlaces(menu.kinds, gate.navOrder, rooms);
    const list = (kinds: BpNavKind[]) => kinds.flatMap((kind) => entries.get(kind) ?? []);
    return {
      search: places.search ? menu.search : null,
      rooms: list(places.rooms),
      more: list(places.more),
      kinds: places.kinds,
    };
  }, [menu, gate.navOrder, books]);
}
