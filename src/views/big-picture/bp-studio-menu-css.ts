// Studio's left menu (bp-studio-rail.tsx), appended to BP_TOKENS: the floating panel
// first, then what the classic column changes. This sheet is
// not built for the television's Chrome 87, so nothing newer may go in: no
// color-mix, no translate property, no aspect-ratio.
//
// Sizes are vh, so a 960x540 and a 1280x720 page look the same. At 720 high:
// panel 292 wide, 18 from the edges, radius 18, rows 42, names 18, icons 19.
//
// The panel is solid: the Mac's live blur over a moving page is more than the stick
// can draw, and without it the page's words would show through sharp. Only
// transform and opacity are animated.
export const BP_STUDIO_MENU_TOKENS = `
[data-bp-root][data-bp-root][data-bp-menu="left"][data-bp-menu-floats] {
  --bp-menu-w: 40.56vh;
  /* The names start 2.8vh inside the panel, which already clears most of the overscan. */
  --bp-menu-x: max(2.5vh, calc(var(--bp-safe-x, 0px) - 1.4vh));
  --bp-menu-y: max(2.5vh, var(--bp-safe-y, 0px));
  /* Beside an open panel the page's text starts 3.4vh after it. */
  --bp-rail-w: calc(var(--bp-menu-x) + var(--bp-menu-w) + 3.4vh - var(--bp-gutter));
}
[data-bp-root][data-bp-root][data-bp-menu="left"][data-bp-menu-floats][data-bp-menu-mini] {
  --bp-rail-w: 0px;
}
[data-bp-studio-menu] {
  position: absolute;
  top: var(--bp-menu-y);
  bottom: var(--bp-menu-y);
  inset-inline-start: var(--bp-menu-x);
  z-index: 31;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  width: var(--bp-menu-w);
  padding: 1.4vh;
  border-radius: 2.5vh;
  color: var(--color-ink-muted);
  box-shadow: 0 2.5vh 7vh -1.7vh rgba(0, 0, 0, 0.6);
  contain: layout;
}
[data-bp-studio-menu]::before,
[data-bp-studio-menu]::after {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: -1;
  border-radius: inherit;
  pointer-events: none;
}
[data-bp-studio-menu]::before {
  background: var(--color-elevated);
}
[data-bp-studio-menu]::after {
  border: 1px solid rgba(255, 255, 255, 0.09);
}
/* Put away until the remote asks for it. It keeps its size, so the ring can go straight in. */
[data-bp-studio-menu][data-bp-menu-away] {
  --bp-menu-slide: calc(-1 * (var(--bp-menu-x) + var(--bp-menu-w) + 2vh));
  transition: transform var(--bp-dur) var(--bp-ease), opacity var(--bp-dur-fast) linear;
}
[dir="rtl"] [data-bp-studio-menu][data-bp-menu-away] {
  --bp-menu-slide: calc(var(--bp-menu-x) + var(--bp-menu-w) + 2vh);
}
[data-bp-studio-menu][data-bp-menu-away]:not([data-bp-menu-open]) {
  transform: translateX(var(--bp-menu-slide));
  opacity: 0;
  pointer-events: none;
}
[data-bp-menu-brand] {
  display: flex;
  flex: none;
  align-items: center;
  gap: 1.6vh;
  height: 5.6vh;
  margin-bottom: 0.8vh;
  padding-inline-start: 1.2vh;
  color: var(--color-ink);
  font-size: 2.6vh;
  font-weight: 600;
  letter-spacing: -0.02em;
}
[data-bp-menu-brand] > svg,
[data-bp-menu-brand] > img {
  flex: none;
  width: 3.5vh;
  height: 3.5vh;
  object-fit: contain;
}
[data-bp-menu-list] {
  flex: 1;
  min-height: 0;
  overflow: hidden auto;
  scrollbar-width: none;
}
[data-bp-menu-list]::-webkit-scrollbar {
  display: none;
}
[data-bp-menu-list][data-bp-menu-cut="top"] {
  -webkit-mask-image: linear-gradient(transparent, #000 3vh);
}
[data-bp-menu-list][data-bp-menu-cut="bottom"] {
  -webkit-mask-image: linear-gradient(#000 calc(100% - 3vh), transparent);
}
[data-bp-menu-list][data-bp-menu-cut="both"] {
  -webkit-mask-image: linear-gradient(
    transparent,
    #000 3vh,
    #000 calc(100% - 3vh),
    transparent
  );
}
[data-bp-menu-row] {
  position: relative;
  z-index: 0;
  display: flex;
  flex: none;
  align-items: center;
  width: 100%;
  height: 5.84vh;
  padding-inline: 1.4vh;
  border-radius: 1.4vh;
  gap: 1.7vh;
  font-size: 2.5vh;
  font-weight: 500;
  line-height: 1.3;
  text-align: start;
  white-space: nowrap;
  color: var(--color-ink);
}
[data-bp-menu-row] + [data-bp-menu-row],
[data-bp-menu-row] + [data-bp-menu-pages],
[data-bp-menu-pages] + [data-bp-menu-row] {
  margin-top: 0.28vh;
}
[data-bp-menu-row] > svg {
  flex: none;
  width: 2.64vh;
  height: 2.64vh;
}
[data-bp-menu-row] > span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* The page that is open: white at 14 percent, behind the row's own words. */
[data-bp-menu-row]::before {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: -1;
  border-radius: inherit;
  background: var(--color-ink);
  opacity: 0;
}
[data-bp-menu-row][data-bp-tab-on="true"],
[data-bp-menu-row][data-bp-menu-lit] {
  font-weight: 600;
}
[data-bp-menu-row][data-bp-tab-on="true"]::before,
[data-bp-menu-row][data-bp-menu-lit]::before {
  opacity: 0.14;
}
[data-bp-menu-row="search"] {
  height: 5.6vh;
  margin-bottom: 1.4vh;
  color: var(--color-ink-muted);
}
[data-bp-menu-row="search"]:not([data-bp-tab-on="true"])::before {
  background: var(--color-canvas);
  opacity: 0.55;
}
[data-bp-menu-row="page"] {
  height: 5.2vh;
  padding-inline-start: 5.74vh;
  font-size: 2.3vh;
  color: var(--color-ink-muted);
}
[data-bp-menu-row="page"][data-bp-tab-on="true"] {
  color: var(--color-ink);
}
[data-bp-menu-pages] {
  animation: bp-menu-pages var(--bp-dur-fast) var(--bp-ease) backwards;
}
@keyframes bp-menu-pages {
  from {
    opacity: 0;
    transform: translateY(-1vh);
  }
}
[data-bp-menu-row] > [data-bp-menu-fold] {
  width: 2.2vh;
  height: 2.2vh;
  color: var(--color-ink-muted);
  transition: transform var(--bp-dur-fast) var(--bp-ease);
}
[dir="rtl"] [data-bp-menu-fold] {
  transform: rotate(180deg);
}
[data-bp-menu-row][aria-expanded="true"] > [data-bp-menu-fold] {
  transform: rotate(90deg);
}
[data-bp-menu-foot] {
  flex: none;
  padding-top: 1vh;
}
[data-bp-menu-row="profile"] {
  gap: 1.2vh;
  padding-inline-start: 0.95vh;
}
[data-bp-menu-row] > [data-bp-menu-face] {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 3.7vh;
  height: 3.7vh;
  border-radius: 50%;
  color: var(--color-canvas);
  font-size: 1.5vh;
  font-weight: 700;
  line-height: 1;
}
[data-bp-menu-face] > img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
[data-bp-root] [data-bp-menu-row][data-bp-focus="true"],
[data-bp-root] [data-bp-menu-row][data-bp-focus="true"] > [data-bp-menu-fold] {
  color: var(--color-canvas);
}
[data-bp-root] [data-bp-menu-row][data-bp-focus="true"]::before {
  background: var(--color-ink);
  opacity: 1;
}
/* The app's keyboard outline would double the fill; the repeats outrank it. */
[data-bp-root] [data-bp-menu-row][data-bp-menu-row][data-bp-menu-row][data-bp-focus="true"] {
  outline: none !important;
}
[data-bp-root] [data-bp-menu-row][data-bp-focus="true"][data-bp-press="true"] {
  transform: scale(0.98);
}
/* Classic: the column of bp-side-rail.tsx, with its sizes (BP_SIDE_RAIL_TOKENS). */
[data-bp-studio-menu][data-bp-menu-col] {
  --bp-col-pad: clamp(11px, 2.2vh, 26px);
  --bp-col-radius: clamp(6px, 1.1vh, 13px);
  top: 0;
  bottom: 0;
  inset-inline-start: 0;
  width: var(--bp-rail-w);
  padding: var(--bp-safe-y, 0px) 0;
  padding-inline-start: var(--bp-safe-x, 0px);
  border-radius: 0;
  box-shadow: none;
}
[data-bp-studio-menu][data-bp-menu-col]::before {
  background: var(--color-canvas);
}
[data-bp-studio-menu][data-bp-menu-col]::after {
  border: 0;
  border-inline-end: 1px solid var(--color-edge-soft);
}
[data-bp-menu-col] > [data-bp-menu-row="search"] {
  width: calc(100% - 2 * var(--bp-col-pad));
  margin: 0.6vh var(--bp-col-pad) 0;
}
[data-bp-menu-col] > [data-bp-menu-list] {
  padding: clamp(6px, 1.5vh, 18px) var(--bp-col-pad) 0.6vh;
}
[data-bp-menu-col] > [data-bp-menu-foot] {
  padding: 0.6vh var(--bp-col-pad) 0;
}
[data-bp-menu-col] [data-bp-menu-row] {
  height: var(--bp-rail-item-h);
  padding-inline: var(--bp-col-pad);
  border-radius: var(--bp-col-radius);
  gap: var(--bp-col-pad);
  font-size: var(--bp-rail-font);
  font-weight: 400;
  color: var(--color-ink-muted);
}
[data-bp-menu-col] [data-bp-menu-row] > svg:not([data-bp-menu-fold]) {
  width: var(--bp-rail-icon);
  height: var(--bp-rail-icon);
}
[data-bp-menu-col] [data-bp-menu-row] + [data-bp-menu-row],
[data-bp-menu-col] [data-bp-menu-row] + [data-bp-menu-pages],
[data-bp-menu-col] [data-bp-menu-pages] + [data-bp-menu-row] {
  margin-top: clamp(2px, 0.45vh, 6px);
}
[data-bp-menu-col] [data-bp-menu-list] > [data-bp-menu-row] + [data-bp-menu-gap] {
  margin-top: clamp(10px, 2.2vh, 26px);
}
[data-bp-menu-col] [data-bp-menu-row="page"] {
  height: 4.6vh;
  padding-inline-start: calc(2 * var(--bp-col-pad) + var(--bp-rail-icon));
}
[data-bp-menu-col] [data-bp-menu-row]::before,
[data-bp-menu-col] [data-bp-menu-row="search"]:not([data-bp-tab-on="true"])::before {
  background: var(--color-elevated);
  opacity: 0;
}
[data-bp-menu-col] [data-bp-menu-row][data-bp-tab-on="true"],
[data-bp-menu-col] [data-bp-menu-row][data-bp-menu-lit] {
  font-weight: 400;
  color: var(--color-ink);
}
[data-bp-menu-col] [data-bp-menu-row][data-bp-tab-on="true"]::before,
[data-bp-menu-col] [data-bp-menu-row][data-bp-menu-lit]::before {
  opacity: 1;
  box-shadow: inset 0 0 0 1px var(--color-edge);
}
/* Only the picture, as a round button. */
[data-bp-menu-col] [data-bp-menu-row="profile"] {
  width: 5.6vh;
  height: 5.6vh;
  margin: 1vh 0.8vh;
  padding: 0;
  justify-content: center;
  border-radius: 50%;
}
[data-bp-menu-col] [data-bp-menu-row="profile"] > span:not([data-bp-menu-face]) {
  display: none;
}
[data-bp-menu-col] [data-bp-menu-row="profile"] > [data-bp-menu-face] {
  width: 4.7vh;
  height: 4.7vh;
  font-size: 1.8vh;
}
[data-bp-root] [data-bp-menu-col] [data-bp-menu-row][data-bp-focus="true"],
[data-bp-root] [data-bp-menu-col] [data-bp-menu-row][data-bp-focus="true"] > [data-bp-menu-fold] {
  color: var(--color-ink);
}
[data-bp-root] [data-bp-menu-col] [data-bp-menu-row][data-bp-focus="true"]::before {
  background: var(--color-elevated);
  opacity: 1;
  box-shadow: 0 0 0 max(2px, 0.4vh) var(--color-accent);
}
/* Collapse menu: icons until the ring arrives. Only the column widens, never the page. */
[data-bp-menu-col][data-bp-menu-icons] {
  transition: width var(--bp-dur-fast) var(--bp-ease);
}
[data-bp-menu-col][data-bp-menu-icons][data-bp-menu-open] {
  width: var(--bp-rail-open-w);
  box-shadow: 18px 0 48px -12px rgba(0, 0, 0, 0.7);
}
[data-bp-menu-icons]:not([data-bp-menu-open]) [data-bp-rail-brand] {
  justify-content: center;
  padding-inline: 0;
}
[data-bp-menu-icons]:not([data-bp-menu-open]) [data-bp-rail-wordmark],
[data-bp-menu-icons]:not([data-bp-menu-open]) [data-bp-menu-row] > span:not([data-bp-menu-face]),
[data-bp-menu-icons]:not([data-bp-menu-open]) [data-bp-menu-row] > [data-bp-menu-fold],
[data-bp-menu-icons]:not([data-bp-menu-open]) [data-bp-menu-pages] {
  display: none;
}
[data-bp-menu-icons]:not([data-bp-menu-open]) [data-bp-menu-home] {
  color: var(--color-ink);
}
[data-bp-menu-icons]:not([data-bp-menu-open]) [data-bp-menu-home]::before {
  opacity: 1;
}
@media (prefers-reduced-motion: reduce) {
  [data-bp-studio-menu][data-bp-menu-away],
  [data-bp-menu-col][data-bp-menu-icons],
  [data-bp-menu-row] > [data-bp-menu-fold] {
    transition: none;
  }
  [data-bp-menu-pages] {
    animation: none;
  }
  [data-bp-root] [data-bp-menu-row][data-bp-focus="true"][data-bp-press="true"] {
    transform: none;
  }
}
`;
