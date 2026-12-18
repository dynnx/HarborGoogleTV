import { BARE_PRELUDE, HOST_TOOLS } from "../shared/base";
import { TITLE_MATCH } from "../shared/match";
import { linkFrom, object, text, type AddonEntry } from "../shared/text";
import { fillSoraSettings, soraFields } from "./settings";

export { soraFields } from "./settings";

/** Runs a Sora/Luna module: its own globals, its four functions, and the reading of their loose
 * answers. Asking for one title is search, then episodes, then the stream of the right one. */
const HOST = String.raw`
var env = Object.create(null);
("self window postMessage close onmessage onerror addEventListener removeEventListener dispatchEvent location " +
 "navigator document importScripts performance XMLHttpRequest WebSocket require process module exports")
  .split(" ").forEach(function (name) { env[name] = undefined; });
env.globalThis = env;
function say(level) {
  return function () {
    note(level + ": " + Array.prototype.map.call(arguments, function (v) {
      if (v instanceof Error) return v.message;
      if (typeof v === "object" && v) { try { return JSON.stringify(v); } catch (e) { return String(v); } }
      return String(v);
    }).join(" "));
  };
}
env.console = { log: say("log"), info: say("info"), warn: say("warn"), error: say("error"), debug: say("debug") };
// These two answer null for bad input in the apps the modules were written for.
env.atob = function (s) { try { return atob(s); } catch (e) { return null; } };
env.btoa = function (s) { try { return btoa(s); } catch (e) { return null; } };
var AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
/** Every address the module has asked for, in order. */
var trail = [];
function request(url, headers, method, body, redirect, encoding) {
  var verb = words(method).toUpperCase() || "GET", given = headersOf(headers) || {};
  if (!Object.keys(given).some(function (k) { return k.toLowerCase() === "user-agent"; })) given["User-Agent"] = AGENT;
  var send = verb === "GET" || verb === "HEAD" || body == null ? undefined : typeof body === "string" ? body : JSON.stringify(body);
  var follow = redirect === false || (redirect && typeof redirect === "object" && redirect.redirect === "manual") ? "manual" : undefined;
  trail.push(String(url));
  return harbor.http(String(url), { method: verb, headers: given, body: send, responseType: "base64", redirect: follow, timeoutMs: 20000 }).then(function (res) {
    var bin = atob(res.body || ""), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var body;
    try { body = new TextDecoder(words(encoding) || "utf-8").decode(bytes); } catch (e) { body = new TextDecoder("utf-8").decode(bytes); }
    var heads = {}, low = {};
    Object.keys(res.headers || {}).forEach(function (k) { heads[k] = low[k.toLowerCase()] = res.headers[k]; });
    Object.defineProperty(heads, "get", { value: function (k) { var v = low[String(k).toLowerCase()]; return v === undefined ? null : v; } });
    return { status: res.status, ok: res.status >= 200 && res.status < 300, url: res.url || String(url), headers: heads, text: body };
  });
}
env.fetchv2 = function (url, headers, method, body, redirect, encoding) {
  return request(url, headers, method, body, redirect, encoding).then(function (r) {
    return {
      status: r.status, ok: r.ok, url: r.url, headers: r.headers, error: null, _data: r.text,
      text: function () { return Promise.resolve(r.text); },
      json: function () { try { return Promise.resolve(JSON.parse(r.text)); } catch (e) { return Promise.reject(e); } }
    };
  });
};
// The first version resolved to the page's text itself. Some modules treat it as a response, so the
// text carries those members too.
env.fetch = function (url, options) {
  var o = options && typeof options === "object" ? options : {}, full = o.headers || o.method || o.body;
  return request(url, full ? o.headers : o, full ? o.method : "GET", full ? o.body : null).then(function (r) {
    var out = new String(r.text);
    out.status = r.status; out.ok = r.ok; out.url = r.url; out.headers = r.headers;
    out.text = function () { return Promise.resolve(r.text); };
    out.json = function () { try { return Promise.resolve(JSON.parse(r.text)); } catch (e) { return Promise.reject(e); } };
    return out;
  });
};
var fns = Function("__env", "with (__env) { return (function () {\n" + code + "\n;return {" +
  ["searchResults", "extractDetails", "extractEpisodes", "extractStreamUrl"].map(function (n) {
    return n + ": typeof " + n + " === 'function' ? " + n + " : null";
  }).join(",") + "};\n}).call(__env); }")(env);
["searchResults", "extractEpisodes", "extractStreamUrl"].forEach(function (n) {
  if (!fns[n]) throw new Error("not-stream-plugin");
});

var home = siteOf(mod.baseUrl);
function whole(href) {
  if (/^https?:\/\//i.test(href)) return href;
  if (/^\/\//.test(href)) return "https:" + href;
  return home ? home + (href.charAt(0) === "/" ? "" : "/") + href : href;
}
function page(url) { return request(url, { Referer: home + "/" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text; }); }
// Async modules do their own requests. The older kind is handed the page instead.
function run(name, arg, own) {
  return Promise.resolve().then(function () {
    if (own) return fns[name](arg);
    return page(whole(arg)).then(function (html) { return fns[name](html); });
  });
}
function parsed(v) {
  if (v instanceof String) v = v.valueOf();
  if (typeof v !== "string") return v;
  var s = v.trim();
  if (!/^[\[{"]/.test(s)) return s;
  try { return JSON.parse(s); } catch (e) { return s; }
}
function listed(v) { v = parsed(v); return rows(Array.isArray(v) ? v : v && Array.isArray(v.results) ? v.results : []); }
function search(query) {
  var at = words(mod.searchBaseUrl).replace(/%s/g, encodeURIComponent(query));
  return run("searchResults", mod.asyncJS ? query : at, mod.asyncJS).then(function (v) {
    // Modules report their own trouble as a row called "Error".
    return listed(v).filter(function (r) { return words(r.href) && words(r.title) && !/^error$/i.test(words(r.title)); });
  });
}
/** The year on a result's own page, 0 when it has none or is slow to say. */
function detailYear(hit) {
  if (!fns.extractDetails) return Promise.resolve(0);
  return within(run("extractDetails", words(hit.href), mod.asyncJS).then(function (v) {
    v = parsed(v);
    var d = Array.isArray(v) ? v[0] : v, m = /(?:19|20)\d\d/.exec(words(d && d.airdate));
    return m ? Number(m[0]) : 0;
  }), 6000, function () { return 0; }).catch(function () { return 0; });
}

var types = words(mod.type).toLowerCase();
var does = { anime: /anime/.test(types), movies: /movie|film/.test(types), shows: /show|series|tv|drama|cartoon/.test(types) };
function suits(req) {
  if (req.anime && does.anime) return true;
  return req.type === "movie" ? does.movies : does.shows;
}
/** The address says a film when a series was asked for, or the reverse. */
function wrongKind(hit, req) {
  var h = words(hit.href).toLowerCase();
  var film = /\/(movies?|film|pelicula)s?[\/?-]|"type":"movie"|[?&]type=movie/.test(h), show = /\/(tv|series?|shows?|tv-shows?)[\/?-]|"type":"(tv|show|series)"|[?&]type=(tv|show|series)/.test(h);
  if (film === show) return false;
  return req.type === "movie" ? show : film;
}
/** The pages that fit, best first. "years" are the ones that would be right; none means any. */
function look(queries, wanted, req, years, right, tally) {
  years = years.filter(Boolean);
  function off(y) { return Math.min.apply(null, years.map(function (x) { return Math.abs(x - y); })); }
  var heard = false;
  function next(at) {
    if (at >= queries.length) { if (heard) tally.heard = true; return []; }
    return search(queries[at]).then(function (found) {
      heard = true;
      var hits = matching(found, wanted, function (r) { return words(r.title); }).filter(function (r) { return !wrongKind(r, req) && (!right || seasonFits([r.href], right)); }).slice(0, 3);
      if (!hits.length) return next(at + 1);
      if (!years.length) return hits;
      // Remakes and seasons can share a name; the year on the page tells them apart.
      return Promise.all(hits.map(detailYear)).then(function (found) {
        var sure = [], unknown = [];
        hits.forEach(function (hit, i) {
          if (!found[i]) unknown.push(hit);
          else if (off(found[i]) <= 1) sure.push({ hit: hit, off: off(found[i]), at: i });
        });
        sure.sort(function (a, b) { return a.off - b.off || a.at - b.at; });
        if (sure.length) return [sure[0].hit];
        return unknown.length ? unknown : next(at + 1);
      });
    }, function (e) { if (isEmptyAnswer(reason(e))) heard = true; else tally.errors.push(reason(e)); return next(at + 1); });
  }
  return Promise.resolve(next(0));
}
function isEmptyAnswer(text) { return /no (results?|matches|episodes?|streams?)|not found/i.test(text); }

/** Episodes in order, split into seasons wherever the numbering starts again. */
function seasonsOf(list) {
  var eps = list.map(function (e) {
    var m = /\d+(?:\.\d+)?/.exec(words(e.number) || words(e.episode) || words(e.title));
    return { href: words(e.href), n: m ? Number(m[0]) : NaN, season: Number(e.season || e.seasonNumber) || 0 };
  }).filter(function (e) { return e.href && isFinite(e.n); });
  var falls = 0, climbs = 0;
  for (var i = 1; i < eps.length; i++) { if (eps[i].n < eps[i - 1].n) falls++; else if (eps[i].n > eps[i - 1].n) climbs++; }
  if (falls > climbs) eps.reverse();
  var groups = [], last = null;
  eps.forEach(function (e) {
    var g = groups[groups.length - 1];
    var fresh = !g || (e.season ? e.season !== last.season : e.n < last.n);
    if (fresh) { g = { season: e.season || groups.length + 1, list: [] }; groups.push(g); }
    g.list.push(e);
    last = e;
  });
  return groups;
}
function numbered(group, n) { return n > 0 && group ? group.list.filter(function (e) { return e.n === n; }).slice(0, 2) : []; }
/** By the anime entry: its own episode number, or the running one where the site carries on counting. */
function pickByEntry(groups, a, rivals) {
  if (groups.length !== 1) return [];
  return numbered(groups[0], entryNumber(a, groups[0].list.map(function (e) { return e.n; }), rivals));
}
/** By the show: season and episode, or the running number in one long list. */
function pickByShow(groups, req) {
  var season = Number(req.season), episode = Number(req.episode), a = req.anime || {};
  if (!groups.length || !(season > 0)) return [];
  var named = groups.filter(function (g) { return g.season === season; })[0];
  if (groups.length > 1 || (season === 1 && groups[0].season === 1)) return numbered(named, episode);
  var running = Number(req.absoluteEpisode) || (Number(a.absoluteOffset) > 0 ? Number(a.absoluteOffset) + (Number(a.episode) || 0) : 0);
  return running > episode ? numbered(groups[0], running) : [];
}

/** A web address, spaces in the file name included, or "". */
function linkOf(v) { var s = words(v).replace(/ /g, "%20"); return isWeb(s) ? s : ""; }
function subtitlesOf(v, out) {
  v = parsed(v);
  if (typeof v === "string") { if (linkOf(v)) out.push({ url: linkOf(v), id: linkOf(v) }); return out; }
  if (Array.isArray(v)) {
    if (v.every(function (x) { return typeof x === "string"; })) {
      var name = "";
      v.forEach(function (x) { if (linkOf(x)) { out.push({ url: linkOf(x), lang: name || undefined, id: linkOf(x) }); name = ""; } else name = x.trim(); });
    } else v.forEach(function (x) { subtitlesOf(x, out); });
    return out;
  }
  if (v && typeof v === "object") {
    var url = [v.url, v.file, v.src, v.href].map(linkOf).filter(Boolean)[0];
    if (url) out.push({ url: url, lang: words(v.label) || words(v.language) || words(v.lang) || words(v.title) || undefined, id: url });
  }
  return out;
}
/** Every shape extractStreamUrl answers in, as a list of { url, label, headers, subtitles }. */
function readStreams(v, depth) {
  v = parsed(v);
  if (v == null || depth > 3) return [];
  if (typeof v === "string") return linkOf(v) ? [{ url: linkOf(v), label: "" }] : [];
  var out = [];
  if (Array.isArray(v)) {
    var label = "";
    v.forEach(function (x) {
      if (typeof x !== "string") { out = out.concat(readStreams(x, depth + 1)); return; }
      if (linkOf(x)) { out.push({ url: linkOf(x), label: label }); label = ""; } else label = x.trim();
    });
    return out;
  }
  var shared = subtitlesOf(v.allSubtitles, subtitlesOf(v.subtitles, subtitlesOf(v.subtitle, [])));
  var url = [v.streamUrl, v.stream, v.url, v.file, v.src, v.link].map(linkOf).filter(Boolean)[0];
  if (url) out.push({ url: url, label: words(v.title) || words(v.label) || words(v.name) || words(v.quality) || words(v.server), headers: v.headers });
  [v.streams, v.sources, v.stream && typeof v.stream === "object" ? v.stream : null].forEach(function (x) { if (x) out = out.concat(readStreams(x, depth + 1)); });
  out.forEach(function (s) {
    s.subtitles = (s.subtitles || []).concat(shared);
    if (!s.headers && v.headers && s.url !== url) s.headers = v.headers;
  });
  return out;
}

harbor.register({
  id: identity.id,
  name: identity.name,
  settings: function () { return fields; },
  streams: function (req) {
    if (!req || !suits(req)) return [];
    var found = [], urls = {}, tally = { heard: false, errors: [] }, a = does.anime ? req.anime : null;
    var series = req.type !== "movie", entryYear = req.anime && req.anime.startDate ? Number(req.anime.startDate.year) || 0 : 0;
    function open(hit, eps, right) {
      return pool(eps, 2, function (ep) {
        var from = trail.length;
        return run("extractStreamUrl", ep.href, mod.asyncJS || false).then(function (v) {
          var streams = readStreams(v, 0);
          // Some modules go to another site by themselves and take the first thing it lists.
          if (right && !seasonFits(trail.slice(from), right)) { note("The module opened another season of " + words(hit.title)); streams = []; }
          tally.heard = true;
          streams.forEach(function (s) {
            if (urls[s.url]) return;
            urls[s.url] = true;
            var spoken = /\bdub/i.test(s.label) ? "Dub" : /\b(soft|hard)?sub/i.test(s.label) ? "Sub" : undefined;
            found.push({
              url: s.url, name: identity.name, provider: s.label || undefined,
              title: [words(hit.title), req.type === "movie" ? "" : "Episode " + ep.n, s.label].filter(Boolean).join(" · "),
              quality: qualityIn(s.label, s.url.replace(/^.*\//, "").slice(0, 80)), language: spoken,
              headers: headersOf(s.headers) || headersOf({ Referer: home ? home + "/" : "", Origin: home }),
              subtitles: s.subtitles && s.subtitles.length ? s.subtitles : undefined,
              bingeGroup: [identity.id, s.label].join("|")
            });
          });
        });
      }).then(function (done) {
        done.errors.forEach(note);
        // The right episode was there, so failing to open it is a fault even if another search came up empty.
        tally.broke = tally.broke || done.errors.filter(function (e) { return !isEmptyAnswer(e); })[0];
        tally.errors = tally.errors.concat(done.errors);
      });
    }
    /** Plays the episode "pick" finds on the first page that has it. Says whether there was one. */
    function play(hits, pick, right) {
      var hit = hits[0], rest = hits.slice(1);
      if (!hit) return false;
      return run("extractEpisodes", words(hit.href), mod.asyncJS).then(function (v) {
        var list = listed(v).filter(function (e) { return words(e.href) && !/^error$/i.test(words(e.title)); }), eps;
        if (req.type === "movie") eps = [{ href: words((list[0] || hit).href), n: 1 }];
        else eps = pick(seasonsOf(list), rest.length > 0).filter(function (e) {
          var moved = siteOf(whole(e.href)) !== siteOf(whole(words(hit.href)));
          // A running number ("episode 27") says which season it is by itself.
          return seasonFits([e.href], right) && !(moved && e.n === Number(a ? a.episode : req.episode) && seasonMissing(e.href, right));
        });
        if (!eps.length) { tally.heard = true; note("No such episode of " + words(hit.title)); return rest.length ? play(rest, pick, right) : false; }
        return open(hit, eps, right).then(function () { return true; });
      }, function (e) { tally.errors.push(reason(e)); return false; });
    }
    function byEntry() {
      if (!a) return false;
      var t = a.titles || {}, names = { titles: [t.romaji, t.english, t.native].map(words).filter(Boolean), synonyms: (a.synonyms || []).map(words).filter(Boolean), year: entryYear, show: series && Number(req.season) > 1 ? words(req.title) : "" };
      if (!names.titles.length) return false;
      var queries = [t.english, t.romaji].map(words).filter(function (q, i, all) { return q && all.indexOf(q) === i; });
      var right = series ? seasonsWanted(names, Number(req.season) || 0, false) : null;
      return look(queries, names, req, [names.year], right, tally).then(function (hits) { return play(hits, function (g, rivals) { return pickByEntry(g, a, rivals); }, right); });
    }
    function byShow() {
      var title = words(req.title), season = Number(req.season) || 0;
      if (!title) return false;
      var year = Number(req.year) || 0, right = series ? seasonsWanted({ titles: [title] }, season, true) : null;
      return look([title], { titles: [title], synonyms: [], year: year }, req, year ? [year, entryYear] : [], right, tally).then(function (hits) {
        return play(hits, function (g) { return pickByShow(g, req); }, right);
      }).then(function (done) {
        if (done || req.type === "movie" || season < 2) return done;
        // Some sites give every season a page of its own.
        var name = title + " Season " + season, own = seasonsWanted({ titles: [name] }, season, true);
        return look([name], { titles: [name], synonyms: [] }, req, [entryYear], own, tally).then(function (hits) {
          return play(hits, function (g) { return g.length === 1 ? numbered(g[0], Number(req.episode)) : []; }, own);
        });
      });
    }
    var work = Promise.resolve(byEntry()).then(function (done) { return done && found.length ? true : byShow(); }).then(function () {
      if (!found.length && (tally.broke || (tally.errors.length && !tally.heard))) throw new Error(tally.broke || tally.errors[0]);
      return found;
    });
    return within(work, budgetOf(req), function () { return found.slice(); });
  }
});
`;

export type SoraMeta = {
  id: string;
  name: string;
  /** The module's own JSON, as published. */
  module: Record<string, unknown>;
  settings?: Record<string, string | boolean>;
};

/** Plugin source for one Sora/Luna module. `code` is the file its `scriptUrl` names. */
export function composeSora(code: string, meta: SoraMeta): string {
  const given = {
    identity: { id: meta.id, name: meta.name },
    mod: meta.module,
    fields: soraFields(code),
    code: fillSoraSettings(code, meta.settings),
  };
  return (
    BARE_PRELUDE +
    Object.entries(given)
      .map(([name, value]) => `var ${name} = ${JSON.stringify(value)};\n`)
      .join("") +
    HOST_TOOLS +
    TITLE_MATCH +
    HOST
  );
}

function soraTypes(type: string): { types: string[]; animeOnly: boolean; problem?: string } {
  const t = type.toLowerCase();
  const anime = /anime/.test(t);
  const movies = /movie|film/.test(t);
  const shows = /show|series|tv|drama|cartoon/.test(t);
  if (!anime && !movies && !shows)
    return {
      types: [],
      animeOnly: false,
      problem: /manga/.test(t)
        ? "This Sora module is for manga. Harbor runs the ones for anime, films and shows."
        : /novel/.test(t)
          ? "This Sora module is for novels. Harbor runs the ones for anime, films and shows."
          : "Harbor can't run this kind of Sora module. It runs the ones for anime, films and shows.",
    };
  return {
    types: [...(movies || anime ? ["movie"] : []), ...(shows || anime ? ["series"] : [])],
    animeOnly: anime && !movies && !shows,
  };
}

function idFrom(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "module"
  );
}

/** One module, from its own JSON or from a row of a library list. */
function soraEntry(raw: unknown, url: string): AddonEntry | null {
  const o = object(raw);
  if (!o) return null;
  const author = object(o.author);
  const note = text(o.note, 300);
  if (typeof o.scriptUrl === "string" && typeof o.sourceName === "string") {
    const name = text(o.sourceName, 120);
    const codeUrl = linkFrom(o.scriptUrl, url);
    if (!name || !codeUrl) return null;
    const kind = soraTypes(o.novel === true ? "novels" : (text(o.type, 80) ?? "anime"));
    return {
      format: "sora",
      id: idFrom(name),
      name,
      version: text(o.version, 40) ?? "0",
      manifestUrl: url,
      codeUrl,
      codeLanguage: "javascript",
      icon: linkFrom(o.iconUrl, url),
      description: text(o.description, 600),
      author: text(author?.name, 120),
      lang: text(o.language, 60) ? [text(o.language, 60)!] : [],
      nsfw: /hentai|nsfw|18\+/i.test(`${name} ${text(o.type) ?? ""}`),
      fields: [],
      module: o,
      ...kind,
    };
  }
  const manifestUrl = linkFrom(o.manifestUrl, url);
  const name = text(o.name, 120) ?? text(o.id, 120);
  if (!manifestUrl || !name) return null;
  return {
    format: "sora",
    id: idFrom(text(o.id, 120) ?? name),
    name,
    version: text(o.version, 40) ?? "",
    manifestUrl,
    codeLanguage: "javascript",
    icon: linkFrom(o.iconUrl, url),
    description: note,
    lang: text(o.language, 60) ? [text(o.language, 60)!] : [],
    nsfw: /hentai|nsfw|18\+/i.test(name),
    fields: [],
    ...soraTypes(text(o.category, 80) ?? text(o.type, 80) ?? "anime"),
  };
}

export function parseSoraListing(json: unknown, url: string): AddonEntry[] {
  const modules = object(json)?.modules;
  const list = Array.isArray(json) ? json : Array.isArray(modules) ? modules : [json];
  const seen = new Set<string>();
  return list.slice(0, 2000).flatMap((raw) => {
    const entry = soraEntry(raw, url);
    if (!entry || seen.has(entry.id)) return [];
    seen.add(entry.id);
    return [entry];
  });
}

export function looksLikeSora(json: unknown): boolean {
  const o = object(json);
  if (o && typeof o.scriptUrl === "string" && typeof o.sourceName === "string") return true;
  const list = Array.isArray(json) ? json : o?.modules;
  return (
    Array.isArray(list) &&
    list.some((raw) => {
      const m = object(raw);
      return !!m && (typeof m.manifestUrl === "string" || typeof m.scriptUrl === "string");
    })
  );
}

/** The web address inside a `sora://module?url=…` or `sora://default_page?url=…` link. */
export function soraLinkTarget(link: string): string | null {
  const m = /^(?:sora|luna):\/\/[^?]*\?(?:[^#]*&)?url=([^&#]+)/i.exec(link.trim());
  if (!m) return null;
  let target = m[1];
  try {
    target = decodeURIComponent(target);
  } catch {
    /* it was never encoded */
  }
  return /^https:\/\/[^\s/]+\//i.test(target) ? target : null;
}
