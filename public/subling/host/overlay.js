/* Subling's overlay over Harbor's player: keeps its line and bar clear of Harbor's controls and
 * tells Harbor what it shows. Runs after mac/mpv-glue.js and before content/main.js. */
(function (g) {
  "use strict";
  const SL = g.SL;
  if (!SL || !g.__slMpv) return;

  // An empty box where Harbor's bottom bar is: Subling measures it like any site's controls.
  const bar = document.createElement("div");
  bar.id = "harbor-bottom";
  bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;height:0;pointer-events:none;opacity:0";
  document.body.appendChild(bar);
  const site = SL.sites && SL.sites.SITES && SL.sites.SITES.find((s) => s.id === "mpv");
  if (site) site.bottom = ["#harbor-bottom"];

  const SHEET =
    ".sl-top{top:calc(10px + var(--harbor-top,0px)) !important;transition:top .2s ease-out}" +
    ".sl-corner{top:calc(10px + var(--harbor-top,0px)) !important}";
  let styled = null;
  function style() {
    const root = SL.hostEl && SL.hostEl() ? SL.root() : null;
    if (!root || root === styled) return;
    styled = root;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(SHEET);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  }

  const chrome = { shown: false, top: 0, bottom: 0 };
  function apply() {
    bar.style.height = chrome.bottom + "px";
    bar.style.opacity = chrome.shown ? "1" : "0";
    const host = SL.hostEl && SL.hostEl();
    if (host) host.style.setProperty("--harbor-top", (chrome.shown ? chrome.top : 0) + "px");
    const p = SL.player;
    if (!p) return;
    const now = performance.now();
    p.awakeUntil = chrome.shown ? Math.max(p.awakeUntil || 0, now + 700) : Math.min(p.awakeUntil || 0, now + 200);
    p._sbAt = 0; // measure the controls again now
    try {
      p.updateChrome();
    } catch {}
  }

  // ---------------------------------------------------------------- subtitles made from the sound
  // made.js asks an offscreen page that Chrome has. Here the Mac listens instead, at the stream
  // itself (src/lib/subling/made.ts), so the video's own sound is never tapped.
  const host = g.parent !== g && g.parent.__sublingHost;
  const Made = SL.Made;
  if (host && Made) {
    Made.can = false;
    host.made.available().then((yes) => (Made.can = yes), () => {});
    Made.ENGINE_NAME.mac = "this Mac";

    const send = SL.send;
    SL.send = (type, data) => (type === "ears.open" ? Promise.resolve({ ok: true }) : send.call(SL, type, data));

    let asked = false;
    /** Words come with the video's own times, and nothing is tapped. */
    const ownTimes = (run, edge) => {
      run.clock.mark(0, 0, 1);
      run.tap = { wake() {}, stop() {}, onLost() {} };
      Object.defineProperty(run, "peak", { get: () => 1, set() {} });
      Object.defineProperty(run, "sent", { get: () => Math.min(run.video.currentTime, edge.until), set() {} });
    };
    const runtime = SL.api.runtime;
    const connect = runtime.connect;
    runtime.connect = (info) => {
      if (!info || info.name !== "subling-ears") return connect.call(runtime, info);
      const listeners = new Set();
      const edge = { until: 0 };
      let stop = null;
      const run = Made.run;
      if (run) ownTimes(run, edge);
      const tell = (m) => {
        if (m.type === "heard") edge.until = m.until;
        else if (m.type === "off") setTimeout(() => Made.run === run && SL.makeSubs.stop());
        else for (const listener of [...listeners]) listener(m);
      };
      return {
        onMessage: { addListener: (listener) => listeners.add(listener) },
        onDisconnect: { addListener() {} },
        postMessage(m) {
          if (m.type === "start") stop = host.made.listen(m.lang, asked, tell);
        },
        disconnect() {
          listeners.clear();
          if (stop) stop();
          stop = null;
        },
      };
    };

    // main.js comes after this file.
    let patched = false;
    g.addEventListener("load", patch);
    function patch() {
      const MS = SL.makeSubs;
      if (patched || !MS) return;
      patched = true;
      const { start, offer } = MS;
      MS.start = function (auto, lang) {
        asked = !auto;
        return start.call(this, auto, lang);
      };
      MS.offer = function () {
        if (host.made.offers()) offer.call(this);
      };
      const rows = SL.Player.prototype.madeRows;
      SL.Player.prototype.madeRows = function () {
        return rows.call(this).replace(" on " + location.hostname.replace(/^www\./, "") + " has none", " in Harbor has none");
      };
    }
  }

  g.__slHarbor = {
    chrome(next) {
      Object.assign(chrome, next);
      style();
      apply();
    },
    /** A key pressed while Harbor has the keyboard. Subling's own listener takes only real ones. */
    key(e) {
      const p = SL.player;
      if (e.key === "Escape" && SL.Card && SL.Card.isOpen()) return SL.Card.close(), true;
      return !!p && (p.onEscKey(e) || p.onKey(e));
    },
    /** Its few keys that come before Harbor's own: the line's, and 1 to 4 over a word. */
    wants(e) {
      const p = SL.player;
      const track = p && p.primary ? p.primary() : null;
      if (!track || !track.cues.length || !SL.S || SL.S.enabled === false) return false;
      if (/^[1-4]$/.test(e.key) && !e.shiftKey && !e.altKey) return !!p.hoveredWord();
      const { keyPrev, keyReplay, keyNext, keyAddLine, keyBookmark } = SL.S;
      return [keyPrev, keyReplay, keyNext, keyAddLine, keyBookmark].some((spec) => spec && SL.keyMatch(e, spec));
    },
    /** Asked a few times a second. */
    status() {
      style();
      const p = SL.player;
      if (p && chrome.shown) p.awakeUntil = Math.max(p.awakeUntil || 0, performance.now() + 700);
      const S = SL.S || {};
      const line = p && p.primary ? p.primary() : null;
      const card = !!(SL.Card && SL.Card.isOpen && SL.Card.isOpen());
      return {
        showing: !!line && S.enabled !== false && S.showSubtitles !== false,
        open: card || !!(p && (p.pop || p.sheetOpen)),
        panel: !!(p && p.panelOpen),
        learning: S.targetLang || "",
        native: S.nativeLang || "",
      };
    },
  };
})(globalThis);
