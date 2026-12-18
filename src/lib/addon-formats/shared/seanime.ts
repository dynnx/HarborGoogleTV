import {
  fillPreferences,
  SEANIME_CALLS,
  SEANIME_ENV,
  SEANIME_LOAD,
} from "../../manga/seanime/compose";
import { BARE_PRELUDE, HOST_TOOLS } from "./base";
import { TITLE_MATCH } from "./match";
import { languages, linkFrom, object, text, type AddonEntry, type AddonField } from "./text";

export const SEANIME_KINDS: Record<string, string> = {
  "manga-provider": "seanime-manga",
  "onlinestream-provider": "seanime-stream",
  "anime-torrent-provider": "seanime-torrent",
};

function fieldsOf(raw: unknown): AddonField[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).flatMap((item): AddonField[] => {
    const o = object(item);
    const key = text(o?.name, 80);
    if (!o || !key) return [];
    const label = text(o.label, 120) ?? key;
    const given = o.default == null ? "" : String(o.default).slice(0, 2048);
    if (o.type === "switch")
      return [{ key, label, type: "toggle", defaultValue: given === "true" }];
    const options = (Array.isArray(o.options) ? o.options : []).flatMap((x) => {
      const option = object(x);
      const value = text(option?.value, 400);
      return option && value ? [{ value, label: text(option.label, 120) ?? value }] : [];
    });
    if (o.type === "select" && options.length)
      return [{ key, label, type: "select", options, defaultValue: given }];
    const isPassword = /pass(word)?|token|secret|api[-_ ]?key|apikey/i.test(`${key} ${label}`);
    return [{ key, label, type: "text", defaultValue: given, ...(isPassword && { isPassword }) }];
  });
}

/** One manifest, or one row of a marketplace list (which leaves the version and the code out). */
export function seanimeEntry(raw: unknown, url: string): AddonEntry | null {
  const o = object(raw);
  const id = text(o?.id, 64);
  const name = text(o?.name, 120);
  const type = text(o?.type, 64);
  if (!o || !id || !name || !type) return null;
  if (!("manifestURI" in o || "payload" in o || "payloadURI" in o)) return null;
  const language = (text(o.language, 24) ?? "javascript").toLowerCase();
  const config = object(o.userConfig);
  const format = SEANIME_KINDS[type];
  const problem = !format
    ? "Harbor can't run this kind of Seanime extension. It runs manga, streaming and anime torrent extensions."
    : language !== "javascript" && language !== "typescript"
      ? "This extension is written in a language Harbor can't run."
      : o.isDevelopment === true
        ? "This is a development copy, which can't be installed."
        : undefined;
  const code = typeof o.payload === "string" && o.payload.trim() ? o.payload : undefined;
  return {
    format: format ?? `seanime-${type}`,
    id,
    name,
    version: text(o.version, 40) ?? "",
    manifestUrl: linkFrom(o.manifestURI, url) ?? url,
    codeUrl: linkFrom(o.payloadURI, url),
    code,
    codeLanguage: language === "typescript" ? "typescript" : "javascript",
    icon: linkFrom(o.icon, url),
    description: text(o.description, 600),
    author: text(o.author, 120),
    lang: languages(o.lang),
    types: type === "manga-provider" ? [] : ["movie", "series"],
    animeOnly: true,
    nsfw: o.nsfw === true || /hentai|sukebei/i.test(`${id} ${name}`),
    fields: fieldsOf(config?.fields),
    requiresConfig: config?.requiresConfig === true,
    problem,
  };
}

/** Every extension in a manifest or a marketplace list, the ones Harbor can't run included. */
export function parseSeanimeListing(json: unknown, url: string): AddonEntry[] {
  const list = Array.isArray(json)
    ? json
    : Array.isArray(object(json)?.extensions)
      ? (object(json)!.extensions as unknown[])
      : [json];
  const seen = new Set<string>();
  return list.slice(0, 2000).flatMap((raw) => {
    const entry = seanimeEntry(raw, url);
    if (!entry || seen.has(`${entry.format}:${entry.id}`)) return [];
    seen.add(`${entry.format}:${entry.id}`);
    return [entry];
  });
}

export type SeanimeMeta = {
  id: string;
  name: string;
  fields?: AddonField[];
  requiresConfig?: boolean;
  settings?: Record<string, string | boolean>;
};

/** What each field holds now, as the text Seanime hands an extension. */
export function seanimeValues(meta: SeanimeMeta): Record<string, string> {
  return Object.fromEntries(
    (meta.fields ?? []).map((field) => [
      field.key,
      String(meta.settings?.[field.key] ?? field.defaultValue),
    ]),
  );
}

/** Names of the fields still to be filled in before the extension can work. */
export function missingSettings(meta: SeanimeMeta): string[] {
  if (!meta.requiresConfig) return [];
  const values = seanimeValues(meta);
  return (meta.fields ?? []).filter((f) => !values[f.key]?.trim()).map((f) => f.label);
}

// Seanime's helpers for release names, written from the types it publishes for extension authors.
const SEANIME_EXTRAS = String.raw`
if (!env.crypto) env.__harborRandom = function (size) {
  var out = "";
  for (var i = 0; i < size; i++) out += String.fromCharCode(Math.floor(Math.random() * 256));
  return btoa(out);
};
function parseRelease(name) {
  var r = releaseParts(name), s = String(name), out = { file_name: s };
  if (r.title) { out.title = r.title; out.formatted_title = r.title + (r.year ? " (" + r.year + ")" : ""); }
  if (r.season) out.season_number = [String(r.season)].concat(r.lastSeason ? [String(r.lastSeason)] : []);
  if (r.part) out.part_number = [String(r.part)];
  if (r.year) out.year = String(r.year);
  if (r.episode) out.episode_number = [String(r.episode)].concat(r.last ? [String(r.last)] : []);
  if (r.group) out.release_group = r.group;
  var m = /\b(\d{3,4}p|\d{3,4}x\d{3,4}|4k)\b/i.exec(s);
  if (m) out.video_resolution = m[1];
  if ((m = /\.(mkv|mp4|avi|webm|m4v)$/i.exec(s))) out.file_extension = m[1];
  if ((m = /[\[(]([0-9A-F]{8})[\])]/.exec(s))) out.file_checksum = m[1];
  var info = s.match(/\b(batch|complete)\b/ig);
  if (info) out.release_information = info;
  var source = s.match(/\b(blu-?ray|bdrip|bdremux|bd|web-?dl|webrip|web|dvdrip|dvd|hdtv|remux)\b/ig);
  if (source) out.source = source;
  var video = s.match(/\b(x26[45]|h\.?26[45]|hevc|avc|av1|10-?bit|8-?bit)\b/ig);
  if (video) out.video_term = video;
  var audio = s.match(/\b(flac|aac|opus|e-?ac-?3|ac-?3|dts|dual[- ]audio|multi[- ]audio)\b/ig);
  if (audio) out.audio_term = audio;
  var subs = s.match(/\b(multi-?subs?|subbed|dubbed|raw)\b/ig);
  if (subs) out.subtitles = subs;
  return out;
}
env.$habari = { parse: parseRelease };
var NOISE = ("the a an of to and in on no wo wa ga ni de season part cour tv ova ona movie special").split(" ");
function tokensOf(t) {
  return foldTitle(t).replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter(Boolean);
}
function significant(t) {
  var all = tokensOf(t), kept = all.filter(function (x) { return NOISE.indexOf(x) < 0; });
  return kept.length ? kept : all;
}
function cleanTitle(t) {
  return String(t == null ? "" : t).replace(/[(\[][^)\]]*[)\]]/g, " ")
    .replace(/\b(?:\d{1,2}(?:st|nd|rd|th)\s+(?:season|part|cour)|(?:season|part|cour)\s*(?:\d{1,2}|i{1,3}|iv|v)|s\d{1,2})\b/ig, " ")
    .replace(/[^\p{L}\p{N}'’]+/gu, " ").replace(/\s+/g, " ").trim();
}
function likeness(a, b) {
  var x = significant(a), y = significant(b);
  if (!x.length || !y.length) return 0;
  var pa = titleParts(a), pb = titleParts(b);
  if (pa.base === pb.base && (pa.season || 1) === (pb.season || 1) && (pa.part || 1) === (pb.part || 1)) return 1;
  var left = y.slice(), hits = 0;
  x.forEach(function (w) { var i = left.indexOf(w); if (i >= 0) { hits += 1; left.splice(i, 1); } });
  return 2 * hits / (x.length + y.length);
}
function either(list) { return list.length > 1 ? "(" + list.join(" | ") + ")" : list[0] || ""; }
function nth(n) { return n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"); }
env.$scannerUtils = {
  normalizeTitle: function (t) {
    var p = titleParts(t), tokens = tokensOf(t);
    return {
      original: String(t), normalized: tokens.join(" "), cleanBaseTitle: tokensOf(cleanTitle(t)).join(" "),
      denoisedTitle: significant(t).join(" "), tokens: tokens,
      season: p.season || -1, part: p.part || -1, year: p.year || p.plainYear || -1, isMain: false
    };
  },
  extractPartNumber: function (t) { return titleParts(t).part || -1; },
  extractSeasonNumber: function (t) { return titleParts(t).season || -1; },
  extractYear: function (t) { var m = /(?:^|\D)((?:19|20)\d\d)(?!\d)/.exec(String(t)); return m ? Number(m[1]) : -1; },
  compareTitles: likeness,
  findBestMatch: function (target, list) {
    var best = "", top = -1;
    (list || []).forEach(function (c) { var s = likeness(target, c); if (s > top) { top = s; best = c; } });
    return best;
  },
  getSignificantTokens: significant,
  buildSearchQuery: function (t) { return significant(cleanTitle(t)).join(" "); },
  buildAdvancedQuery: function (list) {
    var out = [];
    (list || []).forEach(function (t) { var c = env.$scannerUtils.sanitizeQuery(t); if (c && out.indexOf(c) < 0) out.push(c); });
    return either(out);
  },
  sanitizeQuery: function (q) { return String(q == null ? "" : q).replace(/[()|"\-+~*:\[\]{}!\/\\]+/g, " ").replace(/\s+/g, " ").trim(); },
  buildSeasonQuery: function (t, n) {
    var c = cleanTitle(t);
    return n > 1 ? either([c + " S" + (n < 10 ? "0" : "") + n, c + " Season " + n, c + " " + nth(n) + " Season"]) : c;
  },
  buildPartQuery: function (t, n) {
    var c = cleanTitle(t), roman = ["", "I", "II", "III", "IV", "V", "VI"][n];
    return n > 1 ? either([c + " Part " + n].concat(roman ? [c + " Part " + roman] : [], [c + " " + nth(n) + " Cour"])) : c;
  },
  buildSmartSearchTitles: function (list) {
    var out = [], season = -1, part = -1;
    function add(t) { if (t && t.length > 2 && !out.some(function (x) { return foldTitle(x) === foldTitle(t); })) out.push(t); }
    (list || []).filter(Boolean).forEach(function (t) {
      var p = titleParts(t);
      if (season < 0 && p.season) season = p.season;
      if (part < 0 && p.part) part = p.part;
      add(cleanTitle(t));
      var cut = String(t).split(/:\s|\s[-–]\s/)[0];
      if (cut !== String(t) && cut.length > 4) add(cleanTitle(cut));
    });
    return { titles: out, season: season, part: part };
  }
};
env.$torrentUtils = {
  getMagnetLinkFromTorrentData: function (b64) {
    var s = atob(String(b64)), at = 0, info = null, trackers = [], name = "";
    function read(top) {
      var c = s.charAt(at), end;
      if (c === "i") { end = s.indexOf("e", at); var n = Number(s.slice(at + 1, end)); at = end + 1; return n; }
      if (c === "l") { at++; var list = []; while (s.charAt(at) !== "e") { if (at >= s.length) throw new Error("not a torrent file"); list.push(read()); } at++; return list; }
      if (c === "d") {
        at++;
        var map = {};
        while (s.charAt(at) !== "e") {
          if (at >= s.length) throw new Error("not a torrent file");
          var key = read(), from = at;
          map["$" + key] = read();
          if (top && key === "info") info = s.slice(from, at);
        }
        at++;
        return map;
      }
      if (!/[0-9]/.test(c)) throw new Error("not a torrent file");
      end = s.indexOf(":", at);
      var size = Number(s.slice(at, end)), from2 = end + 1;
      at = from2 + size;
      return s.slice(from2, at);
    }
    var root = read(true);
    if (!info) throw new Error("not a torrent file");
    try { name = decodeURIComponent(escape(root.$info.$name || "")); } catch (e) { name = root.$info.$name || ""; }
    [root.$announce].concat.apply([root.$announce], root["$announce-list"] || []).forEach(function (u) {
      if (typeof u === "string" && u && trackers.indexOf(u) < 0) trackers.push(u);
    });
    var hash = env.CryptoJS.SHA1(env.CryptoJS.enc.Latin1.parse(info)).toString();
    return "magnet:?xt=urn:btih:" + hash + (name ? "&dn=" + encodeURIComponent(name) : "") +
      trackers.map(function (u) { return "&tr=" + encodeURIComponent(u); }).join("");
  }
};
`;

/** Reads a release name: "[Group] Show S2 - 05 (1080p)", "Show.S02E05.1080p", "Show (01-12) [BD]". */
export const RELEASE_NAMES = String.raw`
function releaseParts(value) {
  var s = String(value == null ? "" : value).replace(/\.(mkv|mp4|avi|webm|m4v|torrent)$/i, "").replace(/_/g, " ");
  if (!/\s/.test(s.replace(/\[[^\]]*\]/g, "").trim())) s = s.replace(/\./g, " ");
  var out = { title: "", season: 0, lastSeason: 0, episode: 0, last: 0, part: 0, year: 0, group: "" }, m;
  while ((m = /^\s*(?:\[([^\]]*)\]|【([^】]*)】)\s*/.exec(s))) {
    if (!out.group) out.group = (m[1] || m[2] || "").trim();
    if (m[0].length >= s.length) break;
    s = s.slice(m[0].length);
  }
  var cut = s.length;
  function seen(match, lead) { if (match) cut = Math.min(cut, match.index + (lead || 0)); return match; }
  function odd(n) { return n === 1080 || n === 720 || n === 480 || n === 540 || n === 360 || n === 2160 || (n > 1950 && n < 2100); }
  if ((m = seen(/(^|[\s(\[])S(\d{1,2})[\s.]*E(\d{1,4})(?:\s*[-~]\s*E?(\d{1,4})(?![0-9p]))?/i.exec(s)))) {
    out.season = Number(m[2]); out.episode = Number(m[3]); out.last = m[4] ? Number(m[4]) : 0;
  } else if ((m = seen(/(^|[\s(\[])S(\d{1,2})\s*[-~+]\s*S(\d{1,2})(?![0-9E])/i.exec(s))) || (m = seen(/(^|[\s(\[])Seasons?\s*(\d{1,2})\s*(?:[-~+&]|to)\s*(\d{1,2})(?![0-9])/i.exec(s)))) {
    out.season = Number(m[2]); out.lastSeason = Number(m[3]);
  } else {
    m = seen(/(^|[\s(\[])S(\d{1,2})(?![0-9a-z])/i.exec(s)) || seen(/(^|[\s(\[])Season\s*(\d{1,2})(?![0-9])/i.exec(s)) || seen(/(^|\s)(\d{1,2})(?:st|nd|rd|th) Season/i.exec(s));
    if (m) out.season = Number(m[2]);
    var range = /(^|[\s(\[~-])(\d{1,4})(?:v\d)?\s*[-~–]\s*(\d{1,4})(?:v\d)?(?=[\s\])]|$)/.exec(s);
    // "Part 2 - 05" and "Kaiju No. 8 - 11" are one episode each: the first number belongs to the name.
    if (range && (/(?:part|cour|season)\s*$/i.test(s.slice(0, range.index + range[1].length)) || /^[2-9]\s+[-~–]\s+\d{2}/.test(range[0].slice(range[1].length)))) range = null;
    if (range && Number(range[3]) > Number(range[2]) && !odd(Number(range[3])) && !odd(Number(range[2]))) {
      seen(range); out.episode = Number(range[2]); out.last = Number(range[3]);
    } else {
      m = /\s[-–]\s*(?:E|EP|Episode\s*|#)?(\d{1,4})(?:\.5)?(?:v\d)?(?=[\s\[(]|$)/i.exec(s) ||
        /(?:^|[\s\[(])(?:EP|Episode|E)\s*\.?(\d{1,4})(?:v\d)?(?=[\s\])]|$)/i.exec(s) ||
        /\[(\d{1,3})(?:v\d)?(?:\s*END)?\]/i.exec(s) || /\s(\d{2,3})(?:v\d)?\s*(?=[\[(])/.exec(s) || /\s(\d{2,3})$/.exec(s);
      if (m && !odd(Number(m[1]))) { seen(m); out.episode = Number(m[1]); }
    }
  }
  if ((m = /[(\[]((?:19|20)\d\d)[)\]]/.exec(s))) out.year = Number(m[1]);
  seen(/[\[(]?\b(?:\d{3,4}p|4k|\d{3,4}x\d{3,4}|blu-?ray|bdrip|bdremux|bd|web-?dl|webrip|dvdrip|dvd|hevc|x26[45]|batch|complete|dual[- ]audio|multi[- ]audio|multi-?subs?)\b/i.exec(s));
  seen(/\s*[\[【]/.exec(s));
  out.title = s.slice(0, cut).replace(/[\s\-–:|(\[]+$/, "").trim();
  out.part = titleParts(out.title).part;
  return out;
}
`;

/** Everything before the format's own host: engine pieces, settings, the runtime and the provider. */
export function seanimeBase(code: string, meta: SeanimeMeta, runtime: string): string {
  const preferences = seanimeValues(meta);
  const given = {
    identity: { id: meta.id, name: meta.name },
    preferences,
    fields: meta.fields ?? [],
    missing: missingSettings(meta),
    runtime,
    code: fillPreferences(code, preferences),
  };
  return (
    BARE_PRELUDE +
    Object.entries(given)
      .map(([name, value]) => `var ${name} = ${JSON.stringify(value)};\n`)
      .join("") +
    HOST_TOOLS +
    TITLE_MATCH +
    RELEASE_NAMES +
    SEANIME_ENV +
    SEANIME_EXTRAS +
    SEANIME_LOAD +
    SEANIME_CALLS +
    ANIME_TOOLS
  );
}

const ANIME_TOOLS = String.raw`
// A season or part named at the end only narrows a search the site may not understand.
function broadTitle(t) {
  var s = String(t).replace(/[\s:\-–]*\b(?:\d{1,2}(?:st|nd|rd|th) season|season \d{1,2}|(?:part|cour) (?:\d{1,2}|ii|iii|iv)|\d{1,2}(?:st|nd|rd|th) (?:part|cour)|ii|iii|iv)\b.*$/i, "").trim();
  return s.length > 2 ? s : "";
}
function pad2(n) { return (n < 10 ? "0" : "") + n; }
function animeNames(req) {
  var a = req.anime, t = a.titles || {}, main = [], other = [];
  function add(list, v) { v = words(v); if (v && main.indexOf(v) < 0 && other.indexOf(v) < 0) list.push(v); }
  add(main, t.romaji); add(main, t.english); add(main, t.native);
  if (!main.length) add(main, req.title);
  (a.synonyms || []).forEach(function (s) { add(other, s); });
  return { titles: main, synonyms: other, year: a.startDate ? Number(a.startDate.year) || 0 : 0, show: Number(req.season) > 1 ? words(req.title) : "" };
}
function queriesFor(names, limit) {
  var out = [], had = {};
  function add(q) { var k = foldTitle(q); if (q && k.length > 1 && !had[k]) { had[k] = true; out.push(q); } }
  var latin = function (t) { return /[a-z]{2}/i.test(t); };
  var main = names.titles.filter(latin);
  (main.length ? main : names.titles).forEach(add);
  main.forEach(function (t) { add(broadTitle(t)); });
  names.synonyms.filter(latin).slice(0, 2).forEach(add);
  return out.slice(0, limit);
}
function mediaFor(req, names) {
  var a = req.anime, t = a.titles || {};
  return {
    id: Number(a.anilistId) || 0, idMal: Number(a.malId) || undefined, status: words(a.status) || "NOT_YET_RELEASED",
    format: words(a.format) || (req.type === "movie" ? "MOVIE" : "TV"),
    englishTitle: words(t.english) || undefined, romajiTitle: words(t.romaji) || words(t.english) || words(req.title),
    episodeCount: Number(a.episodeCount) || -1, absoluteSeasonOffset: Number(a.absoluteOffset) || 0,
    synonyms: names.titles.concat(names.synonyms), isAdult: a.isAdult === true,
    startDate: a.startDate || undefined
  };
}
// Providers throw both for "nothing here" and for a site that is down; only the second is a fault.
function isMiss(text) {
  return /\bno (?:\w+ ){0,2}(?:anime|results?|matches|match|episodes?|servers?|videos?|sources?|streams?|torrents?|links?|data)\b|not found|could(?:n.t| not) find|does(?:n.t| not) exist|not available|unavailable/i.test(text);
}
/** What a provider that found nothing should report: an empty list, or the fault that stopped it. */
function verdict(found, errors, answered) {
  if (found.length) return found;
  var faults = errors.filter(function (e) { return !isMiss(e); });
  if (faults.length && !answered) throw new Error(faults[0]);
  return [];
}
function settingsForm() {
  return fields.map(function (f) {
    return { type: f.type, key: f.key, label: f.label, defaultValue: f.defaultValue, options: f.options, isPassword: f.isPassword, description: f.description };
  });
}
`;
