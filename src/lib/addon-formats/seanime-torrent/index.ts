import { parseSeanimeListing, seanimeBase, type SeanimeMeta } from "../shared/seanime";
import type { AddonEntry } from "../shared/text";

const HOST = String.raw`
var MAX_TORRENTS = 40;
var settled = null;
function providerSettings() {
  if (!settled) settled = ask("getSettings", []).then(function (s) {
    var f = s && Array.isArray(s.smartSearchFilters) ? s.smartSearchFilters : [];
    return { smart: !!(s && s.canSmartSearch), batch: f.indexOf("batch") >= 0, best: f.indexOf("bestReleases") >= 0 };
  }, function () { return { smart: false, batch: false, best: false }; });
  return settled;
}
/**
 * Whether a release holds the episode that was asked for. Releases name either the entry itself
 * ("Show 2nd Season - 05"), the show with its season ("Show S02E05"), or the show with a running
 * number ("Show - 17").
 */
function releaseJudge(req, names) {
  var a = req.anime, n = Number(a.episode) || 1, offset = Number(a.absoluteOffset) || 0;
  var one = req.type === "movie" || Number(a.episodeCount) === 1;
  var entry = titleScorer({ titles: names.titles, synonyms: names.synonyms, year: names.year, show: names.show });
  var season = Number(req.season) || 0, episode = Number(req.episode) || 0;
  var running = Number(req.absoluteEpisode) || (offset ? offset + n : 0);
  var show = words(req.title) ? titleScorer({ titles: [req.title], synonyms: [] }) : function () { return 0; };
  var years = [names.year, Number(req.year) || 0].filter(Boolean);
  function holds(r, e) { return e > 0 && (r.last ? e >= r.episode && e <= r.last : e === r.episode); }
  return function (t) {
    var r = releaseParts(t.name), batch = t.isBatch === true || r.last > 0 || (!r.episode && !one);
    if (!r.episode && Number(t.episodeNumber) > 0) { r.episode = Number(t.episodeNumber); if (!t.isBatch) batch = false; }
    if (t.confirmed === true && one) return { batch: false };
    return byName(r, batch) || (t.confirmed === true ? confirmed(r, batch) : null);
  };
  function byName(r, batch) {
    // "Show 2nd Season S01E05" counts from 1 within the second season.
    var said = Math.max.apply(null, namedParts(r.title).map(function (p) { return p.loose ? 0 : p.season; }));
    if (said > 1 && r.season > 1 && said !== r.season) return null;
    var asEntry = entry(r.season && !said ? r.title + " Season " + r.season : r.title, r.year) || (said ? 0 : entry(r.title + (r.season > 1 ? " " + r.season : ""), r.year));
    if (asEntry && (one || !r.episode || holds(r, n) || (offset && holds(r, offset + n)))) return { batch: batch && !one };
    if (one || said > 1 || !show(r.title)) return null;
    if (r.year && !r.season && years.length && !years.some(function (y) { return Math.abs(y - r.year) <= 1; })) return null;
    if (r.season) {
      if (r.lastSeason) return season >= r.season && season <= r.lastSeason ? { batch: true } : null;
      return r.season === season && (!r.episode || holds(r, episode)) ? { batch: batch } : null;
    }
    if (r.episode && (holds(r, running) || (season === 1 && holds(r, episode)))) return { batch: batch };
    return !r.episode && season === 1 ? { batch: true } : null;
  }
  /**
   * The provider vouches for the show, whatever the release calls it. Some vouch for everything a search by name gave,
   * so a release that says it is another season is refused all the same.
   */
  function confirmed(r, batch) {
    var known = names.titles.concat(names.synonyms).map(titleParts), whole = titleParts(req.title).base;
    var right = seasonsWanted(names, season, true), has = namedParts(r.title);
    // An arc has a name of its own ("Bleach: Thousand-Year Blood War"), and its releases may count from season 1 again.
    var own = has.some(function (p) {
      return p.base !== whole && known.some(function (k) { return k.base === p.base && k.season < 2 && k.part < 2 && !k.year; });
    });
    var arc = own || has.some(function (p) { return whole && p.base.length > whole.length && p.base.indexOf(whole) === 0; });
    function ok(have, want) { have = have.filter(Boolean); return !have.length || have.some(function (x) { return want.indexOf(x) >= 0; }); }
    var seasons = has.map(function (p) { return p.loose ? 0 : p.season; }).concat(r.season);
    if (r.lastSeason) { if (season < r.season || season > r.lastSeason) return null; }
    else if (!ok(seasons, arc ? right.seasons.concat(1) : right.seasons)) return null;
    if (!seasons.some(Boolean) && !ok(has.map(function (p) { return p.part; }), right.parts.concat(known.map(function (k) { return k.part; })))) return null;
    if (r.year && !seasons.some(Boolean) && years.length && !years.some(function (y) { return Math.abs(y - r.year) <= 1; })) return null;
    // "Show - 03" is the first season's: a later one has its running number, or says which it is.
    var plain = season > 1 && !own && !seasons.some(function (x) { return x > 1; }) && has.some(function (p) {
      return p.base === whole || known.some(function (k) { return k.base.indexOf(p.base) === 0; });
    });
    var fits = batch || !r.episode || holds(r, running) || (episode !== n && holds(r, episode)) || (!plain && holds(r, n));
    return fits ? { batch: batch } : null;
  }
}
function base32(s) {
  var A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", bits = "", out = "";
  s.toUpperCase().split("").forEach(function (c) { bits += ("00000" + A.indexOf(c).toString(2)).slice(-5); });
  for (var i = 0; i + 4 <= bits.length; i += 4) out += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return out.slice(0, 40);
}
function hashIn(v) {
  var s = words(v), m = /^([0-9a-f]{40})$/i.exec(s) || /urn:btih:([0-9a-f]{40})(?![0-9a-z])/i.exec(s);
  if (m) return m[1].toLowerCase();
  m = /^([A-Z2-7]{32})$/i.exec(s) || /urn:btih:([A-Z2-7]{32})(?![0-9a-z])/i.exec(s);
  return m ? base32(m[1]) : "";
}
function trackersIn(magnet) {
  var out = [];
  words(magnet).replace(/[?&]tr(?:\.\d+)?=([^&]+)/g, function (_, v) {
    try { v = decodeURIComponent(v.replace(/\+/g, "%20")); } catch (e) { return ""; }
    if (/^(udp|https?|wss?):\/\//i.test(v) && out.indexOf("tracker:" + v) < 0) out.push("tracker:" + v);
    return "";
  });
  return out.slice(0, 30);
}
function known(t) {
  var magnet = [t.magnetLink, t.link, t.downloadUrl].map(words).filter(function (u) { return /^magnet:/i.test(u); })[0] || "";
  var hash = hashIn(t.infoHash) || hashIn(magnet);
  return hash ? { hash: hash, magnet: magnet } : null;
}
/** The hash the row carries, else the one its magnet names, else whatever the provider can look up. */
function locate(t) {
  var at = known(t), magnet = "";
  if (at) return Promise.resolve(at);
  return ask("getTorrentInfoHash", [t]).then(hashIn, function () { return ""; }).then(function (found) {
    if (found) return { hash: found, magnet: magnet };
    return ask("getTorrentMagnetLink", [t]).then(function (m) {
      if (!hashIn(m)) throw new Error("No hash for " + words(t.name));
      return { hash: hashIn(m), magnet: words(m) };
    });
  });
}
harbor.register({
  id: identity.id,
  name: identity.name,
  settings: function () { return settingsForm(); },
  streams: function (req) {
    if (!req || !req.anime) return [];
    if (missing.length) { note("Needs settings first: " + missing.join(", ")); return []; }
    var a = req.anime, names = animeNames(req), media = mediaFor(req, names), judge = releaseJudge(req, names);
    var n = Number(a.episode) || 1, one = req.type === "movie" || Number(a.episodeCount) === 1;
    var found = [], had = {}, tally = { answered: 0, errors: [] };
    function take(list) {
      tally.answered += 1;
      rows(list).forEach(function (t) {
        var key = hashIn(t.infoHash) || hashIn(t.magnetLink) || words(t.link) || words(t.name);
        if (!words(t.name) || !key || had[key]) return;
        var fit = judge(t);
        if (!fit) return;
        had[key] = true;
        found.push({ t: t, batch: fit.batch });
      });
    }
    function fail(e) { if (isMiss(reason(e))) tally.answered += 1; else tally.errors.push(reason(e)); }
    function smart(batch) {
      return ask("smartSearch", [{
        media: media, query: "", batch: batch, episodeNumber: n, resolution: "",
        anidbAID: Number(a.anidbId) || 0, anidbEID: Number(a.anidbEpisodeId) || 0, bestReleases: false
      }]).then(take, fail);
    }
    function plain() {
      var queries = queriesFor(names, 2).map(function (q) { return one ? q : q + " " + pad2(n); });
      // Release groups often number a later season from the first episode of the show.
      var running = Number(req.absoluteEpisode) || (Number(a.absoluteOffset) > 0 ? Number(a.absoluteOffset) + n : 0);
      if (!one && running > n && words(req.title)) queries.push(words(req.title) + " " + pad2(running));
      return pool(queries, 2, function (q) { return ask("search", [{ media: media, query: q }]).then(take, fail); });
    }
    function ranked() {
      return found.slice().sort(function (x, y) {
        return (x.batch ? 1 : 0) - (y.batch ? 1 : 0) || (y.t.isBestRelease ? 1 : 0) - (x.t.isBestRelease ? 1 : 0) ||
          (Number(y.t.seeders) || 0) - (Number(x.t.seeders) || 0);
      }).slice(0, MAX_TORRENTS);
    }
    function stream(f, at) {
      var t = f.t, name = words(t.name), quality = qualityIn(t.resolution, name), seeders = Number(t.seeders);
      // A provider that never counts seeders says 0 for everything.
      var counted = found.some(function (x) { return Number(x.t.seeders) > 0; });
      return {
        infoHash: at.hash, sources: trackersIn(at.magnet), name: identity.name, title: name, filename: name,
        description: [f.batch ? "Batch" : "", words(t.releaseGroup), t.isBestRelease === true ? "Best release" : ""].filter(Boolean).join(" · ") || undefined,
        size: Number(t.size) > 0 ? Number(t.size) : words(t.formattedSize) || undefined,
        seeders: isFinite(seeders) && seeders >= 0 && counted ? seeders : undefined,
        quality: quality, provider: words(t.releaseGroup) || undefined, isBatch: f.batch,
        bingeGroup: [identity.id, words(t.releaseGroup), quality].join("|")
      };
    }
    // Filled by place, so slow lookups don't disturb the order; a failed one leaves a gap.
    var out = [];
    function ready() { return out.filter(Boolean); }
    /** When one search is still out at the end: what the others found, where the hash is known. */
    function soFar() {
      if (ready().length) return ready();
      return ranked().map(function (f) { var at = known(f.t); return at && stream(f, at); }).filter(Boolean);
    }
    var work = providerSettings().then(function (s) {
      if (!s.smart) return plain();
      var jobs = [smart(false)];
      if (s.batch && !one && /^(FINISHED|COMPLETED)$/i.test(media.status)) jobs.push(smart(true));
      return Promise.all(jobs).then(function () { return found.length ? null : plain(); });
    }).then(function () {
      return pool(ranked(), 6, function (f, i) {
        return locate(f.t).then(function (at) { out[i] = stream(f, at); });
      });
    }).then(function (done) {
      if (found.length && !ready().length) throw new Error(done.errors[0] || "No torrent could be opened");
      return verdict(ready(), tally.errors, tally.answered);
    });
    return within(work, budgetOf(req), soFar);
  }
});
`;

/** Plugin source for one Seanime `anime-torrent-provider`. `code` is plain JavaScript. */
export function composeSeanimeTorrent(code: string, meta: SeanimeMeta, runtime: string): string {
  return seanimeBase(code, meta, runtime) + HOST;
}

export function parseSeanimeTorrentListing(json: unknown, url: string): AddonEntry[] {
  return parseSeanimeListing(json, url).filter((entry) => entry.format === "seanime-torrent");
}
