// The browser pieces a composed plugin leans on, for engines that only have the language itself
// (JavaScriptCore in the iPhone and Apple TV apps). Each one is added to the global object only
// when it is missing, so in the Mac's worker this text changes nothing.
//
// Written as ES5-style source text because it runs inside the plugin sandbox, not here.
export const BARE_PRELUDE = String.raw`
;(function () {
  var G = Function("return this")();
  function need(name, make) {
    if (typeof G[name] !== "undefined") return;
    try { G[name] = make(); } catch (e) { /* a sealed global object keeps what it has */ }
  }
  var ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  need("atob", function () {
    return function atob(value) {
      var s = String(value).replace(/[\t\n\f\r ]+/g, "");
      if (s.length % 4 === 0) s = s.replace(/==?$/, "");
      if (s.length % 4 === 1 || /[^A-Za-z0-9+\/]/.test(s)) throw new Error("atob: not base64");
      var out = [], bits = 0, held = 0;
      for (var i = 0; i < s.length; i++) {
        held = (held << 6) | ALPHABET.indexOf(s.charAt(i));
        bits += 6;
        if (bits >= 8) { bits -= 8; out.push(String.fromCharCode((held >> bits) & 255)); held &= (1 << bits) - 1; }
      }
      return out.join("");
    };
  });
  need("btoa", function () {
    return function btoa(value) {
      var s = String(value), out = [];
      for (var i = 0; i < s.length; i += 3) {
        var a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2);
        if (a > 255 || b > 255 || c > 255) throw new Error("btoa: only single byte text");
        var n = (a << 16) | ((b || 0) << 8) | (c || 0);
        out.push(ALPHABET.charAt(n >> 18) + ALPHABET.charAt((n >> 12) & 63) +
          (i + 1 < s.length ? ALPHABET.charAt((n >> 6) & 63) : "=") +
          (i + 2 < s.length ? ALPHABET.charAt(n & 63) : "="));
      }
      return out.join("");
    };
  });
  need("TextEncoder", function () {
    function TextEncoder() { this.encoding = "utf-8"; }
    TextEncoder.prototype.encode = function (value) {
      var s = unescape(encodeURIComponent(value === undefined ? "" : String(value)));
      var out = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
      return out;
    };
    return TextEncoder;
  });
  need("TextDecoder", function () {
    function TextDecoder(label) {
      var l = String(label || "utf-8").toLowerCase();
      this.encoding = /^(latin1|iso-8859-1|windows-1252|ascii|us-ascii)$/.test(l) ? "windows-1252" : "utf-8";
    }
    TextDecoder.prototype.decode = function (input) {
      if (input == null) return "";
      var b = input instanceof Uint8Array ? input
        : input.buffer ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input);
      var out = [], units = [], i = 0, single = this.encoding !== "utf-8";
      function put(code) {
        if (code > 0xffff) { code -= 0x10000; units.push(0xd800 + (code >> 10), 0xdc00 + (code & 1023)); }
        else units.push(code);
        if (units.length > 4000) { out.push(String.fromCharCode.apply(null, units)); units = []; }
      }
      if (!single && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) i = 3;
      while (i < b.length) {
        var a = b[i++];
        if (single || a < 0x80) { put(a); continue; }
        var more = a >= 0xc2 && a < 0xe0 ? 1 : a >= 0xe0 && a < 0xf0 ? 2 : a >= 0xf0 && a < 0xf5 ? 3 : 0;
        var code = more === 1 ? a & 31 : more === 2 ? a & 15 : a & 7, ok = more > 0, at = i;
        for (var k = 0; ok && k < more; k++) {
          if ((b[at] & 0xc0) !== 0x80) ok = false;
          else code = (code << 6) | (b[at++] & 63);
        }
        if (ok && ((more === 2 && code < 0x800) || (more === 3 && code < 0x10000) || code > 0x10ffff || (code >= 0xd800 && code < 0xe000))) ok = false;
        if (ok) { i = at; put(code); } else put(0xfffd);
      }
      if (units.length) out.push(String.fromCharCode.apply(null, units));
      return out.join("");
    };
    return TextDecoder;
  });
  // With no timer from the host a delay becomes "as soon as possible", and the time limits the
  // composed code keeps for itself are switched off (see "timed" in the host tools).
  need("setTimeout", function () {
    var seq = 0, off = {};
    var sleep = typeof harbor !== "undefined" && harbor && typeof harbor.sleep === "function" ? harbor.sleep : null;
    function setTimeout(fn, ms) {
      var id = ++seq, args = Array.prototype.slice.call(arguments, 2);
      Promise.resolve(sleep ? sleep(Math.max(0, Number(ms) || 0)) : null).then(function () {
        if (off[id]) { delete off[id]; return; }
        if (typeof fn === "function") fn.apply(null, args);
      });
      return id;
    }
    setTimeout.instant = !sleep;
    setTimeout.off = off;
    return setTimeout;
  });
  need("clearTimeout", function () {
    return function clearTimeout(id) { if (id && G.setTimeout.off) G.setTimeout.off[id] = true; };
  });
  need("setInterval", function () {
    return function setInterval(fn, ms) {
      if (G.setTimeout.instant) return 0;
      var state = { id: 0 };
      (function again() { state.id = G.setTimeout(function () { fn(); again(); }, ms); })();
      return state;
    };
  });
  need("clearInterval", function () {
    return function clearInterval(state) { if (state && state.id) G.clearTimeout(state.id); };
  });
  need("URLSearchParams", function () {
    function enc(s) {
      return encodeURIComponent(s).replace(/%20/g, "+").replace(/[!'()~]/g, function (c) { return "%" + c.charCodeAt(0).toString(16).toUpperCase(); });
    }
    function dec(s) { s = s.replace(/\+/g, " "); try { return decodeURIComponent(s); } catch (e) { return s; } }
    function URLSearchParams(init) {
      var list = this._list = [];
      if (init == null) return;
      if (typeof init === "string") {
        init.replace(/^\?/, "").split("&").forEach(function (part) {
          if (!part) return;
          var cut = part.indexOf("=");
          list.push(cut < 0 ? [dec(part), ""] : [dec(part.slice(0, cut)), dec(part.slice(cut + 1))]);
        });
      } else if (init._list) init._list.forEach(function (p) { list.push([p[0], p[1]]); });
      else if (Array.isArray(init)) init.forEach(function (p) { list.push([String(p[0]), String(p[1])]); });
      else Object.keys(init).forEach(function (k) { list.push([k, String(init[k])]); });
    }
    var P = URLSearchParams.prototype;
    P._changed = function () { if (this._owner) this._owner._search(this.toString()); };
    P.get = function (k) { for (var i = 0; i < this._list.length; i++) if (this._list[i][0] === String(k)) return this._list[i][1]; return null; };
    P.getAll = function (k) { return this._list.filter(function (p) { return p[0] === String(k); }).map(function (p) { return p[1]; }); };
    P.has = function (k) { return this.get(k) !== null; };
    P.append = function (k, v) { this._list.push([String(k), String(v)]); this._changed(); };
    P["delete"] = function (k) { for (var i = this._list.length - 1; i >= 0; i--) if (this._list[i][0] === String(k)) this._list.splice(i, 1); this._changed(); };
    P.set = function (k, v) {
      var put = false, name = String(k), value = String(v);
      for (var i = 0; i < this._list.length; i++) {
        if (this._list[i][0] !== name) continue;
        if (put) this._list.splice(i--, 1); else { this._list[i][1] = value; put = true; }
      }
      if (!put) this._list.push([name, value]);
      this._changed();
    };
    P.sort = function () { this._list.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; }); this._changed(); };
    P.forEach = function (fn, self) { this._list.slice().forEach(function (p) { fn.call(self, p[1], p[0], this); }, this); };
    P.keys = function () { return this._list.map(function (p) { return p[0]; })[Symbol.iterator](); };
    P.values = function () { return this._list.map(function (p) { return p[1]; })[Symbol.iterator](); };
    P.entries = P[Symbol.iterator] = function () { return this._list.map(function (p) { return [p[0], p[1]]; })[Symbol.iterator](); };
    P.toString = function () { return this._list.map(function (p) { return enc(p[0]) + "=" + enc(p[1]); }).join("&"); };
    return URLSearchParams;
  });
  need("URL", function () {
    var PORTS = { "http:": "80", "https:": "443", "ws:": "80", "wss:": "443", "ftp:": "21" };
    function tidy(path) {
      var out = [], parts = path.split("/");
      parts.forEach(function (p, i) {
        if (p === "." || /^%2e$/i.test(p)) { if (i === parts.length - 1) out.push(""); return; }
        if (p === "..") { if (out.length > 1) out.pop(); if (i === parts.length - 1) out.push(""); return; }
        out.push(p);
      });
      var done = out.join("/");
      return done.charAt(0) === "/" ? done : "/" + done;
    }
    function safe(text) { return text.replace(/[^\x21-\x7e]|["<>\x60]/g, function (c) { try { return encodeURIComponent(c); } catch (e) { return "%EF%BF%BD"; } }).replace(/%25([0-9A-Fa-f]{2})/g, "%25$1"); }
    function split(text) {
      var m = /^([A-Za-z][A-Za-z0-9+.\-]*:)?(\/\/[^\/?#]*)?([^?#]*)(\?[^#]*)?(#[\s\S]*)?$/.exec(text);
      return { protocol: (m[1] || "").toLowerCase(), host: m[2], path: m[3] || "", search: m[4] || "", hash: m[5] || "" };
    }
    function URL(input, base) {
      var text = String(input).trim().replace(/[\t\r\n]/g, ""), got = split(text), from = null;
      if (PORTS[got.protocol] || (!got.protocol && base != null)) { text = text.replace(/\\/g, "/"); got = split(text); }
      if (!got.protocol) {
        if (base == null) throw new TypeError("Invalid URL: " + input);
        from = base instanceof URL ? base : new URL(base);
      }
      this._auth = "";
      if (from && got.host === undefined) {
        this._p = from._p; this._auth = from._auth; this._host = from._host; this._port = from._port; this._slashes = from._slashes;
        if (!got.path) { this._path = from._path; this._q = got.search || from._q; }
        else {
          this._path = tidy(safe(got.path.charAt(0) === "/" ? got.path : from._path.replace(/[^\/]*$/, "") + got.path));
          this._q = safe(got.search);
        }
      } else {
        this._p = got.protocol || from._p;
        var web = !!PORTS[this._p];
        if (web && got.host === undefined) { var fix = /^\/*([^\/]*)([\s\S]*)$/.exec(got.path); got.host = "//" + fix[1]; got.path = fix[2]; }
        this._slashes = got.host !== undefined;
        var host = (got.host || "").slice(2), at = host.lastIndexOf("@");
        if (at >= 0) { this._auth = host.slice(0, at); host = host.slice(at + 1); }
        var port = /:(\d*)$/.exec(host);
        if (port) host = host.slice(0, port.index);
        this._host = host.toLowerCase();
        this._port = port && port[1] && port[1] !== PORTS[this._p] ? String(Number(port[1])) : "";
        if (web && (!this._host || /[\s<>^|%]/.test(this._host))) throw new TypeError("Invalid URL: " + input);
        this._path = web || this._slashes ? tidy(safe(got.path || "/")) : got.path;
        this._q = safe(got.search);
      }
      if (this._q === "?") this._q = "";
      this._h = got.hash === "#" ? "" : safe(got.hash);
      this.searchParams = new G.URLSearchParams(this._q);
      this.searchParams._owner = this;
    }
    URL.prototype._search = function (text) { this._q = text ? "?" + text : ""; };
    URL.prototype.toString = URL.prototype.toJSON = function () { return this.href; };
    function prop(name, get, set) { Object.defineProperty(URL.prototype, name, { get: get, set: set || function () {}, enumerable: true, configurable: true }); }
    prop("protocol", function () { return this._p; }, function (v) { this._p = String(v).replace(/:?$/, ":").toLowerCase(); });
    prop("username", function () { return this._auth.split(":")[0]; });
    prop("password", function () { return this._auth.split(":").slice(1).join(":"); });
    prop("hostname", function () { return this._host; }, function (v) { this._host = String(v).toLowerCase(); });
    prop("port", function () { return this._port; }, function (v) { this._port = String(v) === PORTS[this._p] ? "" : String(v); });
    prop("host", function () { return this._host + (this._port ? ":" + this._port : ""); }, function (v) {
      var m = /^([^:]*)(?::(\d+))?$/.exec(String(v)); if (m) { this.hostname = m[1]; if (m[2]) this.port = m[2]; }
    });
    prop("origin", function () { return PORTS[this._p] ? this._p + "//" + this.host : "null"; });
    prop("pathname", function () { return this._path; }, function (v) { this._path = tidy(safe(String(v).replace(/^(?!\/)/, "/"))); });
    prop("search", function () { return this._q; }, function (v) {
      this._search(String(v).replace(/^\?/, "")); this.searchParams = new G.URLSearchParams(this._q); this.searchParams._owner = this;
    });
    prop("hash", function () { return this._h; }, function (v) { v = String(v).replace(/^#/, ""); this._h = v ? "#" + v : ""; });
    prop("href", function () {
      return this._p + (this._slashes ? "//" : "") + (this._auth ? this._auth + "@" : "") + this.host + this._path + this._q + this._h;
    }, function (v) { URL.call(this, v); });
    URL.canParse = function (input, base) { try { new URL(input, base); return true; } catch (e) { return false; } };
    return URL;
  });
})();
`;

/** What the three stream hosts share: time keeping, small pools of work, and reading of loose
 * values. Needs `harbor` and the prelude above in scope. */
export const HOST_TOOLS = String.raw`
var timed = !setTimeout.instant;
function note(text) { try { harbor.log(String(text).slice(0, 600)); } catch (e) { /* logging never matters */ } }
function reason(e) { return String(e && e.message ? e.message : e); }
function after(ms) { return new Promise(function (yes) { setTimeout(yes, Math.max(0, ms)); }); }
// The time left for this request, stopping a little early so what was found can still be handed over.
function budgetOf(req) {
  var ms = Number(req && req.budgetMs);
  if (!isFinite(ms) || ms <= 0) ms = 20000;
  return Math.max(1000, ms - Math.min(1500, ms / 5));
}
/** The work, or whatever "soFar" holds once the time is up. A late failure is not reported. */
function within(work, ms, soFar) {
  if (!timed) return work;
  var over = false;
  return new Promise(function (yes, no) {
    work.then(function (v) { over = true; yes(v); }, function (e) { if (!over) { over = true; no(e); } });
    after(ms).then(function () {
      if (over) return;
      over = true;
      var held = soFar();
      if (held && held.length) yes(held); else no(new Error("timed out"));
    });
  });
}
/** Runs "each" over the list a few at a time. Never rejects: failures come back beside the answers. */
function pool(list, size, each) {
  var out = { values: [], errors: [] }, next = 0;
  function worker() {
    if (next >= list.length) return Promise.resolve();
    var at = next++;
    return Promise.resolve().then(function () { return each(list[at], at); }).then(function (v) {
      out.values[at] = v;
    }, function (e) { out.errors.push(reason(e)); }).then(worker);
  }
  var workers = [];
  for (var i = 0; i < Math.min(size, list.length); i++) workers.push(worker());
  return Promise.all(workers).then(function () { return out; });
}
function words(v) {
  if (typeof v === "number" && isFinite(v)) return String(v);
  return typeof v === "string" && v.trim() ? v.trim() : "";
}
function rows(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === "object"; }) : []; }
function isWeb(url) { return /^https?:\/\/[^\s]+$/i.test(url); }
function qualityIn() {
  for (var i = 0; i < arguments.length; i++) {
    var t = words(arguments[i]);
    // A bare number only counts in a short label ("1080", "HLS 720"); names need the "p".
    var m = /(?:^|[^0-9])(2160|1440|1080|720|576|540|480|360|240)\s*p(?![a-z0-9])/i.exec(t) ||
      /\d{3,4}\s*x\s*(2160|1440|1080|720|576|540|480|360|240)(?![0-9])/i.exec(t) ||
      (t.length <= 12 ? /(?:^|[^0-9])(2160|1440|1080|720|576|540|480|360|240)(?![0-9])/.exec(t) : null);
    if (m) return m[1] + "p";
    if (/\b(4k|uhd)\b/i.test(t)) return "2160p";
    if (/\b(fhd|full\s*hd)\b/i.test(t)) return "1080p";
  }
  return undefined;
}
/** Plain text headers only, the later maps winning over the earlier ones whatever their case. */
function headersOf() {
  var out = {}, names = {};
  for (var i = 0; i < arguments.length; i++) {
    var map = arguments[i];
    if (!map || typeof map !== "object") continue;
    Object.keys(map).forEach(function (k) {
      var v = words(map[k]);
      if (!v) return;
      var low = k.toLowerCase();
      if (names[low]) delete out[names[low]];
      names[low] = k;
      out[k] = v;
    });
  }
  return Object.keys(out).length ? out : undefined;
}
function siteOf(url) { var m = /^https?:\/\/[^\/?#]+/i.exec(words(url)); return m ? m[0] : ""; }
`;
