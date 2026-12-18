import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronRight, User } from "lucide-react";
import { HarborMark } from "@/components/icons/harbor-mark";
import { useHarborLogo } from "@/lib/harbor-logo";
import { profileInitials, useProfiles } from "@/lib/profiles";
import { pushBpBack } from "./bp-back";
import { useBpT } from "./bp-i18n";
import { onBpMenuOpening } from "./bp-menu-side";
import { RailBrand } from "./bp-side-rail";
import { BpStatus } from "./bp-status";
import { openBpNav, type BpNavEntry, type BpStudioMenu } from "./bp-studio-nav";
import type { BpMenuGroupId, BpNavKind } from "./bp-studio-places";
import { useClock } from "./bp-top-bar";
import { openBpWho } from "./bp-who-is-watching-layer";

// Studio's left menu. Classic is the column bp-side-rail.tsx draws, always beside the
// page; Floating is drawn like the Mac app's panel (looks and sizes of both are in
// bp-studio-menu-css.ts, the page order in bp-studio-places.ts). The panel is out of sight
// until the ring goes in: Left from the page's edge, Back at the top of a room, or
// the Menu key. Open follows real focus, set straight on the panel so a key press
// never draws the rows again. With Collapse menu off it stays beside the page, and
// with it on the column shrinks to its icons.

function MenuRow({
  entry,
  on,
  title,
  look,
  gap,
}: {
  entry: BpNavEntry;
  on: boolean;
  title: string;
  look?: "search" | "page";
  gap?: boolean;
}) {
  const Icon = entry.icon;
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-menu-row={look ?? ""}
      data-bp-menu-gap={gap ? "" : undefined}
      data-bp-tab={entry.kind}
      data-bp-tab-on={on ? "true" : undefined}
      onClick={() => openBpNav(entry.kind)}
      aria-current={on ? "page" : undefined}
    >
      {look !== "page" && <Icon strokeWidth={on ? 2.2 : 1.9} aria-hidden />}
      <span>{title}</span>
    </button>
  );
}

function ProfileRow() {
  const t = useBpT();
  const { activeProfile } = useProfiles();
  const avatar = activeProfile?.avatar ?? null;
  const name = activeProfile?.name ?? "";
  const [broken, setBroken] = useState<string | null>(null);
  const image = avatar && avatar !== broken ? avatar : null;
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-menu-row="profile"
      onClick={openBpWho}
      aria-label={name ? `${t("Switch profile")}: ${name}` : t("Switch profile")}
    >
      <span
        aria-hidden
        data-bp-menu-face
        style={{ background: image ? undefined : activeProfile?.color || "var(--color-ink-muted)" }}
      >
        {image ? (
          <img src={image} alt="" draggable={false} onError={() => setBroken(image)} />
        ) : name ? (
          profileInitials(name)
        ) : (
          <User width="60%" strokeWidth={2} />
        )}
      </span>
      <span>{name || t("Switch profile")}</span>
    </button>
  );
}

/** The second group of rooms: the classic column leaves a little space above it. */
const EXPLORE: readonly BpNavKind[] = ["discover", "live", "sports"];

/** Scrolls a list just far enough to show a row, with the next one peeking in. */
function showRow(list: HTMLElement, row: Element): void {
  const a = list.getBoundingClientRect();
  const b = row.getBoundingClientRect();
  const more = b.height * 0.8;
  if (b.top - more < a.top) list.scrollTop += b.top - more - a.top;
  else if (b.bottom + more > a.bottom) list.scrollTop += b.bottom + more - a.bottom;
}

function markCut(list: HTMLElement | null): void {
  if (!list) return;
  const top = list.scrollTop > 2;
  const bottom = list.scrollTop + list.clientHeight < list.scrollHeight - 2;
  const cut = top && bottom ? "both" : top ? "top" : bottom ? "bottom" : "";
  if ((list.getAttribute("data-bp-menu-cut") ?? "") === cut) return;
  if (cut) list.setAttribute("data-bp-menu-cut", cut);
  else list.removeAttribute("data-bp-menu-cut");
}

export function BpStudioRail({
  menu,
  active,
  floats,
  hides,
  onBack,
}: {
  menu: BpStudioMenu;
  active: BpNavKind;
  /** The floating panel rather than the classic column. */
  floats: boolean;
  /** Collapse menu: the panel is out of sight, the column only icons, until the remote goes in. */
  hides: boolean;
  /** Back while the ring is in the menu. False hands the press on to the page and the shell. */
  onBack: () => boolean;
}) {
  const t = useBpT();
  const clock = useClock();
  const { mark } = useHarborLogo();
  const panelRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLElement | null>(null);
  const home = menu.groups.find((g) => g.entries.some((e) => e.kind === active))?.id ?? null;
  const [unfolded, setUnfolded] = useState<BpMenuGroupId | null>(home);
  const homeRef = useRef(home);
  homeRef.current = home;
  const backRef = useRef(onBack);
  backRef.current = onBack;
  const releaseRef = useRef<(() => void) | null>(null);

  // The menu always opens on the page's own row, so its group has to be unfolded
  // before the ring looks for that row.
  useEffect(() => setUnfolded(home), [home]);
  const icons = !floats && hides;
  useEffect(
    () =>
      onBpMenuOpening(() => {
        flushSync(() => setUnfolded(homeRef.current));
        // Shrunk to icons, the column leaves out the pages of a group, and the ring may be on its way to one.
        if (icons) panelRef.current?.toggleAttribute("data-bp-menu-open", true);
      }),
    [icons],
  );

  // Back belongs to the menu only while the ring is in it, and then it comes before
  // whatever the page behind has asked for.
  const setOpen = useCallback((open: boolean) => {
    panelRef.current?.toggleAttribute("data-bp-menu-open", open);
    if (open) releaseRef.current ??= pushBpBack(() => backRef.current());
    else {
      releaseRef.current?.();
      releaseRef.current = null;
    }
  }, []);
  useEffect(() => () => releaseRef.current?.(), []);

  useLayoutEffect(() => {
    const list = listRef.current;
    const pages = list?.querySelector("[data-bp-menu-pages]");
    const group = pages?.previousElementSibling;
    if (list && pages?.lastElementChild && group) {
      showRow(list, pages.lastElementChild);
      showRow(list, group);
    }
    markCut(list);
  }, [unfolded]);

  const explore = menu.pinned.find((e) => EXPLORE.includes(e.kind));
  const row = (entry: BpNavEntry, look?: "search" | "page") => (
    <MenuRow
      key={entry.kind}
      entry={entry}
      look={look}
      gap={entry === explore}
      on={entry.kind === active}
      title={t(entry.label)}
    />
  );

  return (
    <>
      <div
        data-bp-page-status
        className="pointer-events-none absolute end-[var(--bp-gutter)] top-[calc(var(--bp-safe-y,0px)+2.4vh)] z-30 flex items-center gap-[clamp(9px,0.9vw,17px)] whitespace-nowrap"
      >
        <BpStatus />
        <span data-bp-clock data-bp-nav-clock>
          {clock}
        </span>
      </div>
      <header
        ref={panelRef}
        data-bp-top-bar
        data-bp-studio-menu
        data-bp-menu-col={floats ? undefined : ""}
        data-bp-menu-icons={icons ? "" : undefined}
        data-bp-menu-away={floats && hides ? "" : undefined}
        onFocus={(e) => {
          setOpen(true);
          const list = listRef.current;
          if (list?.contains(e.target)) showRow(list, e.target);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
        }}
      >
        {floats ? (
          <div data-bp-menu-brand>
            {mark ? <img src={mark} alt="" draggable={false} /> : <HarborMark />}
            Harbor
          </div>
        ) : (
          <RailBrand mark={mark} />
        )}
        {menu.search && row(menu.search, "search")}
        <nav ref={listRef} data-bp-menu-list onScroll={() => markCut(listRef.current)}>
          {menu.pinned.map((entry) => row(entry))}
          {menu.groups.map(({ id, label, icon: Icon, entries }, i) => {
            const open = unfolded === id;
            return [
              <button
                key={id}
                type="button"
                data-bp-focusable
                data-bp-menu-row=""
                data-bp-menu-gap={i === 0 ? "" : undefined}
                data-bp-menu-home={home === id ? "" : undefined}
                data-bp-menu-lit={!open && home === id ? "" : undefined}
                aria-expanded={open}
                onClick={() => setUnfolded(open ? null : id)}
              >
                <Icon strokeWidth={1.9} aria-hidden />
                <span>{t(label)}</span>
                <ChevronRight data-bp-menu-fold strokeWidth={2} aria-hidden />
              </button>,
              open && (
                <div key={`${id}-pages`} data-bp-menu-pages role="group" aria-label={t(label)}>
                  {entries.map((entry) => row(entry, "page"))}
                </div>
              ),
            ];
          })}
        </nav>
        <div data-bp-menu-foot>
          {menu.foot.map((entry) => row(entry))}
          <ProfileRow />
        </div>
      </header>
    </>
  );
}
