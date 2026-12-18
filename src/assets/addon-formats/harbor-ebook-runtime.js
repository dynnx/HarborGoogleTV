// Harbor's own book extensions, made the same in every Harbor app. Hand written, not built: it runs as
// text inside the plugin sandbox (the Mac's worker, JavaScriptCore on the iPhone and Apple TV), so it
// uses nothing but the language. The format is described in src/lib/addon-formats/harbor-ebook/README.md.
//
// HarborEbook.start(harbor, { id, name, code, settings }) runs the extension's code with its own
// `harbor`, then hands back a plugin whose answers every app reads the same way:
//   - the optional methods are always there (popular, detail, chapters, settings);
//   - books carry both `author` and `authors`;
//   - chapters come flat, in reading order when the extension says what that is;
//   - chapter content is { text, images, imageHeaders }, whatever the extension returned.
var HarborEbook = (function () {
  "use strict";

  var VERSION = 1;
  var HIDDEN = [
    "self", "globalThis", "window", "fetch", "XMLHttpRequest", "WebSocket", "EventSource",
    "importScripts", "indexedDB", "caches", "Worker", "SharedWorker", "BroadcastChannel",
    "MessageChannel", "postMessage", "close", "navigator", "location", "document", "Request", "Response"
  ];
  var MOST_BOOKS = 500, MOST_CHAPTERS = 20000, MOST_IMAGES = 2000, MOST_FIELDS = 80;

  function has(o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
  function isObject(v) { return v != null && typeof v === "object" && !Array.isArray(v); }
  function words(v) {
    if (typeof v === "string") { var s = v.trim(); return s ? s : undefined; }
    if (typeof v === "number" && isFinite(v)) return String(v);
    return undefined;
  }
  function finite(v) {
    if (typeof v === "number" && isFinite(v)) return v;
    if (typeof v === "string" && v.trim() && isFinite(Number(v))) return Number(v);
    return undefined;
  }
  function absolute(v, base) {
    var s = words(v);
    if (!s) return undefined;
    if (s.indexOf("//") === 0) s = "https:" + s;
    try { s = base ? new URL(s, base).href : new URL(s).href; } catch (e) { return undefined; }
    return /^https?:\/\//i.test(s) ? s : undefined;
  }
  function fail(message) { throw new Error(message); }

  // ---- HTML to text -------------------------------------------------------------------------------

  var NAMED = {
    amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "\u2013", mdash: "\u2014",
    hellip: "\u2026", lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201c", rdquo: "\u201d",
    laquo: "\u00ab", raquo: "\u00bb", copy: "\u00a9", reg: "\u00ae", trade: "\u2122", deg: "\u00b0",
    middot: "\u00b7", bull: "\u2022", eacute: "\u00e9", egrave: "\u00e8", agrave: "\u00e0",
    ccedil: "\u00e7", uuml: "\u00fc", ouml: "\u00f6", auml: "\u00e4", szlig: "\u00df", shy: ""
  };
  function decode(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, function (all, name) {
      if (name.charAt(0) === "#") {
        var n = name.charAt(1).toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        if (!isFinite(n) || n < 0 || n > 0x10ffff) return all;
        try { return String.fromCodePoint(n); } catch (e) { return all; }
      }
      var key = name.toLowerCase();
      return has(NAMED, key) ? NAMED[key] : all;
    });
  }
  function attribute(tag, name) {
    var m = new RegExp("\\s" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))", "i").exec(tag);
    return m ? decode(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]) : undefined;
  }
  var BLOCK = /<\/?(?:p|div|section|article|header|footer|aside|blockquote|h[1-6]|ul|ol|li|table|tr|pre|figure|figcaption|hr|center|dl|dt|dd)\b[^>]*>/gi;

  /** Paragraphs with an empty line between them, and the pictures in the order they came. */
  function htmlToText(html, base) {
    var images = [];
    // As in a browser, line breaks in the page's source are only spaces; <pre> keeps its own.
    var s = String(html == null ? "" : html)
      .split(/(<pre\b[\s\S]*?<\/pre\s*>)/i)
      .map(function (part, i) { return i % 2 ? part.replace(/\r?\n/g, "<br>") : part.replace(/\s+/g, " "); })
      .join("")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(script|style|noscript|template|iframe|object|embed|svg|head|button|select|nav|form)\b[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<img\b[^>]*>/gi, function (tag) {
        var src = absolute(attribute(tag, "data-src") || attribute(tag, "data-original") || attribute(tag, "src"), base);
        if (src && images.length < MOST_IMAGES) images.push(src);
        return "\n\n";
      })
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(BLOCK, "\n\n")
      .replace(/<[^>]*>/g, "");
    var text = decode(s)
      .replace(/\r/g, "")
      .split("\n")
      .map(function (line) { return line.replace(/[ \t\f\v\u00a0]+/g, " ").trim(); })
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return { text: text, images: images };
  }

  // ---- What extensions return, read one way ------------------------------------------------------

  function book(value, fallbackId) {
    if (!isObject(value)) return null;
    var out = {};
    for (var k in value) if (has(value, k)) out[k] = value[k];
    var id = words(value.id) || words(fallbackId);
    var title = words(value.title);
    if (!id || !title) return null;
    out.id = id;
    out.title = title;
    var authors = Array.isArray(value.authors) ? value.authors.map(words).filter(Boolean) : [];
    var author = words(value.author);
    if (!authors.length && author) authors = [author];
    if (authors.length) { out.authors = authors; out.author = author || authors.join(", "); }
    else { delete out.authors; delete out.author; }
    ["cover", "internalCover", "siteUrl"].forEach(function (key) {
      var url = absolute(value[key]);
      if (url) out[key] = url; else delete out[key];
    });
    var genres = Array.isArray(value.genres) ? value.genres : Array.isArray(value.tags) ? value.tags : [];
    genres = genres.map(function (g) { return isObject(g) ? words(g.name) : words(g); }).filter(Boolean);
    if (genres.length) out.genres = genres; else delete out.genres;
    delete out.tags;
    var year = finite(value.year);
    if (year !== undefined) out.year = Math.trunc(year); else delete out.year;
    if (has(value, "description")) { var about = words(value.description); if (about) out.description = about; else delete out.description; }
    return out;
  }

  function books(value) {
    if (!Array.isArray(value)) return [];
    var out = [], seen = {};
    for (var i = 0; i < value.length && out.length < MOST_BOOKS; i++) {
      var b = book(value[i]);
      if (b && !has(seen, b.id)) { seen[b.id] = true; out.push(b); }
    }
    return out;
  }

  function chapterRow(item, volume, volumeTitle) {
    var id = words(item.id);
    if (!id) return null;
    var out = {};
    for (var k in item) if (has(item, k) && k !== "chapters") out[k] = item[k];
    out.id = id;
    var number = words(item.chapter);
    if (number) out.chapter = number; else delete out.chapter;
    var title = words(item.title);
    if (title) out.title = title; else delete out.title;
    var position = finite(item.position);
    if (position !== undefined) out.position = position; else delete out.position;
    var v = words(item.volume) || volume;
    if (v) out.volume = v;
    var vt = words(item.volumeTitle) || volumeTitle;
    if (vt) out.volumeTitle = vt;
    if (!has(out, "publishAt") && has(item, "publishedAt")) out.publishAt = item.publishedAt;
    if (out.publishAt instanceof Date) out.publishAt = out.publishAt.toISOString();
    else if (out.publishAt != null && typeof out.publishAt !== "string" && typeof out.publishAt !== "number") delete out.publishAt;
    return out;
  }

  /** Nested volumes made flat. Sorted by position when every chapter has one, or by number when
   * every chapter has one; otherwise kept in the order the extension gave. */
  function chapters(value) {
    var out = [], seen = {};
    function walk(list, volume, volumeTitle) {
      for (var i = 0; i < list.length && out.length < MOST_CHAPTERS; i++) {
        var item = list[i];
        if (!isObject(item)) continue;
        if (Array.isArray(item.chapters)) {
          walk(item.chapters, words(item.volume) || words(item.title) || volume, words(item.volumeTitle) || words(item.title) || volumeTitle);
          continue;
        }
        var row = chapterRow(item, volume, volumeTitle);
        if (row && !has(seen, row.id)) { seen[row.id] = true; out.push(row); }
      }
    }
    walk(Array.isArray(value) ? value : [], undefined, undefined);
    var indexed = out.map(function (row, i) { return { row: row, i: i }; });
    var allPositions = out.length > 0 && out.every(function (r) { return r.position !== undefined; });
    var allNumbers = out.length > 0 && out.every(function (r) { return finite(r.chapter) !== undefined; });
    if (allPositions) indexed.sort(function (a, b) { return a.row.position - b.row.position || a.i - b.i; });
    else if (allNumbers) indexed.sort(function (a, b) { return finite(a.row.chapter) - finite(b.row.chapter) || a.i - b.i; });
    return indexed.map(function (x) { return x.row; });
  }

  function headers(value) {
    var out = {};
    if (!isObject(value)) return out;
    for (var k in value) if (has(value, k) && typeof value[k] === "string" && !/^x-harbor/i.test(k)) out[k] = value[k];
    return out;
  }

  function content(value) {
    if (typeof value === "string") return { text: value.replace(/\r/g, "").trim(), images: [], imageHeaders: {} };
    if (!isObject(value)) fail("The extension sent nothing for this chapter.");
    var base = absolute(value.url) || absolute(value.baseUrl);
    var text = words(value.text) || words(value.content) || words(value.body) || "";
    var images = [];
    if (words(value.html)) {
      var read = htmlToText(value.html, base);
      text = text ? text + "\n\n" + read.text : read.text;
      images = read.images;
    }
    var listed = Array.isArray(value.images) ? value.images : [];
    for (var i = 0; i < listed.length && images.length < MOST_IMAGES; i++) {
      var url = absolute(isObject(listed[i]) ? listed[i].url : listed[i], base);
      if (url && images.indexOf(url) < 0) images.push(url);
    }
    if (!text && !images.length) fail("The extension sent nothing for this chapter.");
    return { text: text.replace(/\r/g, "").trim(), images: images, imageHeaders: headers(value.imageHeaders) };
  }

  function fields(value) {
    if (!Array.isArray(value)) return [];
    var out = [];
    for (var i = 0; i < value.length && out.length < MOST_FIELDS; i++) {
      var f = value[i];
      if (!isObject(f) || !words(f.key)) continue;
      var type = f.type === "toggle" || f.type === "select" ? f.type : "text";
      var options = Array.isArray(f.options)
        ? f.options.map(function (o) {
            if (isObject(o)) { var v = words(o.value); return v ? { value: v, label: words(o.label) || v } : null; }
            var s = words(o); return s ? { value: s, label: s } : null;
          }).filter(Boolean)
        : [];
      if (type === "select" && !options.length) type = "text";
      var field = {
        key: words(f.key),
        label: words(f.label) || words(f.key),
        type: type,
        defaultValue: type === "toggle" ? f.defaultValue === true : (words(f.defaultValue) || "")
      };
      if (options.length) field.options = options;
      if (f.isPassword === true || f.secret === true) field.isPassword = true;
      if (words(f.description)) field.description = words(f.description);
      out.push(field);
    }
    return out;
  }

  // ---- Running one ---------------------------------------------------------------------------------

  function start(host, options) {
    options = options || {};
    var saved = isObject(options.settings) ? options.settings : {};
    var held = null;
    var declared = null;
    var seen = {};

    function declaredFields() {
      if (declared) return declared;
      try { declared = held && typeof held.settings === "function" ? fields(held.settings()) : []; }
      catch (e) { declared = []; }
      if (declared && typeof declared.then === "function") declared = [];
      return declared;
    }
    function setting(key) {
      key = String(key);
      if (has(saved, key)) return saved[key];
      var list = declaredFields();
      for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i].defaultValue;
      return undefined;
    }

    var api = {};
    for (var key in host) if (key !== "register") api[key] = host[key];
    api.register = function (p) { if (!held && p && typeof p === "object") held = p; };
    // Harbor's guide promises the parsed value itself for "json" (null when it isn't JSON). The Mac's
    // worker does that and JavaScriptCore hands back the whole answer, so it is asked as text here.
    api.http = function (url, opts) {
      if (!isObject(opts) || opts.responseType !== "json") return host.http(url, opts);
      var asked = {};
      for (var k in opts) if (has(opts, k)) asked[k] = opts[k];
      asked.responseType = "text";
      return Promise.resolve(host.http(url, asked)).then(function (res) {
        var body = isObject(res) ? res.body : res;
        if (typeof body !== "string") return body == null ? null : body;
        try { return JSON.parse(body.replace(/^\uFEFF/, "")); } catch (e) { return null; }
      });
    };
    api.setting = setting;
    api.settings = function () {
      var out = {}, list = declaredFields();
      for (var i = 0; i < list.length; i++) out[list[i].key] = list[i].defaultValue;
      for (var k in saved) if (has(saved, k)) out[k] = saved[k];
      return out;
    };
    api.htmlToText = function (html, base) { return htmlToText(html, base); };
    api.version = VERSION;
    try { Object.freeze(api); } catch (e) { /* keep going */ }

    var body = "\"use strict\";\n" + String(options.code || "") +
      "\n;return (typeof plugin !== \"undefined\") ? plugin : undefined;";
    var run = Function.apply(null, ["harbor"].concat(HIDDEN).concat([body]));
    var returned = run.apply(undefined, [api]);
    if (!held && returned && typeof returned === "object") held = returned;
    if (!held) fail("The extension never called harbor.register(...).");
    if (typeof held.search !== "function" && typeof held.popular !== "function")
      fail("The extension needs a search or a popular method.");
    if (typeof held.content !== "function" && typeof held.pageUrls !== "function")
      fail("The extension needs a content method.");

    function call(name, args) {
      return Promise.resolve().then(function () { return held[name].apply(held, args); });
    }
    function remember(list) {
      for (var i = 0; i < list.length; i++) seen[list[i].id] = list[i];
      return list;
    }

    var plugin = {
      id: words(options.id) || words(held.id) || "extension",
      name: words(options.name) || words(held.name) || "Extension",
      harborEbook: VERSION,
      settings: function () { return declaredFields(); },
      popular: function (offset, tagId) {
        if (typeof held.popular !== "function") return Promise.resolve([]);
        return call("popular", [Number(offset) || 0, tagId]).then(books).then(remember);
      },
      search: function (query, offset, tagId) {
        if (typeof held.search !== "function") return Promise.resolve([]);
        return call("search", [String(query == null ? "" : query), Number(offset) || 0, tagId]).then(books).then(remember);
      },
      detail: function (id) {
        id = String(id);
        var known = has(seen, id) ? seen[id] : null;
        if (typeof held.detail !== "function") return Promise.resolve(known);
        return call("detail", [id]).then(function (value) {
          var full = book(isObject(value) && known ? merge(known, value) : value, id);
          if (!full) return known;
          full.id = id;
          seen[id] = full;
          return full;
        });
      },
      chapters: function (id) {
        id = String(id);
        if (typeof held.chapters !== "function") {
          var known = has(seen, id) ? seen[id] : null;
          return Promise.resolve([{ id: id, title: known ? known.title : "Read", chapter: "1", position: 0 }]);
        }
        return call("chapters", [id]).then(chapters);
      },
      content: function (chapterId) {
        chapterId = String(chapterId);
        if (typeof held.content !== "function")
          return call("pageUrls", [chapterId]).then(function (urls) { return content({ images: urls }); });
        return call("content", [chapterId]).then(content);
      }
    };
    if (typeof held.tags === "function") {
      plugin.tags = function () {
        return call("tags", []).then(function (value) {
          return (Array.isArray(value) ? value : []).map(function (t) {
            var id = isObject(t) ? words(t.id) : undefined;
            if (!id) return null;
            var tag = { id: id, name: words(t.name) || id };
            if (words(t.group)) tag.group = words(t.group);
            return tag;
          }).filter(Boolean);
        });
      };
    }
    return plugin;
  }

  function merge(a, b) {
    var out = {};
    for (var k in a) if (has(a, k)) out[k] = a[k];
    for (var j in b) if (has(b, j) && b[j] != null && b[j] !== "") out[j] = b[j];
    return out;
  }

  return { start: start, version: VERSION, htmlToText: htmlToText, readBooks: books, readChapters: chapters, readContent: content };
})();
