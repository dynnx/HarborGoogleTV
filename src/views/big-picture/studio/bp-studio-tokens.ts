// Studio rules for Big Picture, appended to BP_TOKENS. Everything here is behind
// data-bp-studio, so Harbor classic and kids profiles never match a line of it.
// Colours come from the theme, so every other theme recolours Studio.
// No backticks inside, no :has() (see bp-tokens.ts) and no :is() (Chrome 88, the oldest TVs run 87).
export const BP_STUDIO_TOKENS = `
[data-bp-root][data-bp-studio] {
  --bp-void: var(--color-canvas);
  --bp-panel: var(--color-surface);
  --bp-panel-2: var(--color-elevated);
  --bp-glass: color-mix(in srgb, var(--color-ink) 6%, transparent);
  --bp-edge: var(--color-edge);
  --bp-edge-2: color-mix(in srgb, var(--color-ink) 15%, transparent);
  --bp-on: rgba(255, 255, 255, 0.14);
  --bp-touch: var(--color-ink);
  --bp-focus-stroke: var(--color-ink);
  --bp-focus-face: var(--color-raised);
  --font-mono: var(--font-sans);
  --font-weight-bold: 600;
  --font-weight-extrabold: 600;
  --font-weight-black: 600;

  --bp-r-xs: 10px;
  --bp-r-sm: 10px;
  --bp-r-md: 10px;
  --bp-r-lg: 12px;
  --bps-r-dialog: 16px;

  --bp-ease: cubic-bezier(0.16, 1, 0.3, 1);
  --bp-dur-fast: 150ms;
  --bp-dur: 220ms;
  --bp-dur-slow: 260ms;
  --bp-focus-dur: 170ms;
  --bp-focus-dwell: 0ms;

  --bp-row-gap: clamp(26px, 4.4vh, 48px);
  /* Christmas Picks: how much of its picture shows above its heading. */
  --bp-feast-top: clamp(52px, 11vh, 140px);
  --bp-track-gap: calc(clamp(12px, 1.1vw, 22px) * var(--bp-up, 1));
  --bp-row-title: calc(clamp(19px, 2.9vh, 32px) * var(--bp-up, 1));
  --bp-detail-heading: var(--bp-row-title);

  /* The cursor: a solid ring with a gap, so it reads on white art and beside a white pill. */
  --bps-ring: 0 0 0 2px var(--color-canvas), 0 0 0 5px var(--color-ink);
  --bps-ring-inside: inset 0 0 0 3px var(--color-ink), inset 0 0 0 5px var(--color-canvas);
  --bps-on-ink-muted: color-mix(in srgb, var(--color-canvas) 72%, var(--color-ink));
}

/* In a window the header keeps its full height, so less is left for the Christmas picture. */
[data-bp-root][data-bp-studio]:not([data-bp-tv]) {
  --bp-feast-top: clamp(24px, 3.4vh, 60px);
}

/* Near black has its own quietest text and a pure white main button. Every other theme's
   quietest text is too faint for a sofa, so it is made from the quiet one. */
html:not([data-theme-preset="studio"]) [data-bp-root][data-bp-studio] {
  --color-ink-subtle: color-mix(in srgb, var(--color-ink-muted) 84%, var(--color-canvas));
}
html[data-theme-preset="studio"] [data-bp-root][data-bp-studio] .bg-ink.text-canvas {
  background-color: var(--color-accent);
}

/* Row headings stand over the page's picture, which can be bright right there. */
[data-bp-root][data-bp-studio] .bp-row-title,
[data-bp-root][data-bp-studio] [data-bp-head-tabs] [data-bps="tab"],
[data-bp-root][data-bp-studio] [data-bp-row-see-all] {
  text-shadow: 0 0 3px var(--bp-void), 0 0 10px var(--bp-void), 0 0 10px var(--bp-void);
}
[data-bp-root][data-bp-studio] [data-bp-head-tabs] [data-bps="tab"][data-bp-focus="true"],
[data-bp-root][data-bp-studio] [data-bp-row-see-all][data-bp-focus="true"] {
  text-shadow: none;
}
[data-bp-root][data-bp-studio] [data-bp-row-see-all]:not([data-bp-focus="true"]) {
  color: var(--color-ink-muted);
}
[data-bp-root][data-bp-studio] [data-bp-row-see-all] {
  font-size: clamp(14px, 2vh, 22px);
}

/* Below the first row the header is one line: the title in words. A logo is unreadable that small. */
[data-bp-root][data-bp-studio] [data-bp-hero-short] {
  display: none;
  max-width: 620px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
  color: var(--color-ink);
  text-shadow: 0 1px 12px rgba(0, 0, 0, 0.6);
}
[data-bp-root][data-bp-studio][data-bp-tv] [data-bp-hero-mode="slim"] [data-bp-hero-short],
[data-bp-root][data-bp-studio][data-bp-tv] [data-bp-anime-hero="slim"] [data-bp-hero-short] {
  display: block;
}
[data-bp-root][data-bp-studio][data-bp-tv] [data-bp-hero-mode="slim"] [data-bp-hero-logo],
[data-bp-root][data-bp-studio][data-bp-tv] [data-bp-hero-mode="slim"] [data-bp-hero-title],
[data-bp-root][data-bp-studio][data-bp-tv] [data-bp-anime-hero="slim"] [data-bp-anime-logo] {
  display: none;
}

/* Cards */
[data-bp-root][data-bp-studio] [data-bp-tile]:not([class*="rounded-full"]) {
  border-radius: var(--bp-r-md);
}
[data-bp-root][data-bp-studio] [data-bp-tile][data-bp-focus="true"] {
  transition-property: transform, background-color;
  transition-duration: var(--bp-focus-dur), var(--bp-dur-fast);
  transition-delay: 0ms;
  box-shadow: var(--bps-ring);
}
[data-bp-root][data-bp-studio] [data-bp-tile][data-bp-focus="true"]::after {
  box-shadow: none;
}
/* For a card in a box that would cut the outside ring off. */
[data-bp-root][data-bp-studio] [data-bp-tile][data-bp-ring="inside"][data-bp-focus="true"] {
  box-shadow: none;
}
[data-bp-root][data-bp-studio] [data-bp-tile][data-bp-ring="inside"][data-bp-focus="true"]::after {
  box-shadow: var(--bps-ring-inside);
}
[data-bp-root][data-bp-studio] [data-bp-tile][data-bp-focus="true"][data-bp-press="true"] {
  transition-duration: var(--bp-press-dur);
}
[data-bp-root][data-bp-studio] [data-bp-tile-caption] {
  color: var(--color-ink);
  font-size: clamp(14.5px, 2.1vh, 22px);
}

/* Chips: the chosen one is a plain white pill, the one under the remote also has the ring. */
[data-bp-root][data-bp-studio] [data-bp-chip][aria-pressed="true"],
[data-bp-root][data-bp-studio] [data-bp-chip][aria-checked="true"],
[data-bp-root][data-bp-studio] [data-bp-chip][aria-selected="true"] {
  background: var(--color-ink);
  color: var(--color-canvas);
  border-color: transparent;
}
[data-bp-root][data-bp-studio] [data-bp-chip][data-bp-focus="true"] {
  box-shadow: var(--bps-ring);
}
[data-bp-root][data-bp-studio] [data-bp-chip][data-bp-ring="inside"][data-bp-focus="true"] {
  box-shadow: var(--bps-ring-inside);
}
[data-bp-root][data-bp-studio] [data-bp-top-bar] [data-bp-chip][data-bp-focus="true"] {
  box-shadow: none;
}
/* Beside a row title there is no room for a ring: a slim white pill, its 44px box cut down. */
[data-bp-root][data-bp-studio] [data-bp-row-see-all][data-bp-focus="true"] {
  box-shadow: none;
  clip-path: inset(7px 2px round 999px);
}
[data-bp-root][data-bp-studio] .bp-chip {
  font-weight: 500;
  transition-property: transform, background-color, color;
  transition-timing-function: var(--bp-ease);
}
[data-bp-root][data-bp-studio] .bp-chip:not([data-bp-focus="true"]):not([aria-pressed="true"]) {
  background: var(--color-elevated);
  border-color: transparent;
  color: var(--color-ink-muted);
}
/* A dialog has the chip colour itself, so chips and fields in one go a step lighter. */
[data-bp-root][data-bp-studio] [data-bp-dialog] .bp-chip:not([data-bp-focus="true"]):not([aria-pressed="true"]),
[data-bp-root][data-bp-studio] [data-bp-dialog] .bp-field-box {
  background: var(--color-raised);
}
[data-bp-root][data-bp-studio] .bp-chip[data-bp-focus="true"] {
  transform: scale(1.03);
}
[data-bp-root][data-bp-studio] [data-bp-key][data-bp-focus="true"] {
  box-shadow: none;
}

/* Text inside anything that turned white. */
[data-bp-root][data-bp-studio] [data-bp-chip][aria-pressed="true"] .text-ink,
[data-bp-root][data-bp-studio] [data-bp-chip][aria-checked="true"] .text-ink,
[data-bp-root][data-bp-studio] [data-bp-chip][aria-selected="true"] .text-ink,
[data-bp-root][data-bp-studio] [data-bp-chip][data-bp-focus="true"] .text-ink,
[data-bp-root][data-bp-studio] .bp-solid .text-ink,
[data-bp-root][data-bp-studio] .bp-act[data-bp-focus="true"] .text-ink,
[data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"] .text-ink {
  color: inherit;
}
[data-bp-root][data-bp-studio] [data-bp-chip][aria-pressed="true"] .text-ink-muted,
[data-bp-root][data-bp-studio] [data-bp-chip][aria-pressed="true"] .text-ink-subtle,
[data-bp-root][data-bp-studio] [data-bp-chip][aria-checked="true"] .text-ink-muted,
[data-bp-root][data-bp-studio] [data-bp-chip][aria-checked="true"] .text-ink-subtle,
[data-bp-root][data-bp-studio] [data-bp-chip][aria-selected="true"] .text-ink-muted,
[data-bp-root][data-bp-studio] [data-bp-chip][aria-selected="true"] .text-ink-subtle,
[data-bp-root][data-bp-studio] [data-bp-chip][data-bp-focus="true"] .text-ink-muted,
[data-bp-root][data-bp-studio] [data-bp-chip][data-bp-focus="true"] .text-ink-subtle,
[data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"] .text-ink-muted,
[data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"] .text-ink-subtle {
  color: var(--bps-on-ink-muted);
}
/* A grey badge keeps its own dark pill on a white row, so its text stays light. */
[data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"] .bps-badge-neutral,
[data-bp-root][data-bp-studio] [data-bp-chip] .bps-badge-neutral.text-ink {
  color: var(--color-ink);
}

/* Actions. bp-solid is the one white pill on a page; data-bp-tone="secondary" makes it grey. */
[data-bp-root][data-bp-studio] .bp-solid {
  border-radius: 9999px;
  background: var(--color-ink);
  color: var(--color-canvas);
  font-weight: 600;
}
[data-bp-root][data-bp-studio] .bp-solid[data-bp-tone="secondary"]:not([data-bp-focus="true"]) {
  background: var(--color-raised);
  color: var(--color-ink);
}
[data-bp-root][data-bp-studio] .bp-act[data-bp-focus="true"] {
  transform: scale(1.04);
  box-shadow: var(--bps-ring);
}

/* The parts in this folder. data-bps names the kind of control. */
[data-bp-root][data-bp-studio] [data-bps] {
  transition-property: transform, background-color, color;
  transition-duration: var(--bp-dur-fast);
  transition-timing-function: var(--bp-ease);
}
[data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"] {
  background: var(--color-ink);
  color: var(--color-canvas);
}
[data-bp-root][data-bp-studio] [data-bps="pill"][data-bp-focus="true"] {
  transform: scale(1.05);
  box-shadow: var(--bps-ring);
}
[data-bp-root][data-bp-studio] [data-bps="tab"][data-bp-focus="true"] {
  transform: scale(1.04);
}
[data-bp-root][data-bp-studio] [data-bps="row"][data-bp-focus="true"] {
  transform: scale(1.008);
}
[data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"][data-bp-press="true"] {
  transform: scale(0.98);
}
[data-bp-root][data-bp-studio] [data-bps-line] {
  background: var(--color-ink);
}
[data-bp-root][data-bp-studio] [data-bps="tab"][data-bp-focus="true"] [data-bps-line] {
  opacity: 0;
}
[data-bp-root][data-bp-studio] [data-bps-switch] {
  background: var(--color-raised);
}
[data-bp-root][data-bp-studio] [data-bps-switch="on"] {
  background: var(--color-ink);
}
[data-bp-root][data-bp-studio] [data-bps-knob] {
  background: var(--color-ink-muted);
  transition: transform var(--bp-dur-fast) var(--bp-ease);
}
[data-bp-root][data-bp-studio] [data-bps-switch="on"] [data-bps-knob] {
  background: var(--color-canvas);
}
[data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"] [data-bps-switch] {
  background: color-mix(in srgb, var(--color-canvas) 30%, var(--color-ink));
}
[data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"] [data-bps-switch="on"] {
  background: var(--color-canvas);
}
[data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"] [data-bps-knob] {
  background: var(--color-ink);
}

/* Text */
[data-bp-root][data-bp-studio] .bp-row-title {
  font-weight: 600;
  letter-spacing: -0.01em;
}
[data-bp-root][data-bp-studio] .bp-eyebrow {
  font-size: clamp(13px, 1.85vh, 20px);
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
  color: var(--color-ink-muted);
}
[data-bp-root][data-bp-studio] .bp-page-title {
  font-size: clamp(26px, 4vh, 46px);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.02em;
}

/* Dialogs */
[data-bp-root][data-bp-studio] .bp-dialog-scrim {
  background: rgba(0, 0, 0, 0.7);
}
[data-bp-root][data-bp-studio] .bp-dialog-panel {
  border-radius: var(--bps-r-dialog);
  background: var(--color-elevated);
}
[data-bp-root][data-bp-studio] .bp-dialog-panel > div > h2 {
  font-size: clamp(22px, 3.2vh, 34px);
}
[data-bp-root][data-bp-studio] .bp-dialog-panel > div > p {
  font-size: clamp(15px, 2.1vh, 22px);
  color: var(--color-ink-muted);
}
[data-bp-root][data-bp-studio] .bp-dialog-button {
  border-radius: 9999px;
  border-color: transparent;
  font-size: clamp(15px, 2.1vh, 22px);
}
[data-bp-root][data-bp-studio] .bp-dialog-button:not([data-bp-focus="true"]) {
  background: var(--color-raised);
  color: var(--color-ink);
}

/* Key hints */
[data-bp-root][data-bp-studio] .bp-hint-scrim {
  height: 130%;
}
[data-bp-root][data-bp-studio] [data-bp-page-status] {
  transition: opacity 160ms var(--bp-ease);
}
[data-bp-root][data-bp-studio][data-bp-past-top] [data-bp-page-status] {
  opacity: 0;
}
/* Its own backing, so the words stay readable over cards and tables. */
[data-bp-root][data-bp-studio] [data-bp-hints] {
  margin-inline-end: -14px;
  border-radius: 9999px;
  padding: 7px 14px;
  background: color-mix(in srgb, var(--color-canvas) 86%, transparent);
}
[data-bp-root][data-bp-studio] [data-bp-hint-chip] {
  font-weight: 500;
}
[data-bp-root][data-bp-studio] span.bp-hint-key {
  background: var(--color-raised);
  color: var(--color-ink-muted);
}

/* A short window that is not a television, such as 1280x720: the picture at the top gets
   what is left over a whole row of posters, so the row stands clear of the key hints. */
@media (max-height: 799.98px) {
  [data-bp-root][data-bp-studio]:not([data-bp-tv]) [data-bp-hero-mode] [data-bp-hero-box] {
    height: clamp(92px, calc(100vh - 17.8vw - 218px), 420px);
  }
  [data-bp-root][data-bp-studio]:not([data-bp-tv]) [data-bp-hero-mode] [data-bp-hero-copy],
  [data-bp-root][data-bp-studio]:not([data-bp-tv]) [data-bp-hero-mode] [data-bp-band-copy] {
    padding-bottom: 16px;
  }
  [data-bp-root][data-bp-studio]:not([data-bp-tv]) [data-bp-hero-mode] [data-bp-hero-logo] {
    max-height: 76px;
  }
  [data-bp-root][data-bp-studio]:not([data-bp-tv]) [data-bp-hero-mode] [data-bp-hero-title] {
    font-size: 32px;
    -webkit-line-clamp: 1;
  }
  [data-bp-root][data-bp-studio]:not([data-bp-tv]) [data-bp-hero-mode] [data-bp-hero-mark] {
    display: none;
  }
  [data-bp-root][data-bp-studio]:not([data-bp-tv]) [data-bp-hero-mode] [data-bp-hero-meta],
  [data-bp-root][data-bp-studio]:not([data-bp-tv]) [data-bp-hero-mode] [data-bp-hero-desc] {
    margin-top: 8px;
  }
}
@media (max-height: 620px) {
  [data-bp-root][data-bp-studio]:not([data-bp-tv]) [data-bp-hero-mode] [data-bp-hero-desc] {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  [data-bp-root][data-bp-studio] [data-bp-tile][data-bp-focus="true"],
  [data-bp-root][data-bp-studio] [data-bp-tile][data-bp-focus="true"][data-bp-press="true"],
  [data-bp-root][data-bp-studio] .bp-chip[data-bp-focus="true"],
  [data-bp-root][data-bp-studio] .bp-act[data-bp-focus="true"],
  [data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"],
  [data-bp-root][data-bp-studio] [data-bps][data-bp-focus="true"][data-bp-press="true"] {
    transform: none;
  }
}
`;
