/** Harbor's theme under Subling's own colour names, for its pages shown inside Harbor. */
const FROM_HARBOR: Record<string, string> = {
  "--bg": "--color-canvas",
  "--bg2": "--color-surface",
  "--bg3": "--color-elevated",
  "--btn": "--color-elevated",
  "--seg-on": "--color-raised",
  "--sl-nav-bg": "--color-surface",
  "--text": "--color-ink",
  "--text2": "--color-ink-muted",
  "--text3": "--color-ink-subtle",
  "--border": "--color-edge",
  "--sep": "--color-edge-soft",
  "--accent": "--color-accent",
  "--accent-soft": "--color-accent-soft",
};

export type SublingTheme = { mode: "light" | "dark"; css: string };

export function sublingTheme(root: HTMLElement = document.documentElement): SublingTheme {
  const style = getComputedStyle(root);
  const lines: string[] = [];
  for (const [name, token] of Object.entries(FROM_HARBOR)) {
    const value = style.getPropertyValue(token).trim();
    if (value) lines.push(`${name}:${value} !important`);
  }
  // Harbor's accents are light on dark and dark on light: text on one takes the page's colour.
  lines.push(
    "--accent-strong:var(--accent) !important",
    "--accent-text:var(--bg) !important",
    "--link:var(--accent) !important",
  );
  const font = style.getPropertyValue("--font-sans").trim();
  return {
    mode: root.dataset.themeMode === "light" ? "light" : "dark",
    css:
      `:root,:root[data-theme]{${lines.join(";")}}` +
      (font ? `html,body{font-family:${font} !important}` : "") +
      // Harbor shows the sections itself (src/views/subling.tsx).
      ":root{--sl-nav-w:0px !important}nav.sl-nav{display:none !important}",
  };
}
