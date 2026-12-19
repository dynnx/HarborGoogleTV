import type { Settings } from "@/lib/settings/types";
import { BP_BAR_TOKENS } from "./bp-bar-css";
import { bpTvShell } from "./bp-logic";
import { BP_STUDIO_MENU_TOKENS } from "./bp-studio-menu-css";

// Big Picture's menu sits down the left (bp-side-rail.tsx, drawn like the desktop
// and Harbor Server sidebar) or across the top (bp-top-bar.tsx). Settings →
// Appearance → Menu picks it, the same theme.menuPosition the desktop app reads,
// and Left is the default, except on a television, where a person who never chose gets
// the top. "Collapse menu" (settings.sidebarCollapsed) folds the
// left menu down to its icons until the ring moves onto it. In Studio the left menu
// is bp-studio-rail.tsx in one of two styles (settings.studioMenuStyle): Classic, this
// same column, or Floating, a panel that the collapse setting puts out of sight.
//
// The focus engine asks bpMenuLeft() on every move, so the shell writes the
// current choice here on each render (syncBpMenu) instead of the engine reading
// settings. The choice only changes from Settings, so the root attribute that
// follows it (data-bp-menu) changes once per pick, never per key press.
let menuLeft = true;
let menuPanel = false;
let opening: (() => void) | null = null;

export function bpMenuLeft(): boolean {
  return menuLeft;
}

/** The left menu is Studio's, in either style. The ring goes in only when asked to, and never waits there. */
export function bpMenuPanel(): boolean {
  return menuPanel;
}

export function syncBpMenu(left: boolean, panel = false): void {
  menuLeft = left;
  menuPanel = left && panel;
}

/** Runs just before the ring goes to the menu, so the open page's row can be there for it. */
export function onBpMenuOpening(fn: () => void): () => void {
  opening = fn;
  return () => {
    if (opening === fn) opening = null;
  };
}

export function bpMenuOpening(): void {
  opening?.();
}

export function bpMenuIsLeft(menuPosition: "left" | "top" | undefined): boolean {
  return menuPosition ? menuPosition !== "top" : !bpTvShell();
}

type MenuSettings = Pick<Settings, "sidebarCollapsed" | "studioRailOpen" | "studioMenuStyle"> & {
  theme: Pick<Settings["theme"], "menuPosition">;
};

/** Studio's left menu is the floating panel rather than the classic column. */
export function bpMenuFloats(s: MenuSettings, studio: boolean): boolean {
  return studio && bpMenuIsLeft(s.theme.menuPosition) && s.studioMenuStyle === "floating";
}

// "Collapse menu". The floating panel has its own setting and starts closed, as on the
// desktop app. The classic column, the top bar and kids profiles share the older one.
export function bpMenuCollapsed(s: MenuSettings, studio: boolean): boolean {
  return bpMenuFloats(s, studio) ? !s.studioRailOpen : s.sidebarCollapsed;
}

export function bpMenuCollapsePatch(
  s: MenuSettings,
  studio: boolean,
  collapsed: boolean,
): Partial<Settings> {
  return bpMenuFloats(s, studio) ? { studioRailOpen: !collapsed } : { sidebarCollapsed: collapsed };
}

// Appended to BP_TOKENS. The sidebar is a fixed column, sized like the desktop
// and server sidebar (240px on a 720px-tall window), and the page starts after
// it. Only the top offset shrinks, since there is no bar above the page.
//
// Collapsed, the column is as wide as one icon row (two paddings each side of the
// icon, like the open rows) and the page starts there. Opening it as the ring
// arrives widens only the column, which is absolutely placed over the page, so
// the page itself never moves or lays out again.
export const BP_SIDE_RAIL_TOKENS = `
[data-bp-root][data-bp-root][data-bp-menu="left"] {
  --bp-rail-w: calc(clamp(200px, 33vh, 400px) + var(--bp-safe-x, 0px));
  --bp-rail-open-w: var(--bp-rail-w);
  --bp-rail-item-h: clamp(28px, 4.9vh, 60px);
  --bp-gutter: max(clamp(28px, 3.8vw, 72px), calc(var(--bp-safe-x, 0px) + 12px));
  --bp-rail-font: clamp(13px, 2.15vh, 26px);
  --bp-rail-icon: clamp(18px, 3.1vh, 36px);
  --bp-bar-h: calc(clamp(44px, 6.5vh, 72px) + var(--bp-safe-y, 0px));
  --bp-page-top: calc(var(--bp-bar-h) + clamp(6px, 1vh, 16px));
}
[data-bp-root][data-bp-root][data-bp-menu="left"][data-bp-menu-mini] {
  --bp-rail-open-w: calc(clamp(200px, 33vh, 400px) + var(--bp-safe-x, 0px));
  --bp-rail-w: calc(4 * clamp(11px, 2.2vh, 26px) + var(--bp-rail-icon) + 1px + var(--bp-safe-x, 0px));
}
[data-bp-side-rail][data-bp-rail-mini] {
  transition: width var(--bp-dur-fast) var(--bp-ease), box-shadow var(--bp-dur-fast) var(--bp-ease);
}
[data-bp-side-rail][data-bp-rail-mini]:not([data-bp-rail-open]) [data-bp-rail-label],
[data-bp-side-rail][data-bp-rail-mini]:not([data-bp-rail-open]) [data-bp-rail-wordmark] {
  display: none;
}
[data-bp-side-rail][data-bp-rail-mini]:not([data-bp-rail-open]) [data-bp-rail-brand] {
  justify-content: center;
  padding-inline: 0;
}
[data-bp-side-rail][data-bp-rail-mini][data-bp-rail-open] {
  width: var(--bp-rail-open-w);
  box-shadow: 18px 0 48px -12px rgba(0, 0, 0, 0.7);
}
@media (prefers-reduced-motion: reduce) {
  [data-bp-side-rail][data-bp-rail-mini] {
    transition: none;
  }
}

/* Top menu on the television. The hero heights in bp-tokens.ts are measured for
   the left menu, whose page starts under a short header. The top bar is taller,
   so the hero gives back exactly the difference and the first row's titles stay
   above the hint bar. */
[data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) {
  --bp-hero-trim: calc(
    var(--bp-page-top) - clamp(44px, 6.5vh, 72px) - clamp(6px, 1vh, 16px) - var(--bp-safe-y, 0px)
  );
}
[data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-hero-mode] [data-bp-hero-box] {
  height: calc(160px - var(--bp-hero-trim));
}
[data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-hero-mode="slim"] [data-bp-hero-box] {
  height: calc(78px - var(--bp-hero-trim));
}
/* Harbor classic and kids: the low hero has no room for the name under the bar. */
[data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-hero-mode="slim"] [data-bp-hero-logo],
[data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-hero-mode="slim"] [data-bp-hero-title],
[data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-anime-hero="slim"] [data-bp-anime-logo] {
  display: none;
}
[data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-anime-hero="top"] {
  height: calc(var(--bp-page-top) + 186px - var(--bp-hero-trim));
}
[data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-anime-hero="slim"] {
  height: calc(var(--bp-page-top) + 78px - var(--bp-hero-trim));
}
@media (max-height: 580px) {
  [data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-hero-mode="top"] [data-bp-hero-box] {
    height: calc(92px - var(--bp-hero-trim));
  }
}
@media (min-width: 1200px) {
  [data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-hero-mode="top"] [data-bp-hero-box] {
    height: calc(222px - var(--bp-hero-trim));
  }
  [data-bp-root][data-bp-tv]:not([data-bp-menu="left"]) [data-bp-anime-hero="top"] {
    height: calc(var(--bp-page-top) + 272px - var(--bp-hero-trim));
  }
}

/* What the Studio bar (bp-studio-bar.tsx) is drawn with, in vh so a 960x540 and a
   1280x720 page look the same. The panel down the side has its own sheet. */
[data-bp-nav-brand] {
  display: flex;
  flex: none;
  align-items: center;
  gap: 1.4vh;
  color: var(--color-ink);
}
[data-bp-nav-brand] > svg,
[data-bp-nav-brand] > img {
  width: 3.9vh;
  height: 3.9vh;
  flex: none;
  object-fit: contain;
}
[data-bp-nav-brand] > [data-bp-nav-name] {
  font-size: 2.7vh;
  font-weight: 600;
  letter-spacing: -0.025em;
  white-space: nowrap;
}
[data-bp-nav-item] {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  border-radius: 1.2vh;
  font-size: 2.15vh;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  color: var(--color-ink-muted);
  transition: transform var(--bp-dur-fast) var(--bp-ease);
}
[data-bp-nav-item="icon"] {
  width: 5.2vh;
  height: 5.2vh;
  justify-content: center;
}
[data-bp-nav-icon] {
  display: flex;
  flex: none;
  width: 2.6vh;
  height: 2.6vh;
}
[data-bp-nav-icon] > svg {
  width: 100%;
  height: 100%;
}
[data-bp-nav-item][data-bp-tab-on="true"] {
  color: var(--color-ink);
}
/* The open room's plate. The television's Chrome 87 has no color-mix. */
[data-bp-nav-item][data-bp-tab-on="true"]:not([data-bp-focus="true"])::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background: var(--color-ink);
  opacity: 0.11;
}
[data-bp-root] [data-bp-nav-item][data-bp-focus="true"] {
  background: var(--color-ink);
  color: var(--color-canvas);
  transform: scale(1.025);
}
/* The app's keyboard outline would double the fill; the repeats outrank it. */
[data-bp-root] [data-bp-nav-item][data-bp-nav-item][data-bp-nav-item][data-bp-focus="true"] {
  outline: none !important;
}
[data-bp-root] [data-bp-nav-item="icon"][data-bp-focus="true"],
[data-bp-root] [data-bp-nav-item="name"][data-bp-focus="true"] {
  transform: scale(1.05);
}
[data-bp-root] [data-bp-nav-item][data-bp-focus="true"][data-bp-press="true"] {
  transform: scale(0.98);
}
/* The profile button has pixel minimums that outgrow a 540 high page. */
[data-bp-studio-bar] button:not([data-bp-nav-item]) {
  width: 6.5vh;
  min-width: 0;
  height: 6.5vh;
  min-height: 0;
}
[data-bp-studio-bar] button:not([data-bp-nav-item]) > span {
  width: 4.7vh;
  height: 4.7vh;
}
[data-bp-nav-clock] {
  font-size: 2.1vh;
  font-weight: 500;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: var(--color-ink-muted);
}

[data-bp-studio-bar] {
  position: absolute;
  top: 0;
  inset-inline: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 2vh;
  padding: var(--bp-safe-y, 0px) var(--bp-gutter) 0;
  background: var(--color-canvas);
  border-bottom: 1px solid var(--color-edge);
}
[data-bp-studio-bar] > nav {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 0.6vh;
}
[data-bp-bar-track] {
  position: relative;
  z-index: 0;
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 0.2vh;
  overflow: auto hidden;
  padding: 0.8vh 0.6vh;
  scrollbar-width: none;
}
[data-bp-bar-track]::-webkit-scrollbar {
  display: none;
}
[data-bp-nav-item="name"] {
  height: 5.2vh;
  padding-inline: 1.35vh;
}
@media (max-width: 1100px) {
  [data-bp-nav-item="name"] {
    padding-inline: 0.9vh;
  }
}
[data-bp-bar-line] {
  flex: none;
  width: 1px;
  height: 2.6vh;
  margin-inline: 0.9vh;
  background: var(--color-edge);
}
[data-bp-bar-end] {
  display: flex;
  flex: none;
  align-items: center;
  gap: 1.4vh;
  white-space: nowrap;
}
[data-bp-bar-hint] {
  position: absolute;
  top: calc(100% + 1vh);
  transform: translateX(-50%);
  padding: 0.9vh 1.4vh;
  border-radius: 1.1vh;
  background: var(--color-elevated);
  color: var(--color-ink);
  font-size: 2.1vh;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  [data-bp-nav-item] {
    transition: none;
  }
  [data-bp-root] [data-bp-nav-item][data-bp-nav-item][data-bp-focus="true"] {
    transform: none;
  }
}
${BP_STUDIO_MENU_TOKENS}${BP_BAR_TOKENS}`;
