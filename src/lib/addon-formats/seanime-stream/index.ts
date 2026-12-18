import { parseSeanimeListing, seanimeBase, type SeanimeMeta } from "../shared/seanime";
import type { AddonEntry } from "../shared/text";

// Seanime numbers episodes per AniList entry, so a season of a show is a title of its own here.
const HOST = String.raw`
var settled = null;
function providerSettings() {
  if (!settled) settled = ask("getSettings", []).then(function (s) {
    var servers = (s && Array.isArray(s.episodeServers) ? s.episodeServers : []).map(words).filter(Boolean);
    return { servers: servers.length ? servers.slice(0, 8) : ["default"], dub: !!(s && s.supportsDub) };
  }, function () { return { servers: ["default"], dub: false }; });
  return settled;
}
function kindOf(row) {
  var k = words(row.subOrDub).toLowerCase();
  return k === "dub" || k === "both" || k === "sub" ? k : /\bdub(bed)?\b/i.test(words(row.title)) ? "dub" : "";
}
/** The site's pages for the title, best first: the sub ones or the dub ones. */
function findShow(req, names, dub, tally, right) {
  var media = mediaFor(req, names), queries = queriesFor(names, 5), wanted = { titles: names.titles, synonyms: names.synonyms, year: names.year, show: names.show };
  var year = names.year || Number(req.year) || 0;
  var heard = 0;
  function next(at) {
    // A missing dub says nothing about the sub, so only the sub search can end as "not here".
    if (at >= queries.length) { if (heard && !dub) tally.answered += 1; return []; }
    return ask("search", [{ media: media, query: queries[at], dub: dub, year: year }]).then(function (found) {
      heard += 1;
      var hits = matching(rows(found).filter(function (r) { return words(r.id); }), wanted, function (r) { return words(r.title); }, function (r) { return r.year; })
        .filter(function (r) { return seasonFits([r.url, r.id], right); });
      var same = hits.filter(function (r) { var k = kindOf(r); return dub ? k === "dub" || k === "both" : k !== "dub"; });
      if (!same.length && dub) same = hits;
      return same.length ? same.slice(0, 3) : next(at + 1);
    }, function (e) {
      if (isMiss(reason(e))) heard += 1; else tally.errors.push(reason(e));
      return next(at + 1);
    });
  }
  return Promise.resolve(next(0));
}
function pickEpisode(list, req, rivals) {
  var a = req.anime;
  var eps = rows(list).map(function (e) { return { row: e, n: Number(e.number) }; }).filter(function (e) { return words(e.row.id) || words(e.row.url); });
  if (!eps.length) return null;
  if (eps.length === 1 && (req.type === "movie" || Number(a.episodeCount) === 1)) return eps[0].row;
  var want = entryNumber(a, eps.map(function (e) { return e.n; }), rivals);
  var hit = eps.filter(function (e) { return e.n === want; })[0];
  return hit ? hit.row : null;
}
function language(v) { var s = words(v); return s || undefined; }
function toStreams(answer, show, episode, server, dub, at) {
  if (!answer) return [];
  var out = [];
  rows(answer.videoSources).forEach(function (v) {
    var url = words(v.url), type = words(v.type).toLowerCase();
    if (!isWeb(url) || type === "iframe" || type === "embed") return;
    var label = words(v.label), quality = words(v.quality);
    var said = [quality, label].filter(function (x, i, all) { return x && !/^(auto|default|unknown)$/i.test(x) && all.indexOf(x) === i; }).join(" ");
    var spoken = /\bdub/i.test(said + " " + server) ? "Dub" : /\bsub/i.test(said + " " + server) ? "Sub" : dub ? "Dub" : "Sub";
    out.push({
      url: url, name: identity.name, provider: words(answer.server) || server,
      title: [words(show.title), words(episode.title) && words(episode.title) !== words(show.title) ? words(episode.title) : "Episode " + at, spoken, said].filter(Boolean).join(" · "),
      quality: qualityIn(quality, label), language: spoken,
      headers: headersOf(answer.headers, v.headers),
      subtitles: rows(v.subtitles || answer.subtitles).filter(function (s) { return isWeb(words(s.url)); }).map(function (s) {
        return { url: words(s.url), lang: language(s.language) || language(s.label), id: words(s.id) || words(s.url) };
      }),
      bingeGroup: [identity.id, server, spoken, quality || label].join("|")
    });
  });
  return out;
}
harbor.register({
  id: identity.id,
  name: identity.name,
  settings: function () { return settingsForm(); },
  streams: function (req) {
    if (!req || !req.anime) return [];
    if (missing.length) { note("Needs settings first: " + missing.join(", ")); return []; }
    var names = animeNames(req), found = [], tally = { answered: 0, errors: [] }, urls = {};
    function keep(list) { list.forEach(function (s) { if (!urls[s.url]) { urls[s.url] = true; found.push(s); } }); }
    var right = seasonsWanted(names, Number(req.season) || 0, false);
    /** Plays the first of the pages whose list holds the episode and is the right season's. */
    function watch(pages, dub, servers) {
      var show = pages[0], rest = pages.slice(1);
      return ask("findEpisodes", [show.id]).then(function (list) {
        var episode = pickEpisode(list, req, !dub && !Number(show.year) && rest.length > 0);
        if (episode && !seasonFits([episode.url, episode.id], right)) { note("Another season of " + words(show.title)); episode = null; }
        if (!episode) {
          tally.answered += 1;
          note("No episode " + req.anime.episode + " of " + words(show.title));
          return rest.length ? watch(rest, dub, servers) : null;
        }
        return pool(servers, 8, function (server) {
          return ask("findEpisodeServer", [episode, server]).then(function (a) { tally.answered += 1; keep(toStreams(a, show, episode, server, dub, Number(req.anime.episode) || 1)); });
        }).then(function (done) { tally.errors = tally.errors.concat(done.errors); });
      }).catch(function (e) { tally.errors.push(reason(e)); });
    }
    var work = providerSettings().then(function (s) {
      var sub = findShow(req, names, false, tally, right);
      var jobs = [sub.then(function (show) { return show.length ? watch(show, kindOf(show[0]) === "dub", s.servers) : null; })];
      if (s.dub) jobs.push(Promise.all([sub, findShow(req, names, true, tally, right)]).then(function (both) {
        // One page holding both languages has been asked already.
        var asked = both[0].map(function (r) { return words(r.id); });
        var fresh = both[1].filter(function (r) { return asked.indexOf(words(r.id)) < 0; });
        return fresh.length ? watch(fresh, true, s.servers) : null;
      }));
      return Promise.all(jobs);
    }).then(function () { return verdict(found, tally.errors, tally.answered); });
    return within(work, budgetOf(req), function () { return found.slice(); });
  }
});
`;

/** Plugin source for one Seanime `onlinestream-provider`. `code` is plain JavaScript. */
export function composeSeanimeStream(code: string, meta: SeanimeMeta, runtime: string): string {
  return seanimeBase(code, meta, runtime) + HOST;
}

export function parseSeanimeStreamListing(json: unknown, url: string): AddonEntry[] {
  return parseSeanimeListing(json, url).filter((entry) => entry.format === "seanime-stream");
}
