// Decides whether a provider's search result is the title that was asked for. A wrong show is worse
// than no show, so a result has to carry the same name, the same season and the same part; a name
// that merely starts the same way ("Naruto", "Naruto Shippuden") is a different title.
//
// Written as ES5-style source text because it runs inside the plugin sandbox, not here.
export const TITLE_MATCH = String.raw`
var ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9 };
var COUNTED = ["", "one", "two", "three", "four", "five", "six"];
var ORDINAL = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6 };
function foldTitle(value) {
  var s = String(value == null ? "" : value);
  try { s = s.normalize("NFKD").replace(/[̀-ͯ]/g, ""); } catch (e) { /* older engine */ }
  return s.toLowerCase().replace(/&(?:#0*39|#x0*27|apos|#8217|rsquo);/g, "").replace(/&amp;|&/g, " and ").replace(/['’‘\x60´]/g, "").replace(/\s+/g, " ").trim();
}
function titleParts(value) {
  var s = foldTitle(value), season = 0, part = 0, year = 0, loose = false;
  s = s.replace(/[(\[]\s*((?:english |original |japanese )?(?:dub|sub|dubbed|subbed|tv|uncensored|uncut|bd|blu-?ray|movie|ona|ova|hd|raw))\s*[)\]]/g, " ");
  s = s.replace(/[(\[]\s*((?:19|20)\d\d)\s*[)\]]/g, function (_, y) { year = Number(y); return " "; });
  s = s.replace(/[\s\-–|:]+(?:english |eng )?(?:dub|sub|dubbed|subbed)\s*$/, "");
  s = s.replace(/(^|[^a-z0-9])(\d{1,2})(?:st|nd|rd|th) season(?![a-z0-9])/, function (_, b, n) { season = Number(n); return b + " "; });
  s = s.replace(/(^|[^a-z0-9])(first|second|third|fourth|fifth|sixth) season(?![a-z0-9])/, function (_, b, n) { season = ORDINAL[n]; return b + " "; });
  s = s.replace(/(^|[^a-z0-9])season\s*(\d{1,2})(?![a-z0-9])/, function (_, b, n) { season = Number(n); return b + " "; });
  s = s.replace(/(^|[^a-z0-9])season\s+(ii|iii|iv|v|vi|vii|viii|ix|one|two|three|four|five|six)(?![a-z0-9])/, function (_, b, n) { season = ROMAN[n] || COUNTED.indexOf(n); return b + " "; });
  s = s.replace(/(^|[^a-z0-9])s0?(\d{1,2})(?![a-z0-9])/, function (_, b, n) { if (!season) season = Number(n); return b + " "; });
  s = s.replace(/(\d{1,2})\s*期/, function (_, n) { season = Number(n); return " "; });
  s = s.replace(/(^|[^a-z0-9])(?:part|cour)\s*(\d{1,2}|i{1,3}|iv|v)(?![a-z0-9])/, function (_, b, n) { part = ROMAN[n] || Number(n) || 1; return b + " "; });
  s = s.replace(/(^|[^a-z0-9])(\d{1,2})(?:st|nd|rd|th) (?:part|cour)(?![a-z0-9])/, function (_, b, n) { part = Number(n); return b + " "; });
  s = s.replace(/[\s\-–:,.|(\[]+$/, "").trim();
  if (!season) {
    var tail = /^(.*[^\s\d.:].*?)[\s:]+(ii|iii|iv|v|vi|vii|viii|ix|[2-9])$/.exec(s);
    if (tail) { season = ROMAN[tail[2]] || Number(tail[2]); loose = !ROMAN[tail[2]]; s = tail[1]; }
  }
  var bare = /^(.*\S)\s+((?:19|20)\d\d)$/.exec(s);
  return {
    // "loose": only a bare number at the end, which may belong to the name ("Kaiju No. 8").
    base: compactTitle(s), season: season, part: part, year: year, loose: loose,
    plain: bare ? compactTitle(bare[1]) : "", plainYear: bare ? Number(bare[2]) : 0
  };
}
function compactTitle(s) {
  var out = s.replace(/[^\p{L}\p{N}]+/gu, "");
  return out || s.replace(/\s+/g, "");
}
/** Edits between two names, giving up past "max". */
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  var prev = [], i, j;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    var row = [i], low = i;
    for (j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      if (row[j] < low) low = row[j];
    }
    if (low > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}
function digitsOf(s) { return s.replace(/[^0-9]+/g, " ").trim(); }
/** The name on its own, without a trailing "(other name)", the other name, and either side of " / ". */
function titleForms(value) {
  var s = String(value == null ? "" : value).trim(), out = [s];
  var m = /^(.+?)\s*[(\[]([^()\[\]]{3,})[)\]]\s*$/.exec(s);
  if (m && !/^\s*(?:19|20)\d\d\s*$/.test(m[2])) out.push(m[1], m[2]);
  if (/\s[\/|]\s/.test(s)) s.split(/\s[\/|]\s/).forEach(function (x) { if (x.trim().length > 2) out.push(x); });
  return out;
}
function sameTitle(have, want, wantYear) {
  if (!have.base || !want.base) return 0;
  if ((have.season || 1) !== (want.season || 1)) return 0;
  if ((have.part || 1) !== (want.part || 1)) return 0;
  var year = have.year, score = 0;
  if (have.base === want.base) score = 3;
  else if (have.plain && have.plain === want.base) { score = 3; year = year || have.plainYear; }
  else if (want.plain && want.plain === have.base) score = 2;
  else {
    var size = Math.min(have.base.length, want.base.length), slack = size >= 24 ? 2 : size >= 12 ? 1 : 0;
    if (slack && digitsOf(have.base) === digitsOf(want.base) && distance(have.base, want.base, slack) <= slack) score = 1;
  }
  if (score && year && wantYear && Math.abs(year - wantYear) > 1) return 0;
  return score;
}
/**
 * A result's name in each of its forms. "Frieren 2nd Season (Sousou no Frieren)" is the second season
 * under both names, so a season or part one form leaves out is taken from the others.
 */
function namedParts(name) {
  var all = titleForms(name).map(titleParts);
  return all.map(function (p) {
    var out = {}, k;
    for (k in p) out[k] = p[k];
    all.forEach(function (o) {
      if (!out.season && o.season && (!o.loose || o.base === p.base)) out.season = o.season;
      if (!out.part && o.part) out.part = o.part;
      if (!out.year && o.year) out.year = o.year;
    });
    return out;
  });
}
/**
 * wanted: { titles: [main names], synonyms: [other names], year, show }
 * "show" is the whole show's name when a later season is wanted: as another name it fits any season.
 * Gives a function that scores one result's name: 0 for another title, more for a closer one.
 */
function titleScorer(wanted) {
  var main = (wanted.titles || []).filter(Boolean).map(titleParts);
  var marked = main.some(function (p) { return p.season > 1 || p.part > 1; }), show = wanted.show ? titleParts(wanted.show).base : "";
  var extra = (wanted.synonyms || []).filter(function (s) { return foldTitle(s).length >= 4; }).map(titleParts)
    // "Overlord" listed as another name of "Overlord II" would let the first season in.
    .filter(function (p) { return p.base.length >= 4 && ((!marked && p.base !== show) || p.season > 1 || p.part > 1); });
  return function (name, year) {
    var best = 0;
    namedParts(name).forEach(function (have, at) {
      if (!have.year && Number(year) > 1900) have.year = Number(year);
      main.forEach(function (want) { var s = sameTitle(have, want, wanted.year); if (s) best = Math.max(best, s * 2 - (at ? 1 : 0)); });
      extra.forEach(function (want) { var s = sameTitle(have, want, wanted.year); if (s) best = Math.max(best, s); });
    });
    return best;
  };
}
/** The results that are the wanted title, best first, the site's own order kept between equals. */
function matching(list, wanted, nameOf, yearOf) {
  var score = titleScorer(wanted);
  return list.map(function (row, at) {
    return { row: row, at: at, score: score(nameOf(row), yearOf ? yearOf(row) : 0) };
  }).filter(function (x) { return x.score > 0; })
    .sort(function (a, b) { return b.score - a.score || a.at - b.at; })
    .map(function (x) { return x.row; });
}
/**
 * The seasons and parts that are right for what was asked. "season" is the show's own numbering;
 * "whole" means the show is wanted by that number alone, not one season's own entry.
 */
function seasonsWanted(names, season, whole) {
  var main = (names.titles || []).map(titleParts), out = { seasons: [], parts: [], later: false, names: [] };
  main.forEach(function (p) {
    if (p.season > 1) out.seasons.push(p.season);
    if (p.part > 1) out.parts.push(p.part);
    if (p.season > 1 && !p.loose) out.later = true;
    if (/[a-z]{3}/.test(p.base)) out.names.push(p.base);
  });
  if (season > 1) {
    out.seasons.push(season);
    // Sites count seasons differently; the other names of "Entertainment District Arc" say which it is there.
    (names.synonyms || []).map(titleParts).forEach(function (p) { if (p.season > 1) out.seasons.push(p.season); });
  }
  if (!out.later && !(whole && season > 1)) out.seasons.push(1);
  if (!out.parts.length) out.parts = [1].concat(out.seasons);
  return out;
}
/** Every season and part the addresses spell out, as in ".../frieren-season-2-episode-5". */
function addressSeasons(list) {
  var out = { seasons: [], parts: [], words: [] };
  list.forEach(function (href) {
    var s = String(href == null ? "" : href);
    try { s = decodeURIComponent(s); } catch (e) { /* not an encoded address */ }
    s.replace(/[?&"']season(?:_?number)?["']?\s*[=:]\s*["']?(\d{1,2})(?!\d)/ig, function (_, n) { if (Number(n)) out.seasons.push(Number(n)); return ""; });
    s.toLowerCase().replace(/^[a-z]+:\/\/[^\/]*/, "").replace(/[?#].*$/, "").replace(/\/seasons?\/(?=\d)/g, "/season-").split("/").forEach(function (bit) {
      var t = " " + bit.replace(/[^a-z0-9]+/g, " ").trim() + " ";
      out.words.push(t.replace(/ /g, ""));
      // "season 1 4" is a range or a copy's number, so it says nothing certain.
      var m = / (\d{1,2})(?:st|nd|rd|th) season /.exec(t) || / season 0?(\d{1,2}) (?!\d{1,2} )/.exec(t) ||
        / [a-z0-9]{2,} s0?(\d{1,2}) ?(?:e|ep|episode) ?\d/.exec(t) || /[a-z0-9]{3,} s0?(\d{1,2}) $/.exec(t);
      if (m) { if (Number(m[1])) out.seasons.push(Number(m[1])); }
      else if ((m = / (first|second|third|fourth|fifth|sixth) season /.exec(t))) out.seasons.push(ORDINAL[m[1]]);
      else if ((m = / [a-z0-9]{2,} (ii|iii|iv|vi|vii|viii)(?: (?:ep|episode) ?\d| $)/.exec(t))) out.seasons.push(ROMAN[m[1]]);
      // "episode 5 part 2" is half an episode, not a later part of the show.
      m = /^(?:(?! ep| episode).)* (?:part|cour) (\d) /.exec(t) || / (\d)(?:st|nd|rd|th) (?:part|cour) /.exec(t);
      if (m && Number(m[1])) out.parts.push(Number(m[1]));
    });
  });
  return out;
}
/** False when the addresses name a season or part, and only wrong ones. Most say nothing, which is fine. */
function seasonFits(list, want) {
  var said = addressSeasons(list);
  function ok(have, right) { return !have.length || have.some(function (n) { return right.indexOf(n) >= 0; }); }
  return ok(said.seasons, want.seasons) && ok(said.parts, want.parts);
}
/** A later season was asked for, and the address names the show without saying any season. */
function seasonMissing(href, want) {
  var said = addressSeasons([href]);
  return want.later && !said.seasons.length && said.words.some(function (w) { return want.names.some(function (n) { return w.indexOf(n) >= 0; }); });
}
/**
 * The number an entry's episode has in a site's list, or 0 when the list is another season's.
 * "rivals": the site has other pages that fit just as well, so a short list counts against this one.
 */
function entryNumber(a, numbers, rivals) {
  var n = Number(a.episode) || 1, offset = Number(a.absoluteOffset) || 0, count = Number(a.episodeCount) || 0;
  var known = numbers.filter(function (x) { return isFinite(x); }), low = Math.min.apply(null, known), high = Math.max.apply(null, known);
  // Some sites carry on counting from the season before.
  if (offset > 0 && low === offset + 1) return offset + n;
  if (!known.length || !count) return n;
  // Far too long for this season: it is the whole show, or the season before, counted from 1.
  if (offset > 0 && low <= 1 && high > count + Math.max(2, count * 0.15)) return offset + n;
  if (rivals && /finished/i.test(String(a.status)) && count >= 6 && high < count * 0.6) return 0;
  return n;
}
`;
