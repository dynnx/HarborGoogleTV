// Runs a Seanime manga provider inside Harbor's plugin sandbox. The sandbox hands
// its plugin `harbor` and nothing else; a Seanime provider expects fetch, LoadDoc,
// CryptoJS and friends as globals. Those live on a stand-in global object that the
// runtime bundle fills and the provider's code is scoped to, so the worker's real
// global object stays frozen and stripped.
//
// Written as ES5-style source text because it runs in the worker, not here. The pieces that are
// exported also carry the stream providers in `lib/addon-formats`.
export const SEANIME_ENV = String.raw`
var env = Object.create(null);
("Object Function Array Number Boolean String Symbol BigInt Date Promise RegExp Error AggregateError " +
 "EvalError RangeError ReferenceError SyntaxError TypeError URIError JSON Math Intl Reflect Proxy Map Set " +
 "WeakMap WeakSet WeakRef FinalizationRegistry ArrayBuffer SharedArrayBuffer Atomics DataView Uint8Array " +
 "Int8Array Uint16Array Int16Array Uint32Array Int32Array Float32Array Float64Array Uint8ClampedArray " +
 "BigUint64Array BigInt64Array NaN Infinity isNaN isFinite parseFloat parseInt decodeURI decodeURIComponent " +
 "encodeURI encodeURIComponent escape unescape crypto").split(" ").forEach(function (name) {
  try { env[name] = Function("return " + name)(); } catch (e) { /* not in this engine */ }
});
// Names the worker itself still answers to, which the provider has no business with.
("postMessage close onmessage onerror addEventListener removeEventListener dispatchEvent location navigator " +
 "document importScripts performance").split(" ").forEach(function (name) { env[name] = undefined; });
env.globalThis = env.self = env.window = env;

var later = setTimeout, decoder = new TextDecoder();
var bodies = Object.create(null), token = 0;
env.__harborPreferences = preferences;
env.__harborLog = function (level, text) { harbor.log(level + ": " + String(text).slice(0, 600)); };
env.__harborTimer = function (id, ms) {
  later(function () { env.__harborFire(id); }, Math.min(Math.max(ms, 0), 60000));
};
env.__harborSleep = function (ms) {
  var until = Date.now() + Math.min(Math.max(ms, 0), 10000);
  while (Date.now() < until) { /* the provider asked to block */ }
};
env.__harborCancel = function () {};
env.__harborBody = function (id) { return bodies[id]; };

function answer(id, error, meta, text) {
  env.__harborFetched(id, error, meta ? JSON.stringify(meta) : null, text);
}

env.__harborFetch = function (id, json) {
  var o = JSON.parse(json), left = [700, 1800];
  if (o.base64) { answer(id, "binary requests aren't supported here"); return; }
  (function ask() {
    harbor.http(o.url, {
      method: o.method, headers: o.headers, body: o.body == null ? undefined : o.body,
      responseType: "base64", redirect: o.redirect, timeoutMs: Math.min(Math.max(o.timeout, 1), 60) * 1000
    }).then(function (res) {
      var plain = o.method === "GET" || o.method === "HEAD";
      // Sites drop the odd request; ask again before the provider sees a failure.
      if (plain && left.length && res.status >= 502 && res.status <= 504) { later(ask, left.shift()); return; }
      if (o.redirect === "error" && res.status >= 300 && res.status < 400) { answer(id, "unexpected redirect"); return; }
      var bytes = Uint8Array.from(atob(res.body || ""), function (c) { return c.charCodeAt(0); });
      token += 1;
      bodies[token] = res.body || "";
      delete bodies[token - 24];
      var at = res.url || o.url;
      answer(id, null, {
        token: token, status: res.status, statusText: "", method: o.method, url: at, redirected: at !== o.url,
        headers: res.headers || {}, cookies: {}, length: bytes.length
      }, decoder.decode(bytes));
    }).catch(function (e) { answer(id, String(e && e.message ? e.message : e)); });
  })();
};

`;

/** Starts the runtime, then the provider's own code, both scoped to the stand-in global object. */
export const SEANIME_LOAD = String.raw`Function("__env", "with (__env) { (function () {\n" + runtime + "\n}).call(__env); }")(env);
Function("__env", "with (__env) {\n" + code + "\n;__env.__harborProvider = function () { return new Provider(); };\n}")(env);

`;

const MANGA_CHECK = String.raw`var built = env.__harborProvider();
["search", "findChapters", "findChapterPages"].forEach(function (method) {
  if (typeof built[method] !== "function") throw new Error("This isn't a manga provider: it has no " + method + "().");
});

`;

/** `ask(method, args)` calls one provider method, on a provider made for that call. */
export const SEANIME_CALLS = String.raw`var calls = Object.create(null), seq = 0, seen = Object.create(null);
env.__harborDone = function (id, error, json) {
  var call = calls[id];
  if (!call) return;
  delete calls[id];
  if (error != null) call.no(new Error(error));
  else call.yes(JSON.parse(json));
};
function ask(method, args) {
  return new Promise(function (yes, no) {
    var id = ++seq;
    calls[id] = { yes: yes, no: no };
    env.__harborCall(id, method, JSON.stringify(args));
  });
}

`;

const MANGA_HOST = String.raw`// Providers are loosely typed: numbers may arrive as text and the reverse.
function text(v) {
  if (typeof v === "number" && isFinite(v)) return String(v);
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
function list(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === "object"; }) : []; }
// "12", "012", "Chapter 12.5 - Title" -> "12", "12", "12.5"
function number(v) {
  var s = text(v);
  if (s === undefined) return undefined;
  if (/^\d+(\.\d+)?$/.test(s)) return String(Number(s));
  var m = /(?:ch(?:apter|ap)?\.?|ep(?:isode)?\.?|#)\s*(\d+(?:\.\d+)?)/i.exec(s);
  return m ? String(Number(m[1])) : undefined;
}
// "Chapter 12 - The Deal" -> "The Deal"
function label(v) {
  var s = text(v);
  if (s === undefined) return undefined;
  return s.replace(/^\s*(?:vol(?:ume)?\.?\s*\d+\s*)?(?:ch(?:apter|ap)?\.?|ep(?:isode)?\.?|#)?\s*\d+(?:\.\d+)?\s*(?:[-–—:|.]\s*|$)/i, "").trim() || undefined;
}
function inOrder(rows) {
  return rows.map(function (row, at) {
    var i = Number(row.index);
    return { row: row, at: at, index: row.index != null && isFinite(i) ? i : at };
  }).sort(function (a, b) { return a.index - b.index || a.at - b.at; }).map(function (x) { return x.row; });
}

harbor.register({
  id: identity.id,
  name: identity.name,
  // A provider has no catalogue to browse. Harbor's own comes from AniList.
  popular: function () { return []; },
  search: function (query, offset) {
    if (offset > 0 || !text(query)) return [];
    return ask("search", [{ query: query, year: 0 }]).then(function (hits) {
      return list(hits).flatMap(function (hit) {
        var id = text(hit.id), title = text(hit.title);
        if (!id || !title) return [];
        var names = (Array.isArray(hit.synonyms) ? hit.synonyms : []).map(text).filter(function (n) { return n && n !== title; });
        var year = Number(hit.year);
        var found = {
          id: id, title: title, altTitle: names[0], altTitles: names, cover: text(hit.image),
          year: year > 0 ? year : undefined
        };
        seen[id] = found;
        return [found];
      });
    });
  },
  detail: function (id) { return seen[id] || null; },
  chapters: function (id) {
    return ask("findChapters", [id]).then(function (rows) {
      return inOrder(list(rows)).flatMap(function (row) {
        var key = text(row.id);
        if (!key) return [];
        return [{
          id: key, chapter: number(row.chapter) || number(row.title), title: label(row.title),
          language: text(row.language), group: text(row.scanlator), publishAt: text(row.updatedAt)
        }];
      });
    });
  },
  pageUrls: function (id) {
    return ask("findChapterPages", [id]).then(function (pages) {
      return inOrder(list(pages)).map(function (page) { return { url: page.url, headers: page.headers }; });
    });
  }
});
`;

const HOST = SEANIME_ENV + SEANIME_LOAD + MANGA_CHECK + SEANIME_CALLS + MANGA_HOST;

/** Settings go into the code's `{{name}}` placeholders, which sit inside strings there. */
export function fillPreferences(code: string, preferences: Record<string, string>): string {
  let out = code;
  for (const [name, value] of Object.entries(preferences)) {
    const safe = value
      .replace(/[\\"'`]/g, "\\$&")
      .replace(/\r?\n/g, "\\n")
      .replace(/\$\{/g, "\\${");
    out = out.split(`{{${name}}}`).join(safe);
  }
  return out;
}

export type ComposeInput = {
  id: string;
  name: string;
  runtime: string;
  /** Plain JavaScript that defines a `Provider` class. */
  code: string;
  preferences?: Record<string, string>;
};

export function composeSeanimeSource(input: ComposeInput): string {
  const preferences = input.preferences ?? {};
  const given = {
    identity: { id: input.id, name: input.name },
    preferences,
    runtime: input.runtime,
    code: fillPreferences(input.code, preferences),
  };
  const lines = Object.entries(given).map(
    ([name, value]) => `var ${name} = ${JSON.stringify(value)};`,
  );
  return `${lines.join("\n")}\n${HOST}`;
}

/** Removes TypeScript's types with the bundled compiler; the rest is JavaScript as it stands. */
export function stripTypes(compiler: string, source: string): string {
  const scope: { __harborStripTypes?: (code: string) => string } = {};
  // Harbor's own bundle, given a stand-in global object; the extension's code is only text to it.
  new Function("globalThis", compiler)(scope);
  if (!scope.__harborStripTypes) throw new Error("The TypeScript reader didn't start.");
  return scope.__harborStripTypes(source);
}
