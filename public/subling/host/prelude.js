/* Harbor's side of every Subling page (engine, pages, the overlay over the video). Loaded before
 * ios/shim.js: says which kind of page this is and hands the shim's requests to Harbor, the parent
 * window (src/lib/subling/host.ts). */
(function (g) {
  "use strict";
  const kind = document.currentScript.dataset.kind;
  const host = g.parent !== g && g.parent.__sublingHost;
  g.__SL_CTX = { kind, platform: "mac", manifest: g.__slManifest };
  if (!host) return;
  g.__slHandlers = {
    sl: { postMessage: (body) => host.request(kind, g, body) },
    mpv: { postMessage: (body) => host.player(g, body) },
  };
  if (kind === "engine") return;

  // Links to the web open in the browser, never inside Harbor.
  const web = (url) => /^https?:/.test(url) && new URL(url).host !== location.host;
  document.addEventListener(
    "click",
    (e) => {
      const a = e.target.closest && e.target.closest("a[href]");
      if (!a || !web(a.href)) return;
      e.preventDefault();
      host.openExternal(a.href);
    },
    true,
  );
  g.open = (url) => {
    const full = new URL(String(url), location.href).href;
    if (web(full)) host.openExternal(full);
    else if (kind === "page") location.href = full;
    return null;
  };

  // The web view has no confirm() or alert(). Harbor asks instead; after a yes the same click is
  // made again, and this time the same question, asked at once or a moment later, gets true.
  let clicked = null;
  let approved = null;
  document.addEventListener("click", (e) => (clicked = e.composedPath()[0]), true);
  g.alert = (text) => void host.ask(String(text), true);
  g.confirm = (text) => {
    if (approved && approved.text === text && Date.now() < approved.until) {
      approved = null;
      return true;
    }
    const target = clicked;
    host.ask(String(text), false).then((ok) => {
      if (!ok || !target || !target.isConnected) return;
      approved = { text, until: Date.now() + 4000 };
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, cancelable: true }));
    });
    return false;
  };
  if (kind !== "page") return;

  // Harbor's theme: its colours under Subling's names, light or dark to match.
  const root = document.documentElement;
  const sheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  let mode = "";
  g.__slTheme = () => {
    const theme = host.theme();
    mode = theme.mode;
    sheet.replaceSync(theme.css);
    if (root.dataset.theme !== mode) root.dataset.theme = mode;
  };
  g.__slTheme();
  new MutationObserver(() => {
    if (mode && root.dataset.theme !== mode) root.dataset.theme = mode;
  }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  g.addEventListener("hashchange", () => host.navigated(g));
  document.addEventListener("DOMContentLoaded", () => host.navigated(g));
})(globalThis);
