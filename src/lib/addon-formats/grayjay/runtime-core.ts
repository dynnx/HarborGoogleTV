/** Runs a Grayjay plugin, whose HTTP calls return at once, over a bridge that may only answer later.
 *
 *  A call runs in a "world": one evaluation of the script plus its own clock, random numbers, cookies
 *  and timers. When the script asks for a page nobody has fetched yet, the run is abandoned, the page
 *  is fetched, and the same steps run again in a new world that already knows the answer. Pagers keep
 *  the list of steps that led to them, so "next page" can be repeated the same way. */
export const CORE_SOURCE = String.raw`
var BUILTINS = [
  "Object", "Array", "Number", "Boolean", "String", "Symbol", "BigInt", "Promise", "RegExp", "JSON", "Intl", "Reflect", "Proxy",
  "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "AggregateError",
  "Map", "Set", "WeakMap", "WeakSet", "WeakRef", "ArrayBuffer", "DataView", "Int8Array", "Uint8Array", "Uint8ClampedArray",
  "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array", "BigInt64Array", "BigUint64Array",
  "parseInt", "parseFloat", "isNaN", "isFinite", "NaN", "Infinity", "encodeURIComponent", "decodeURIComponent", "encodeURI",
  "decodeURI", "escape", "unescape"
];
var FAST = BUILTINS.concat(["Math", "Date", "Function", "URL", "URLSearchParams", "TextEncoder", "TextDecoder"]);
var REAL = (function () {
  var out = {};
  BUILTINS.forEach(function (name) { try { out[name] = new Function("return " + name)(); } catch (e) { out[name] = undefined; } });
  return out;
})();
var RealDate = Date, RealMath = Math, RealFunction = Function;
var realEval = eval;
var SUSPEND = { suspended: true };
var BASE_LIFE_MS = 15 * 60 * 1000;
var MAX_SESSIONS = 16, LIVE_WORLDS = 3;

function makeRandom(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    var t = RealMath.imul(a ^ (a >>> 15), 1 | a);
    t = (t + RealMath.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function readSettings(config, given) {
  var out = {};
  var read = function (value) {
    if (typeof value !== "string") return value;
    if (!/^(true|false|null|-?\d+(\.\d+)?)$/.test(value)) return value;
    try { return JSON.parse(value); } catch (e) { return value; }
  };
  (Array.isArray(config.settings) ? config.settings : []).forEach(function (s) {
    if (!s || !s.variable || /^header$/i.test(String(s.type || ""))) return;
    var value = given && given[s.variable] !== undefined ? given[s.variable] : s.default;
    if (value !== undefined) out[s.variable] = read(value);
  });
  return out;
}

function copy(value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); }
function str(value) { return value == null ? "" : String(value); }
function num(value) {
  if (value == null || value === "") return null;
  var n = Number(value);
  return isFinite(n) ? n : null;
}

function createRuntime(host, scriptText, meta) {
  var config = meta.config || {};
  var settings = readSettings(config, meta.settings);
  var savedState = typeof meta.savedState === "string" ? meta.savedState : null;
  var packages = Array.isArray(config.packages) ? config.packages : [];
  var maxRounds = meta.maxRounds || 60, maxRequests = meta.maxRequests || 200;
  var syncHttp = typeof host.httpSync === "function";
  var say = function (args) { try { host.log.apply(null, args.map(function (a) { return typeof a === "string" ? a.slice(0, 2000) : a instanceof Error ? a.message : shorten(a); })); } catch (e) {} };
  var shorten = function (a) { try { var s = JSON.stringify(a); return s === undefined ? String(a) : s.slice(0, 2000); } catch (e) { return String(a); } };
  var compiled = null, base = null, baseWork = null, sessions = new Map(), sessionCount = 0;

  function compile() {
    if (!compiled) compiled = new RealFunction("$scope", "$builtins",
      "with ($scope) { return (function (" + FAST.join(",") + ") { return (function () {\n" + scriptText +
      "\n;return typeof source === 'undefined' ? undefined : source;\n}).call(this); }).apply($scope.globalThis, $builtins); }");
    return compiled;
  }

  // ---- one world -------------------------------------------------------------------------------

  function makeWorld(records) {
    var w = { records: records, seen: Object.create(null), missing: [], suspended: false, dead: false, now: 0, random: makeRandom(1), timers: [], timerId: 0, source: null, K: makeClasses(), described: null };
    var K = w.K;
    var tick = function () { w.now += 1; return w.now; };

    var FakeDate = function Date() {
      var args = Array.prototype.slice.call(arguments);
      if (!new.target) return new RealDate(tick()).toString();
      var made = args.length ? Reflect.construct(RealDate, args) : new RealDate(tick());
      if (new.target !== FakeDate) Object.setPrototypeOf(made, new.target.prototype);
      return made;
    };
    FakeDate.prototype = RealDate.prototype;
    FakeDate.now = tick; FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC;

    var FakeMath = {};
    Object.getOwnPropertyNames(RealMath).forEach(function (k) { FakeMath[k] = RealMath[k]; });
    FakeMath.random = function () { return w.random(); };

    // Site scripts that a plugin runs while it works must see this world's clock and names too. Plugins
    // do this whatever their allowEval says, and it reaches nothing the plugin could not reach itself.
    var FakeFunction = function Function() {
      var parts = Array.prototype.slice.call(arguments).map(String), body = parts.pop() || "";
      return new RealFunction("$scope", "with ($scope) { return (function anonymous(" + parts.join(",") + "\n) {\n" + body + "\n}); }")(proxy);
    };
    FakeFunction.prototype = RealFunction.prototype;

    var setTimer = function (fn, ms, every) {
      var id = ++w.timerId, rest = Array.prototype.slice.call(arguments, 3);
      w.timers.push({ id: id, at: w.now + (num(ms) || 0), every: every ? RealMath.max(1, num(ms) || 1) : 0, fn: fn, args: rest });
      return id;
    };
    var clearTimer = function (id) { w.timers = w.timers.filter(function (t) { return t.id !== id; }); };
    w.fireTimer = function () {
      if (!w.timers.length) return false;
      var next = w.timers.reduce(function (a, b) { return b.at < a.at ? b : a; });
      w.now = RealMath.max(w.now, next.at);
      if (next.every) next.at = w.now + next.every; else clearTimer(next.id);
      if (typeof next.fn === "function") next.fn.apply(undefined, next.args);
      return true;
    };

    var uuid = function () {
      return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
        var r = (w.random() * 16) | 0;
        return (c === "x" ? r : (r & 3) | 8).toString(16);
      });
    };
    // What a plugin prints after a missing answer is about our own signal, and the replay prints it again.
    var print = function () { if (!w.suspended) say(Array.prototype.slice.call(arguments)); };
    var quiet = function () {};

    var http = makeHttp(w, K);
    var scope = Object.create(null);
    BUILTINS.forEach(function (name) { scope[name] = REAL[name]; });
    Object.keys(K).forEach(function (name) { scope[name] = K[name]; });
    var conf = copy(config);
    Object.assign(scope, {
      source: {}, plugin: { config: conf }, IS_TESTING: false, http: http, log: print,
      console: { log: print, info: print, warn: print, error: print, debug: print, trace: print },
      domParser: { parseFromString: function (html) { return parseHtml(html); } },
      utility: {
        toBase64: function (v) { return base64Encode(toBytes(v)); },
        fromBase64: function (v) { return base64Decode(v); },
        md5: function (v) { return md5(toBytes(v)); },
        md5String: function (v) { return hex(md5(toBytes(v))); },
        sha256: function (v) { return sha256(toBytes(v)); },
        sha256String: function (v) { return hex(sha256(toBytes(v))); },
        randomUUID: uuid
      },
      bridge: {
        buildPlatform: "desktop", buildVersion: 300, buildFlavor: "stable",
        // 1 tells plugins the app has no request executors, so they offer plain stream addresses.
        buildSpecVersion: 1,
        supportedFeatures: ["HttpBatchClient", "Async"],
        isLoggedIn: function () { return false; }, renewAuth: function () { return false; },
        hasPackage: function (name) { return packages.indexOf(String(name)) >= 0; },
        getHardwareCodecs: function () { return []; },
        toast: print, log: print, devSubmit: quiet, dispose: quiet, throwTest: quiet,
        sleep: function (ms) { w.now += RealMath.max(0, num(ms) || 0); },
        setTimeout: function (fn, ms) { return setTimer(fn, ms, false); }, clearTimeout: clearTimer
      },
      Date: FakeDate, Math: FakeMath, Function: FakeFunction, eval: realEval,
      URL: UrlImpl, URLSearchParams: SearchParamsImpl, TextEncoder: TextEncoderImpl, TextDecoder: TextDecoderImpl,
      btoa: function (text) {
        var s = String(text), bytes = new Uint8Array(s.length);
        for (var i = 0; i < s.length; i++) {
          if (s.charCodeAt(i) > 255) throw new Error("btoa: text holds characters outside Latin-1");
          bytes[i] = s.charCodeAt(i);
        }
        return base64Encode(bytes);
      },
      atob: function (text) { return binaryString(base64Decode(text)); },
      setTimeout: function (fn, ms) { return setTimer.apply(null, [fn, ms, false].concat(Array.prototype.slice.call(arguments, 2))); },
      setInterval: function (fn, ms) { return setTimer.apply(null, [fn, ms, true].concat(Array.prototype.slice.call(arguments, 2))); },
      clearTimeout: clearTimer, clearInterval: clearTimer,
      // Worlds are thrown away whole, so nothing is ever waiting to be told that memory was freed.
      FinalizationRegistry: function FinalizationRegistry() { this.register = quiet; this.unregister = function () { return false; }; },
      queueMicrotask: function (fn) { Promise.resolve().then(fn); }
    });
    // Browser-like networking is only promised to plugins that cannot do without the package: the
    // optional ones have their own plain fallback, which is what they should use here.
    if (packages.indexOf("HttpImp") >= 0) scope.httpimp = http;
    var proxy = new Proxy(scope, {
      has: function (target, key) { return typeof key === "string" && key !== "$scope" && key !== "$builtins"; },
      get: function (target, key) { return target[key]; }
    });
    scope.globalThis = scope.window = scope.self = scope.global = proxy;

    w.start = function () {
      var run = compile();
      w.source = run(proxy, FAST.map(function (name) { return scope[name]; })) || scope.source;
      if (!w.source || typeof w.source !== "object") throw new Error("The script sets up no source.");
      if (typeof w.source.enable === "function") return w.source.enable(conf, copy(settings), savedState);
      return undefined;
    };
    return w;
  }

  // ---- http ------------------------------------------------------------------------------------

  function cleanHeaders(headers) {
    var out = {};
    if (headers && typeof headers === "object") {
      for (var k of Object.keys(headers)) {
        var v = headers[k];
        if (v == null) continue;
        out[k] = Array.isArray(v) ? v.join(", ") : String(v);
      }
    }
    return out;
  }
  function headerName(headers, name) { return Object.keys(headers).find(function (k) { return k.toLowerCase() === name; }); }

  function takeCookies(jar, response, mayAdd) {
    var raw = response.headers["set-cookie"];
    if (!raw) return;
    var fromHost = "";
    try { fromHost = new UrlImpl(response.url).hostname; } catch (e) { return; }
    String(raw).split("\n").forEach(function (line) {
      var bits = line.split(";"), eq = bits[0].indexOf("=");
      if (eq < 1) return;
      var name = bits[0].slice(0, eq).trim(), value = bits[0].slice(eq + 1).trim(), domain = fromHost, wide = false;
      bits.slice(1).forEach(function (b) {
        var m = /^\s*domain\s*=\s*\.?(.+?)\s*$/i.exec(b);
        if (!m) return;
        var d = m[1].toLowerCase();
        // A site may only widen a cookie to a parent of itself.
        if (d.indexOf(".") > 0 && (fromHost === d || fromHost.endsWith("." + d))) { domain = d; wide = true; }
      });
      var at = domain + "|" + name;
      if (!mayAdd && !jar[at]) return;
      jar[at] = { domain: domain, wide: wide, name: name, value: value };
    });
  }
  function cookieLine(jar, url) {
    var name = "";
    try { name = new UrlImpl(url).hostname; } catch (e) { return ""; }
    return Object.keys(jar).map(function (k) { return jar[k]; }).filter(function (c) {
      return c.domain === name || (c.wide && name.endsWith("." + c.domain));
    }).map(function (c) { return c.name + "=" + c.value; }).join("; ");
  }

  function keyOf(q) {
    return [q.method, q.url, Object.keys(q.headers).sort().map(function (k) { return k.toLowerCase() + ":" + q.headers[k]; }).join("\n"), q.body === undefined ? "" : q.body, q.bytes ? "b" : "t"].join("\u0001");
  }

  function toHostOptions(q) {
    var headers = Object.assign({}, q.headers);
    if (q.encoded) headers["X-Harbor-Body-Encoding"] = "base64";
    var opts = { method: q.method, headers: headers, responseType: q.bytes ? "base64" : "text" };
    if (q.body !== undefined) opts.body = q.body;
    if (q.timeout) opts.timeoutMs = q.timeout;
    return opts;
  }

  function fromHost(q, answer) {
    var headers = {};
    for (var k of Object.keys((answer && answer.headers) || {})) headers[k.toLowerCase()] = String(answer.headers[k]);
    return { status: num(answer && answer.status) || 0, headers: headers, body: str(answer && answer.body), url: str(answer && answer.url) || q.url };
  }
  function failed(q, error) {
    return { error: str(error && error.message ? error.message : error) || "no answer", url: q.url, headers: {} };
  }

  function ask(w, list) {
    if (w.dead) throw new Error("This run is over.");
    if (w.suspended) throw SUSPEND;
    var found = [], missing = [];
    list.forEach(function (q) {
      if (!q) { found.push(null); return; }
      var key = keyOf(q), n = w.seen[key] || 0;
      w.seen[key] = n + 1;
      var have = w.records[key] && w.records[key][n];
      if (!have && syncHttp) {
        if (w.budget) spend(w.budget, 1);
        try { have = fromHost(q, host.httpSync(q.url, toHostOptions(q))); } catch (e) { have = failed(q, e); }
        (w.records[key] = w.records[key] || [])[n] = have;
      }
      if (have) found.push(have); else { found.push(null); missing.push({ key: key, n: n, q: q }); }
    });
    if (missing.length) { w.missing = missing; w.suspended = true; throw SUSPEND; }
    return found;
  }

  function spend(budget, count) {
    budget.requests += count;
    if (budget.requests > maxRequests) throw new Error("This site asked for too many pages at once, so Harbor stopped it.");
  }

  function fetchMissing(records, missing, budget) {
    spend(budget, missing.length);
    return Promise.all(missing.map(function (m) {
      return Promise.resolve().then(function () { return host.http(m.q.url, toHostOptions(m.q)); }).then(
        function (answer) { return fromHost(m.q, answer); },
        function (error) { return failed(m.q, error); }
      ).then(function (value) { (records[m.key] = records[m.key] || [])[m.n] = value; });
    }));
  }

  function makeHttp(w, K) {
    var ids = 0;
    function makeClient() {
      var jar = {}, defaults = {}, apply = true, update = true, add = true, timeout = 0, id = "client" + (++ids);
      var build = function (method, url, body, headers, bytes) {
        var all = Object.assign({}, defaults, cleanHeaders(headers));
        var q = { method: String(method || "GET").toUpperCase(), url: String(url), headers: all, bytes: bytes === true, timeout: timeout };
        if (body != null) {
          if (typeof body === "string") q.body = body;
          else if (body instanceof ArrayBuffer || ArrayBuffer.isView(body) || Array.isArray(body)) { q.body = base64Encode(toBytes(body)); q.encoded = true; }
          else q.body = typeof body === "object" ? JSON.stringify(body) : String(body);
        }
        if (apply) {
          var line = cookieLine(jar, q.url), own = headerName(all, "cookie");
          if (line) { var mine = own ? all[own] : ""; if (own) delete all[own]; all.Cookie = mine ? mine + "; " + line : line; }
        }
        return q;
      };
      var give = function (q, r) {
        if (!q) return { isOk: false, code: 0, body: "", headers: {}, url: "" };
        if (r.error !== undefined) {
          if (/^not-allowed/.test(r.error)) throw new K.ScriptImplementationException(r.error);
          say(["network: " + r.error]);
          return { isOk: false, code: 504, body: q.bytes ? new Uint8Array(0) : "", headers: {}, url: q.url };
        }
        if (update) takeCookies(jar, r, add);
        var headers = {};
        for (var k of Object.keys(r.headers)) headers[k] = k === "set-cookie" ? r.headers[k].split("\n") : [r.headers[k]];
        return { isOk: r.status >= 200 && r.status < 300, code: r.status, body: q.bytes ? base64Decode(r.body) : r.body, headers: headers, url: r.url };
      };
      var one = function (q) { return give(q, ask(w, [q])[0]); };
      var client = {
        clientId: id,
        GET: function (url, headers, auth, bytes) { return one(build("GET", url, null, headers, bytes)); },
        POST: function (url, body, headers, auth, bytes) { return one(build("POST", url, body == null ? "" : body, headers, bytes)); },
        request: function (method, url, headers, auth, bytes) { return one(build(method, url, null, headers, bytes)); },
        requestWithBody: function (method, url, body, headers, auth, bytes) { return one(build(method, url, body, headers, bytes)); },
        batch: function () {
          var list = [];
          var b = {
            GET: function (url, headers, auth, bytes) { list.push(build("GET", url, null, headers, bytes)); return b; },
            POST: function (url, body, headers, auth, bytes) { list.push(build("POST", url, body == null ? "" : body, headers, bytes)); return b; },
            request: function (method, url, headers, auth, bytes) { list.push(build(method, url, null, headers, bytes)); return b; },
            requestWithBody: function (method, url, body, headers, auth, bytes) { list.push(build(method, url, body, headers, bytes)); return b; },
            DUMMY: function () { list.push(null); return b; },
            execute: function () { var all = ask(w, list); return list.map(function (q, i) { return give(q, all[i]); }); }
          };
          ["clientGET", "clientPOST", "clientRequest", "clientRequestWithBody"].forEach(function (name) {
            b[name] = function (clientId) { return b[{ clientGET: "GET", clientPOST: "POST", clientRequest: "request", clientRequestWithBody: "requestWithBody" }[name]].apply(b, Array.prototype.slice.call(arguments, 1)); };
          });
          return b;
        },
        setDefaultHeaders: function (headers) { Object.assign(defaults, cleanHeaders(headers)); },
        setDoApplyCookies: function (v) { apply = !!v; },
        setDoUpdateCookies: function (v) { update = !!v; },
        setDoAllowNewCookies: function (v) { add = !!v; },
        setTimeout: function (ms) { timeout = num(ms) || 0; },
        // Live chat sockets are not offered. A socket that never opens is the plugin's normal "no chat" case.
        socket: function () { return { isOpen: false, connect: function () {}, send: function () {}, close: function () {} }; },
        dispose: function () {}
      };
      return client;
    }
    var http = makeClient();
    http.newClient = function () { return makeClient(); };
    http.getDefaultClient = function () { return http; };
    http.renewAuth = function () { return false; };
    return http;
  }

  // ---- steps, replay and sessions --------------------------------------------------------------

  async function attempt(w, entry, before, budget) {
    w.now = RealMath.max(w.now, entry.time);
    w.random = makeRandom(entry.seed);
    w.budget = budget;
    try {
      var value = entry.run(w, before);
      if (value && typeof value === "object" && typeof value.then === "function") {
        var state = null;
        value.then(function (v) { state = { value: v }; }, function (e) { state = { error: e }; });
        for (var turns = 1; !state && !w.suspended; turns++) {
          await null;
          if (!state && turns % 40 === 0 && !w.fireTimer() && turns > 20000) throw new Error("The plugin never finished its answer.");
        }
        if (w.suspended) return null;
        if (state.error !== undefined) throw state.error;
        value = state.value;
      }
      if (w.suspended) return null;
      return { value: entry.after ? entry.after(before, value) : value };
    } catch (e) {
      if (w.suspended) return null;
      throw e;
    }
  }

  function step(run, after) {
    return { run: run, after: after || null, time: RealDate.now(), seed: (RealMath.random() * 4294967296) >>> 0 };
  }

  async function advance(session, entry, budget) {
    var w = session.world, done;
    session.world = null;
    if (w) {
      done = await attempt(w, entry, session.value, budget);
      if (!done) { w.dead = true; await fetchMissing(session.records, w.missing, budget); }
    }
    while (!done) {
      if (++budget.rounds > maxRounds) throw new Error("This site asked for too many pages in a row, so Harbor stopped it.");
      w = makeWorld(session.records);
      var steps = session.journal.concat([entry]), value;
      for (var i = 0; i < steps.length; i++) {
        done = await attempt(w, steps[i], value, budget);
        if (!done) break;
        value = done.value;
      }
      if (!done) { w.dead = true; await fetchMissing(session.records, w.missing, budget); }
    }
    session.journal.push(entry);
    session.value = done.value;
    session.world = w;
    return done.value;
  }

  function copyRecords(records) {
    var out = Object.create(null);
    for (var k of Object.keys(records)) out[k] = records[k].slice();
    return out;
  }

  async function ensureBase(budget) {
    while (baseWork) { try { await baseWork; } catch (e) {} }
    if (base && !base.stale && RealDate.now() - base.born < BASE_LIFE_MS) return base;
    var old = base && RealDate.now() - base.born < BASE_LIFE_MS ? base : null;
    var entry = step(function (w) { return w.start(); }, function () { return undefined; });
    if (old) { entry.time = old.entry.time; entry.seed = old.entry.seed; }
    var made = { born: old ? old.born : RealDate.now(), entry: entry, journal: [], records: old ? old.records : Object.create(null), world: null, value: undefined, stale: false };
    baseWork = advance(made, entry, budget);
    try { await baseWork; } finally { baseWork = null; }
    base = made;
    return made;
  }

  async function open(run, after) {
    var budget = { rounds: 0, requests: 0 };
    var from = await ensureBase(budget);
    var session = { journal: [from.entry], records: copyRecords(from.records), world: from.world, value: undefined };
    from.world = null;
    await advance(session, step(run, after), budget);
    await keepState(session, budget);
    return session;
  }

  async function keepState(session, budget) {
    var w = session.world;
    if (!w || typeof w.source.saveState !== "function") return;
    try {
      var done = await attempt(w, step(function () { return w.source.saveState(); }), null, budget);
      if (!done) { session.world = null; return; }
      if (typeof done.value === "string" && done.value !== savedState) { savedState = done.value; if (base) base.stale = true; }
    } catch (e) { session.world = null; }
  }

  function hold(session) {
    var id = "s" + (++sessionCount);
    sessions.set(id, session);
    while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    // An older list keeps its steps and pages, which is enough to carry on, but not its whole world.
    Array.from(sessions.values()).slice(0, -LIVE_WORLDS).forEach(function (s) { s.world = null; });
    return id;
  }
  function held(id) {
    var session = sessions.get(String(id));
    if (!session) throw typed("Expired", "This list is too old to continue.");
    sessions.delete(String(id)); sessions.set(String(id), session);
    return session;
  }
  function typed(type, message) { var e = new Error(message); e.plugin_type = type; return e; }
  function method(w, name) {
    if (typeof w.source[name] !== "function") throw typed("NotSupported", name);
    return w.source[name].bind(w.source);
  }

  // ---- plain answers ---------------------------------------------------------------------------

  function pictures(value) {
    if (!value) return [];
    if (typeof value === "string") return [{ url: value, quality: 0 }];
    var list = Array.isArray(value) ? value : Array.isArray(value.sources) ? value.sources : value.url ? [value] : [];
    return list.map(function (t) { return typeof t === "string" ? { url: t, quality: 0 } : { url: str(t && t.url), quality: num(t && t.quality) || 0 }; }).filter(function (t) { return t.url; });
  }
  /** A title or name as plain words: some sites mark the searched word in it with HTML. */
  function label(v) {
    var marks = /<\/?(?:em|strong|mark|span|font|b|i|u)(?:\s[^<>]*)?>/gi;
    return decodeEntities(str(v).replace(marks, "")).replace(marks, "");
  }
  function person(a) {
    if (!a || typeof a !== "object") return null;
    return { id: str(a.id && a.id.value !== undefined ? a.id.value : a.id), name: label(a.name), url: str(a.url), icon: str(a.thumbnail), subscribers: num(a.subscribers) };
  }
  function seconds(value) {
    if (value == null) return null;
    var n = typeof value === "string" && !/^\d+$/.test(value) ? RealDate.parse(value) : value instanceof RealDate ? value.getTime() : Number(value);
    if (!isFinite(n) || n <= 0) return null;
    return RealMath.floor(n > 1e11 ? n / 1000 : n);
  }
  function score(r) {
    if (!r || typeof r !== "object") return null;
    return { likes: num(r.likes), dislikes: num(r.dislikes), share: num(r.value) };
  }
  function channel(c) {
    return {
      type: "channel", id: str(c.id && c.id.value !== undefined ? c.id.value : c.id), name: label(c.name), url: str(c.url), icon: str(c.thumbnail),
      banner: str(c.banner), subscribers: num(c.subscribers), description: str(c.description).slice(0, 20000)
    };
  }
  var KINDS = { 1: "video", 2: "post", 3: "article", 4: "playlist", 7: "web", 11: "nested", 60: "channel", 70: "locked" };
  function item(v) {
    if (!v || typeof v !== "object") return null;
    var type = KINDS[v.contentType] || (/Channel|AuthorLink/.test(str(v.plugin_type)) || (v.contentType == null && v.subscribers !== undefined) ? "channel" : "video");
    if (type === "channel") return channel(v);
    var nested = type === "nested";
    return {
      type: type, id: str(v.id && v.id.value !== undefined ? v.id.value : v.id), url: str(nested ? v.contentUrl || v.url : v.url), name: label(nested ? v.contentName || v.name : v.name),
      pictures: pictures(v.thumbnails || v.thumbnail || (nested && v.contentThumbnails)), author: person(v.author), date: seconds(v.datetime), duration: num(v.duration),
      views: num(v.viewCount), live: v.isLive === true, count: num(v.videoCount), shareUrl: str(v.shareUrl)
    };
  }
  function comment(c) {
    if (!c || typeof c !== "object") return null;
    return { author: person(c.author), message: str(c.message).slice(0, 5000), date: seconds(c.date), rating: score(c.rating), replies: num(c.replyCount) };
  }

  function listOf(pager) { return pager && Array.isArray(pager.results) ? pager.results : Array.isArray(pager) ? pager : []; }
  function morePages(pager) {
    try { return !!pager && (typeof pager.hasMorePagers === "function" ? !!pager.hasMorePagers() : pager.hasMore === true); } catch (e) { return false; }
  }
  function page(session, id, read) {
    var pager = session.value, more = morePages(pager);
    var out = { items: listOf(pager).map(read).filter(Boolean), more: more, pager: "" };
    if (more) { session.read = read; out.pager = id || hold(session); }
    return out;
  }

  function streamOf(w, s) {
    if (!s || typeof s !== "object") return null;
    var type = str(s.plugin_type), url = str(s.url), kind = "video";
    if (/Widevine/.test(type) || s.licenseUri) kind = "protected";
    else if (/^HLS/.test(type)) kind = "hls";
    else if (/^DashManifestRaw/.test(type)) kind = "raw";
    else if (/^Dash/.test(type)) kind = "dash";
    else if (/^Audio/.test(type)) kind = "audio";
    else if (/mpegurl/i.test(str(s.container))) kind = "hls";
    else if (/dash\+xml/i.test(str(s.container))) kind = "dash";
    var headers = {}, browser = false;
    try {
      var modifier = typeof s.getRequestModifier === "function" ? s.getRequestModifier() : s.requestModifier;
      if (modifier) {
        Object.assign(headers, cleanHeaders(modifier.headers));
        browser = !!(modifier.options && modifier.options.impersonateTarget);
        if (typeof modifier.modifyRequest === "function") {
          var changed = modifier.modifyRequest(url, Object.assign({}, headers));
          if (changed && typeof changed === "object") {
            if (changed.url) url = str(changed.url);
            if (changed.headers) headers = cleanHeaders(changed.headers);
          }
        }
      }
    } catch (e) { if (w.suspended) throw e; say(["request modifier failed: " + str(e && e.message)]); }
    if (!url && kind !== "raw") return null;
    return {
      kind: kind, url: url, name: str(s.name), width: num(s.width) || 0, height: num(s.height) || 0, bitrate: num(s.bitrate) || 0, container: str(s.container),
      codec: str(s.codec), duration: num(s.duration) || 0, language: str(s.language), priority: s.priority === true, original: s.original === true, headers: headers,
      // Harbor's player fetches streams itself, so a source that insists on fetching through the plugin may not play.
      throughPlugin: typeof s.getRequestExecutor === "function" || s.hasRequestExecutor === true,
      // The site only answers a connection that looks exactly like a browser's, which no player here can do.
      needsBrowser: browser
    };
  }

  function describe(w, d) {
    var base = item(d) || {};
    var read = function (s) { return streamOf(w, s); };
    var v = d.video && typeof d.video === "object" ? d.video : {};
    var streams = [];
    if (d.live) streams.push(Object.assign(read(d.live) || {}, { live: true }));
    [d.hls, d.dash].concat(Array.isArray(v.videoSources) ? v.videoSources : []).forEach(function (s) { streams.push(read(s)); });
    streams = streams.filter(function (s) { return s && s.kind; });
    return Object.assign(base, {
      description: str(d.description || d.content).slice(0, 50000), rating: score(d.rating), streams: streams,
      audio: (Array.isArray(v.audioSources) ? v.audioSources : []).map(read).filter(Boolean),
      subtitles: (Array.isArray(d.subtitles) ? d.subtitles : []).map(function (s, i) {
        return { index: i, name: str(s && s.name), url: str(s && s.url), format: str(s && s.format), language: str(s && s.language), inside: !!s && !s.url && typeof s.getSubtitles === "function" };
      }).filter(function (s) { return s.url || s.inside; })
    });
  }

  function abilities(c) {
    c = c && typeof c === "object" ? c : {};
    var words = function (l) { return (Array.isArray(l) ? l : []).map(str); };
    return {
      types: words(c.types), sorts: words(c.sorts),
      filters: (Array.isArray(c.filters) ? c.filters : []).map(function (g) {
        return { id: str(g && (g.id || g.name)), name: str(g && g.name), many: !!(g && g.isMultiSelect), options: (Array.isArray(g && g.filters) ? g.filters : []).map(function (f) { return { id: str(f && (f.id != null ? f.id : f.name)), name: str(f && f.name), value: f && f.value != null ? copy(f.value) : str(f && f.name) }; }) };
      })
    };
  }

  function problemOf(e) {
    var type = str(e && e.plugin_type) || "ScriptException";
    var out = { type: type, message: str(e && e.message !== undefined ? e.message : e).slice(0, 1000) };
    if (type === "CaptchaRequiredException" && e.url) out.url = str(e.url);
    return out;
  }
  function answer(work) {
    return async function (request) {
      var before = savedState;
      try {
        var value = await work(request && typeof request === "object" ? request : {});
        return savedState !== before ? { ok: true, value: value, state: savedState } : { ok: true, value: value };
      } catch (e) { return { ok: false, error: problemOf(e) }; }
    };
  }
  var list = function (run, read) {
    return answer(async function (q) { return page(await open(function (w) { return run(w, q); }), "", read || item); });
  };
  var order = function (q) { return q.order == null || q.order === "" ? null : q.order; };

  return {
    id: str(config.id) || "grayjay", name: str(config.name) || "Grayjay source",
    info: answer(async function () {
      var out = null;
      await open(function (w) {
        var has = function (name) { return typeof w.source[name] === "function"; };
        var caps = function (name) { try { return has(name) ? abilities(w.source[name]()) : abilities(null); } catch (e) { if (w.suspended) throw e; return abilities(null); } };
        out = {
          home: has("getHome"), search: has("search"), suggest: has("searchSuggestions"), searchChannels: has("searchChannels"), channel: has("getChannel"),
          playlist: has("getPlaylist"), comments: has("getComments"), related: has("getContentRecommendations"),
          searchOptions: caps("getSearchCapabilities"), channelOptions: caps("getChannelCapabilities")
        };
      });
      return out;
    }),
    home: list(function (w) { return method(w, "getHome")(); }),
    suggest: answer(async function (q) {
      return listOf((await open(function (w) { return method(w, "searchSuggestions")(str(q.query)); })).value).map(str);
    }),
    search: list(function (w, q) { return method(w, "search")(str(q.query), q.type || null, order(q), copy(q.filters) || {}); }),
    searchChannels: list(function (w, q) { return method(w, "searchChannels")(str(q.query)); }, channel),
    channel: answer(async function (q) { return channel((await open(function (w) { return method(w, "getChannel")(str(q.url)); })).value || {}); }),
    channelContents: list(function (w, q) {
      var type = q.type;
      if (!type) {
        // "Everything" is what the app means by not choosing, and some plugins read no type as nothing.
        var types = []; try { types = abilities(w.source.getChannelCapabilities()).types; } catch (e) { if (w.suspended) throw e; }
        type = ["MIXED", "VIDEOS"].filter(function (t) { return types.indexOf(t) >= 0; })[0] || types[0] || null;
      }
      return method(w, "getChannelContents")(str(q.url), type, order(q), copy(q.filters) || {});
    }),
    playlist: answer(async function (q) {
      var session = await open(function (w) { return method(w, "getPlaylist")(str(q.url)); });
      var p = session.value || {}, about = item(p) || {};
      await advance(session, step(function (w, before) { return before && before.contents; }), { rounds: 0, requests: 0 });
      return { about: about, page: page(session, "", item) };
    }),
    related: list(function (w, q) { return method(w, "getContentRecommendations")(str(q.url)); }),
    comments: list(function (w, q) { return method(w, "getComments")(str(q.url)); }, comment),
    next: answer(async function (q) {
      var session = held(q.pager), id = String(q.pager);
      await advance(session, step(function (w, pager) { return pager.nextPage(); }, function (pager, next) {
        return next && typeof next === "object" && Array.isArray(next.results) ? next : pager;
      }), { rounds: 0, requests: 0 });
      await keepState(session, { rounds: 0, requests: 0 });
      var out = page(session, id, session.read || item);
      if (!out.more) sessions.delete(id);
      return out;
    }),
    details: answer(async function (q) {
      var session = await open(function (w) { return method(w, "getContentDetails")(str(q.url)); });
      if (!session.value || typeof session.value !== "object") throw new Error("The site gave no details for this video.");
      var out = null;
      await advance(session, step(function (w, d) { out = describe(w, d); return d; }), { rounds: 0, requests: 0 });
      out.session = hold(session);
      return out;
    }),
    subtitle: answer(async function (q) {
      var session = held(q.session), text = "";
      await advance(session, step(function (w, d) { return d.subtitles[num(q.index) || 0].getSubtitles(); }, function (d, value) {
        text = typeof value === "string" ? value : str(value && value.content);
        return d;
      }), { rounds: 0, requests: 0 });
      return text;
    }),
    resolve: answer(async function (q) {
      var kind = "";
      await open(function (w) {
        [["isContentDetailsUrl", "video"], ["isChannelUrl", "channel"], ["isPlaylistUrl", "playlist"]].forEach(function (pair) {
          if (!kind && typeof w.source[pair[0]] === "function" && w.source[pair[0]](str(q.url))) kind = pair[1];
        });
      });
      return kind;
    }),
    close: answer(async function (q) { sessions.delete(String(q.pager || q.session)); return true; })
  };
}
`;
