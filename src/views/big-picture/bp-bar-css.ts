// Appended to BP_TOKENS after the Studio menus. The short bars across the top (bp-bar.tsx),
// drawn from the design at 1920x1080 and written in vh, so 1280x720 and 960x540 look the
// same. The television's Chrome 87 has no color-mix, so a faint plate is a pseudo-element
// with opacity. A state never changes a size that moves the page: the bar stands over it.
//
// The shade behind the names is the page's own colour, soft enough for a picture to show
// through, and gone where the page starts (--bp-page-top), so it never lies on a heading.
// Once a page scrolls under the bar (data-bp-bar-solid) it hides what passes there.
export const BP_BAR_TOKENS = `
[data-bp-root][data-bp-root][data-bp-bar-style] {
  --bp-bar-top: max(3.7vh, calc(var(--bp-safe-y, 0px) + 1vh));
  --bp-bar-h: calc(var(--bp-bar-top) + 6.7vh);
  --bp-page-top: calc(var(--bp-bar-h) + clamp(10px, 1.9vh, 24px));
}
/* The low hero of a scrolled page has one line here; the rest of its name would be a sliver. */
[data-bp-root][data-bp-tv][data-bp-bar-style]:not([data-bp-menu="left"]) [data-bp-hero-mode="slim"] [data-bp-hero-box] {
  height: min(50px, calc(78px - var(--bp-hero-trim)));
}
/* On the smallest canvas a tall logo would reach up behind the bar. */
@media (max-height: 580px) {
  [data-bp-root][data-bp-tv][data-bp-bar-style]:not([data-bp-menu="left"]) [data-bp-hero-mode="top"] [data-bp-hero-logo] {
    max-height: 42px;
  }
  [data-bp-root][data-bp-tv][data-bp-bar-style]:not([data-bp-menu="left"]) [data-bp-hero-mode="top"] [data-bp-hero-title] {
    font-size: 28px;
  }
}
[data-bp-bar] {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 30;
  height: var(--bp-bar-h);
  color: var(--color-ink);
}
[data-bp-bar]::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: var(--bp-page-top);
  background: linear-gradient(var(--color-canvas), 62%, transparent);
  opacity: 0.82;
  pointer-events: none;
}
[data-bp-bar="apple"]::before {
  opacity: 0;
}
[data-bp-bar][data-bp-bar-solid]::before {
  background: linear-gradient(var(--color-canvas) 84%, transparent);
  opacity: 1;
}
[data-bp-root] [data-bp-bar] > nav[data-bp-row] {
  position: relative;
  display: flex;
  height: 100%;
  box-sizing: border-box;
  align-items: flex-start;
  justify-content: center;
  padding: var(--bp-bar-top) var(--bp-gutter) 0;
  margin: 0;
  content-visibility: visible;
}
[data-bp-bar-group] {
  display: flex;
  flex: none;
  align-items: center;
}
[data-bp-bar-item] {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  line-height: 1;
  white-space: nowrap;
  color: var(--color-ink);
}
[data-bp-bar-item] > svg {
  flex: none;
}
[data-bp-root] [data-bp-bar-item][data-bp-bar-item][data-bp-bar-item],
[data-bp-root] [data-bp-bar-row][data-bp-bar-row][data-bp-bar-row] {
  outline: none !important;
}
[data-bp-bar-face] {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  width: 4.074vh;
  height: 4.074vh;
  border-radius: 50%;
  color: var(--color-canvas);
  font-size: 1.85vh;
  font-weight: 600;
  line-height: 1;
}
[data-bp-bar-face] > img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
[data-bp-bar-face] > svg {
  width: 60%;
  height: 60%;
}

/* Icons: the focused one opens to a pill with its name, the current one has a dot. */
[data-bp-bar="icons"] [data-bp-bar-group] {
  gap: 1.481vh;
}
[data-bp-bar="icons"] [data-bp-bar-item] {
  min-width: 5.926vh;
  height: 5.926vh;
  border-radius: 2.963vh;
}
[data-bp-bar="icons"] [data-bp-bar-item] > svg {
  width: 3.333vh;
  height: 3.333vh;
}
[data-bp-bar="icons"] [data-bp-bar-item]:not([data-bp-tab-on]) > svg {
  opacity: 0.8;
}
[data-bp-bar="icons"] [data-bp-bar-name] {
  display: none;
  font-size: 2.593vh;
  font-weight: 600;
}
[data-bp-bar="icons"] [data-bp-tab-on]::after {
  content: "";
  position: absolute;
  bottom: -0.556vh;
  left: 50%;
  width: 0.741vh;
  height: 0.741vh;
  margin-left: -0.37vh;
  border-radius: 50%;
  background: var(--color-ink);
}
[data-bp-root] [data-bp-bar="icons"] [data-bp-bar-item][data-bp-focus="true"],
[data-bp-root] [data-bp-bar="icons"] [data-bp-bar-item][aria-expanded="true"] {
  gap: 1.296vh;
  padding: 0 2.407vh;
  background: var(--color-ink);
  color: var(--color-canvas);
}
[data-bp-bar="icons"] [data-bp-focus="true"] > [data-bp-bar-name],
[data-bp-bar="icons"] [aria-expanded="true"] > [data-bp-bar-name] {
  display: block;
}
[data-bp-root] [data-bp-bar="icons"] [data-bp-bar-item][data-bp-focus="true"] > svg,
[data-bp-root] [data-bp-bar="icons"] [data-bp-bar-item][aria-expanded="true"] > svg {
  opacity: 1;
}
[data-bp-bar="icons"] [data-bp-focus="true"]::after,
[data-bp-bar="icons"] [aria-expanded="true"]::after {
  content: none;
}

/* Apple: one rounded bar. */
[data-bp-bar="apple"] [data-bp-bar-group] {
  gap: 0.37vh;
  margin-top: -0.741vh;
  padding: 0.741vh;
  border-radius: 3.519vh;
  background: var(--color-elevated);
}
[data-bp-bar="apple"] [data-bp-bar-item] {
  height: 5.556vh;
  padding: 0 2.222vh;
  border-radius: 2.778vh;
  font-size: 2.593vh;
  font-weight: 500;
  transition: background-color var(--bp-dur-fast), color var(--bp-dur-fast);
}
[data-bp-bar="apple"] [data-bp-bar-item="icon"] {
  padding: 0 1.667vh;
}
[data-bp-bar="apple"] [data-bp-bar-id="profile"] {
  padding: 0 0.741vh;
}
[data-bp-bar="apple"] [data-bp-bar-item] > svg {
  width: 2.778vh;
  height: 2.778vh;
}
[data-bp-bar="apple"] [data-bp-bar-item] > svg,
[data-bp-bar="apple"] [data-bp-bar-name] {
  opacity: 0.8;
}
[data-bp-bar="apple"] [data-bp-tab-on] > svg,
[data-bp-bar="apple"] [data-bp-focus="true"] > svg,
[data-bp-bar="apple"] [aria-expanded="true"] > svg,
[data-bp-bar="apple"] [data-bp-tab-on] > [data-bp-bar-name],
[data-bp-bar="apple"] [data-bp-focus="true"] > [data-bp-bar-name],
[data-bp-bar="apple"] [aria-expanded="true"] > [data-bp-bar-name] {
  opacity: 1;
}
[data-bp-bar="apple"] [data-bp-tab-on]::before {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  border-radius: inherit;
  background: var(--color-ink);
  opacity: 0.16;
}
[data-bp-root] [data-bp-bar="apple"] [data-bp-bar-item][data-bp-focus="true"],
[data-bp-root] [data-bp-bar="apple"] [data-bp-bar-item][aria-expanded="true"] {
  background: var(--color-ink);
  color: var(--color-canvas);
}

/* Words: names on the picture, a line under the focused one. */
[data-bp-root] [data-bp-bar="words"] > nav[data-bp-row],
[data-bp-root] [data-bp-bar="one"] > nav[data-bp-row] {
  justify-content: space-between;
  padding-top: calc(var(--bp-bar-top) + 0.37vh);
}
[data-bp-bar="words"] [data-bp-bar-group] {
  gap: 3.704vh;
}
[data-bp-bar="words"] [data-bp-bar-group="end"] {
  gap: 2.593vh;
}
[data-bp-bar="words"] [data-bp-bar-item] {
  height: 5.556vh;
  padding: 0 0.37vh;
  font-size: 2.778vh;
  font-weight: 500;
}
[data-bp-bar="words"] [data-bp-bar-item] > svg {
  width: 3.148vh;
  height: 3.148vh;
}
[data-bp-bar="words"] [data-bp-bar-face] {
  width: 4.259vh;
  height: 4.259vh;
}
[data-bp-bar="words"] [data-bp-bar-name],
[data-bp-bar="words"] [data-bp-bar-item] > svg {
  opacity: 0.7;
}
[data-bp-bar="words"] [data-bp-tab-on] {
  font-weight: 600;
}
[data-bp-bar="words"] [data-bp-tab-on] > *,
[data-bp-root] [data-bp-bar="words"] [data-bp-focus="true"] > *,
[data-bp-root] [data-bp-bar="words"] [aria-expanded="true"] > * {
  opacity: 1;
}
[data-bp-bar="words"] [data-bp-focus="true"]::after,
[data-bp-bar="words"] [aria-expanded="true"]::after,
[data-bp-bar="one"] [data-bp-focus="true"]::after {
  content: "";
  position: absolute;
  right: 0.37vh;
  bottom: 0;
  left: 0.37vh;
  height: 0.37vh;
  border-radius: 0.185vh;
  background: var(--color-ink);
}

/* One word: the open page's name, which opens the menu. */
[data-bp-bar="one"] [data-bp-bar-item] {
  gap: 1.3vh;
  height: 5.556vh;
  font-size: 3.519vh;
  font-weight: 600;
}
[data-bp-bar="one"] [data-bp-bar-item] > svg {
  width: 2.778vh;
  height: 2.778vh;
}

/* Slide: the name in the middle of the screen is the one the ring is on. Names are drawn
   once at their largest and scaled, so a step moves only transforms. */
[data-bp-root] [data-bp-bar="slide"] > nav[data-bp-row] {
  display: block;
  overflow: hidden;
  padding-right: 0;
  padding-left: 0;
}
[data-bp-bar-strip] {
  position: absolute;
  left: 50%;
  display: flex;
  width: max-content;
  transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
}
[data-bp-bar="slide"] [data-bp-bar-item] {
  min-width: 19.444vh;
  height: 6.667vh;
  padding: 0 1.8vh;
}
[data-bp-bar="slide"] [data-bp-bar-name] {
  position: relative;
  font-size: 4.259vh;
  font-weight: 500;
  opacity: 0;
  transform: scale(0.609);
  transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.28s;
}
[data-bp-bar="slide"] [data-bp-bar-far="0"] [data-bp-bar-name] {
  font-weight: 600;
  opacity: 1;
  transform: scale(0.826);
}
[data-bp-bar="slide"] [data-bp-bar-far="1"] [data-bp-bar-name] {
  opacity: 0.7;
}
[data-bp-bar="slide"] [data-bp-bar-strip="moving"] [data-bp-bar-far="0"] [data-bp-bar-name] {
  transform: none;
}
[data-bp-bar-strip="moving"] [data-bp-bar-far="1"] [data-bp-bar-name] {
  opacity: 0.8;
}
[data-bp-bar-strip="moving"] [data-bp-bar-far="2"] [data-bp-bar-name] {
  opacity: 0.62;
}
[data-bp-bar-strip="moving"] [data-bp-bar-far="3"] [data-bp-bar-name] {
  opacity: 0.5;
}
[data-bp-bar-strip="moving"] [data-bp-bar-far="4"] [data-bp-bar-name] {
  opacity: 0.42;
}

/* The list under More, and One word's menu. */
[data-bp-bar-layer] {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 40;
}
[data-bp-bar-list] {
  position: absolute;
  box-sizing: border-box;
  width: max-content;
  min-width: 29.63vh;
  max-width: 60vh;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 1.111vh;
  border-radius: 2.778vh;
  background: var(--color-elevated);
  color: var(--color-ink);
  box-shadow: 0 2.2vh 5.6vh rgba(0, 0, 0, 0.5);
  scrollbar-width: none;
}
[data-bp-bar-list]::-webkit-scrollbar {
  display: none;
}
[data-bp-bar-row] {
  display: flex;
  box-sizing: border-box;
  width: 100%;
  height: 5.37vh;
  align-items: center;
  padding: 0 2.222vh;
  border-radius: 1.667vh;
  font-size: 2.593vh;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
}
[data-bp-bar-row] > span {
  opacity: 0.72;
}
[data-bp-bar-on] {
  font-weight: 600;
}
[data-bp-bar-on] > span,
[data-bp-bar-row][data-bp-focus="true"] > span {
  opacity: 1;
}
[data-bp-root] [data-bp-bar-row][data-bp-focus="true"] {
  background: var(--color-ink);
  color: var(--color-canvas);
}
@media (prefers-reduced-motion: reduce) {
  [data-bp-bar-strip],
  [data-bp-bar="apple"] [data-bp-bar-item],
  [data-bp-bar="slide"] [data-bp-bar-name] {
    transition: none;
  }
}
`;
