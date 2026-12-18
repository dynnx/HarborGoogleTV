/** A synchronous HTML reader with the node properties the DOMParser package offers to plugins.
 *  `harbor.parseHtml` is asynchronous and drops script tags, and plugins read both. */
export const DOM_SOURCE = String.raw`
var VOID_TAGS = " area base br col embed hr img input link meta param source track wbr ";
var RAW_TAGS = " script style ";
var TEXT_TAGS = " textarea title ";
var BLOCK_TAGS = " address article aside blockquote div dl fieldset footer form h1 h2 h3 h4 h5 h6 header hr main nav ol p pre section table ul ";
var ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™",
  hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“",
  rdquo: "”", bdquo: "„", bull: "•", middot: "·", laquo: "«", raquo: "»", euro: "€",
  pound: "£", yen: "¥", cent: "¢", sect: "§", deg: "°", plusmn: "±", times: "×",
  divide: "÷", frac12: "½", frac14: "¼", frac34: "¾", iexcl: "¡", iquest: "¿", szlig: "ß",
  aelig: "æ", AElig: "Æ", oslash: "ø", Oslash: "Ø", aring: "å", Aring: "Å", ccedil: "ç",
  Ccedil: "Ç", ntilde: "ñ", Ntilde: "Ñ", eth: "ð", thorn: "þ", agrave: "à", aacute: "á",
  acirc: "â", atilde: "ã", auml: "ä", egrave: "è", eacute: "é", ecirc: "ê", euml: "ë",
  igrave: "ì", iacute: "í", icirc: "î", iuml: "ï", ograve: "ò", oacute: "ó", ocirc: "ô",
  otilde: "õ", ouml: "ö", ugrave: "ù", uacute: "ú", ucirc: "û", uuml: "ü", yacute: "ý",
  Agrave: "À", Aacute: "Á", Acirc: "Â", Atilde: "Ã", Auml: "Ä", Egrave: "È", Eacute: "É",
  Ecirc: "Ê", Euml: "Ë", Iacute: "Í", Oacute: "Ó", Ocirc: "Ô", Ouml: "Ö", Uacute: "Ú",
  Uuml: "Ü", zwnj: "‌", zwj: "‍", shy: "­", larr: "←", rarr: "→", uarr: "↑", darr: "↓",
  hearts: "♥", star: "☆", infin: "∞", ne: "≠", le: "≤", ge: "≥"
};

function isIn(list, tag) { return list.indexOf(" " + tag + " ") >= 0; }

function decodeEntities(text) {
  if (text.indexOf("&") < 0) return text;
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z][a-z0-9]{1,31}));?/gi, function (all, hexCode, dec, name) {
    if (name) return Object.prototype.hasOwnProperty.call(ENTITIES, name) ? ENTITIES[name] : all;
    var code = hexCode ? parseInt(hexCode, 16) : parseInt(dec, 10);
    if (!code || code > 0x10ffff) return "�";
    return String.fromCodePoint(code);
  });
}
function escapeText(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/ /g, "&nbsp;"); }
function escapeAttr(s) { return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/ /g, "&nbsp;"); }

class DomNode {
  constructor(type, name, parent) {
    this._type = type; this._name = name; this._attrs = {}; this._kids = []; this._text = ""; this._parent = parent || null;
  }
  get nodeType() { return this._type; }
  get nodeName() { return this._type === 1 ? this._name.toUpperCase() : this._name; }
  get tagName() { return this._type === 1 ? this._name.toUpperCase() : undefined; }
  get localName() { return this._name; }
  get attributes() { return Object.assign({}, this._attrs); }
  getAttribute(name) {
    var key = String(name).toLowerCase();
    return Object.prototype.hasOwnProperty.call(this._attrs, key) ? this._attrs[key] : null;
  }
  hasAttribute(name) { return this.getAttribute(name) !== null; }
  get id() { return this.getAttribute("id") || ""; }
  get className() { return this.getAttribute("class") || ""; }
  get classList() {
    if (this._classes) return this._classes;
    var list = this.className.split(/\s+/).filter(Boolean);
    list.contains = function (name) { return list.indexOf(String(name)) >= 0; };
    return list;
  }
  set classList(v) { this._classes = v; }
  get href() { return this.getAttribute("href"); }
  get src() { return this.getAttribute("src"); }
  get value() { return this.getAttribute("value"); }
  get childNodes() { return this._kids.slice(); }
  get children() { return this._kids.filter(function (n) { return n._type === 1; }); }
  get firstChild() { return this._kids[0] || null; }
  get lastChild() { return this._kids[this._kids.length - 1] || null; }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { var c = this.children; return c[c.length - 1] || null; }
  get parentNode() { return this._parent; }
  get parentElement() { return this._parent && this._parent._type === 1 ? this._parent : null; }
  _near(step, elements) {
    if (!this._parent) return null;
    var list = elements ? this._parent.children : this._parent._kids;
    return list[list.indexOf(this) + step] || null;
  }
  get nextSibling() { return this._near(1, false); }
  get previousSibling() { return this._near(-1, false); }
  get nextElementSibling() { return this._near(1, true); }
  get previousElementSibling() { return this._near(-1, true); }
  get textContent() {
    if (this._type === 3) return this._text;
    if (this._type === 8) return "";
    var out = [];
    (function walk(node) {
      for (var i = 0; i < node._kids.length; i++) {
        if (node._kids[i]._type === 3) out.push(node._kids[i]._text);
        else if (node._kids[i]._type === 1) walk(node._kids[i]);
      }
    })(this);
    return out.join("");
  }
  get text() { return this.textContent; }
  get innerText() { return this.textContent; }
  get data() { return this._type === 1 || this._type === 9 ? this.textContent : this._text; }
  get nodeValue() { return this._type === 3 || this._type === 8 ? this._text : null; }
  get innerHTML() { return this._kids.map(function (n) { return n.outerHTML; }).join(""); }
  get outerHTML() {
    if (this._type === 3) return this._parent && isIn(RAW_TAGS, this._parent._name) ? this._text : escapeText(this._text);
    if (this._type === 8) return "<!--" + this._text + "-->";
    if (this._type === 9) return this.innerHTML;
    var out = "<" + this._name;
    for (var key of Object.keys(this._attrs)) out += " " + key + '="' + escapeAttr(this._attrs[key]) + '"';
    return isIn(VOID_TAGS, this._name) ? out + ">" : out + ">" + this.innerHTML + "</" + this._name + ">";
  }
  _all() {
    var out = [];
    (function walk(node) {
      for (var i = 0; i < node._kids.length; i++) if (node._kids[i]._type === 1) { out.push(node._kids[i]); walk(node._kids[i]); }
    })(this);
    return out;
  }
  querySelectorAll(selector) {
    var plan = compileSelector(selector), self = this;
    return this._all().filter(function (node) { return matchesAny(node, plan, self); });
  }
  querySelector(selector) {
    var plan = compileSelector(selector), all = this._all();
    for (var i = 0; i < all.length; i++) if (matchesAny(all[i], plan, this)) return all[i];
    return null;
  }
  matches(selector) { return matchesAny(this, compileSelector(selector), null); }
  closest(selector) {
    var plan = compileSelector(selector);
    for (var n = this; n && n._type === 1; n = n._parent) if (matchesAny(n, plan, null)) return n;
    return null;
  }
  getElementById(id) { return this._all().find(function (n) { return n.id === String(id); }) || null; }
  getElementsByTagName(name) {
    var want = String(name).toLowerCase();
    return this._all().filter(function (n) { return want === "*" || n._name === want; });
  }
  getElementsByClassName(names) {
    var want = String(names).split(/\s+/).filter(Boolean);
    return this._all().filter(function (n) { var has = n.classList; return want.every(function (c) { return has.indexOf(c) >= 0; }); });
  }
  getElementsByName(name) { return this._all().filter(function (n) { return n.getAttribute("name") === String(name); }); }
  get documentElement() { return this.querySelector("html"); }
  get body() { return this.querySelector("body"); }
  get head() { return this.querySelector("head"); }
  get title() { var t = this.querySelector("title"); return t ? t.textContent.trim() : ""; }
  toJSON() { return { nodeType: this._type, name: this._name, text: this.textContent }; }
  dispose() {}
}

var ATTR = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/g;

function parseHtml(html) {
  html = String(html == null ? "" : html);
  var doc = new DomNode(9, "#document", null), cur = doc, i = 0;
  var addText = function (text, raw) {
    if (!text) return;
    var node = new DomNode(3, "#text", cur);
    node._text = raw ? text : decodeEntities(text);
    cur._kids.push(node);
  };
  var closeImplied = function (names, stops) {
    for (var n = cur; n && n._type === 1; n = n._parent) {
      if (isIn(names, n._name)) { cur = n._parent; return; }
      if (isIn(stops, n._name)) return;
    }
  };
  while (i < html.length) {
    var lt = html.indexOf("<", i);
    if (lt < 0) { addText(html.slice(i)); break; }
    if (lt > i) { addText(html.slice(i, lt)); i = lt; }
    if (html.startsWith("<!--", i)) {
      var end = html.indexOf("-->", i + 4);
      var note = new DomNode(8, "#comment", cur);
      note._text = html.slice(i + 4, end < 0 ? html.length : end);
      cur._kids.push(note);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    var next = html[i + 1];
    if (next === "!" || next === "?") { var gt = html.indexOf(">", i); i = gt < 0 ? html.length : gt + 1; continue; }
    if (next === "/") {
      var stop = html.indexOf(">", i);
      if (stop < 0) break;
      var closing = html.slice(i + 2, stop).trim().toLowerCase().split(/[\s\/]/)[0];
      for (var up = cur; up && up._type === 1; up = up._parent) if (up._name === closing) { cur = up._parent; break; }
      i = stop + 1;
      continue;
    }
    var open = /^<([a-z][^\s\/>]*)/i.exec(html.slice(i, i + 80));
    if (!open) { addText("<"); i++; continue; }
    var tag = open[1].toLowerCase(), at = i + open[0].length, quote = "";
    for (; at < html.length; at++) {
      var ch = html[at];
      if (quote) { if (ch === quote) quote = ""; }
      else if ((ch === '"' || ch === "'") && /=\s*$/.test(html.slice(Math.max(i, at - 8), at))) quote = ch;
      else if (ch === ">") break;
    }
    var inner = html.slice(i + open[0].length, at);
    i = at + 1;
    if (tag === "li") closeImplied(" li ", " ul ol menu ");
    else if (tag === "dt" || tag === "dd") closeImplied(" dt dd ", " dl ");
    else if (tag === "tr") closeImplied(" tr ", " table thead tbody tfoot ");
    else if (tag === "td" || tag === "th") closeImplied(" td th ", " tr table ");
    else if (tag === "option") closeImplied(" option ", " select datalist ");
    else if (isIn(BLOCK_TAGS, tag)) closeImplied(" p ", " div section article td th li button body ");
    var node = new DomNode(1, tag, cur), m;
    ATTR.lastIndex = 0;
    while ((m = ATTR.exec(inner))) {
      var key = m[1].toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(node._attrs, key))
        node._attrs[key] = decodeEntities(m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] || "");
    }
    cur._kids.push(node);
    if (isIn(VOID_TAGS, tag) || /\/\s*$/.test(inner) && isIn(" path use circle rect line polygon polyline ellipse g ", tag)) continue;
    cur = node;
    if (isIn(RAW_TAGS, tag) || isIn(TEXT_TAGS, tag)) {
      var tail = new RegExp("</" + tag + "\\s*>", "i").exec(html.slice(i));
      var body = tail ? html.slice(i, i + tail.index) : html.slice(i);
      addText(body, isIn(RAW_TAGS, tag));
      i = tail ? i + tail.index + tail[0].length : html.length;
      cur = node._parent;
    }
  }
  return doc;
}

function splitTop(text, mark) {
  var out = [], depth = 0, quote = "", from = 0;
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (quote) { if (c === quote) quote = ""; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === mark && !depth) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out;
}

var SELECTORS = Object.create(null);
function compileSelector(selector) {
  var key = String(selector);
  if (!SELECTORS[key]) SELECTORS[key] = splitTop(key, ",").map(compileOne);
  return SELECTORS[key];
}

function compileOne(text) {
  var s = text.trim(), steps = [], join = "", i = 0;
  while (i < s.length) {
    var gap = /^\s*([>+~]?)\s*/.exec(s.slice(i));
    if (gap[0]) { join = gap[1] || " "; i += gap[0].length; if (i >= s.length) break; }
    var step = { join: steps.length || gap[1] ? join || " " : "", tag: "", tests: [] };
    var from = i;
    while (i < s.length) {
      var rest = s.slice(i), m;
      if ((m = /^\*/.exec(rest))) { /* any tag */ }
      else if ((m = /^[a-z_][\w-]*/i.exec(rest)) && i === from) step.tag = m[0].toLowerCase();
      else if ((m = /^#((?:\\.|[\w-]|[^\x00-\x7f])+)/.exec(rest))) step.tests.push(["id", m[1].replace(/\\/g, "")]);
      else if ((m = /^\.((?:\\.|[\w-]|[^\x00-\x7f])+)/.exec(rest))) step.tests.push(["class", m[1].replace(/\\/g, "")]);
      else if ((m = /^\[\s*([^\s~|^$*=\]]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]*))\s*([is])?)?\s*\]/i.exec(rest)))
        step.tests.push(["attr", m[1].toLowerCase(), m[2] || "", m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : m[5] || "", (m[6] || "").toLowerCase() === "i"]);
      else if ((m = /^::?([a-z-]+)/i.exec(rest))) {
        var arg = null, len = m[0].length;
        if (rest[len] === "(") {
          var depth = 0, j = len;
          for (; j < rest.length; j++) { if (rest[j] === "(") depth++; else if (rest[j] === ")" && --depth === 0) break; }
          arg = rest.slice(len + 1, j); len = j + 1;
        }
        step.tests.push(["pseudo", m[1].toLowerCase(), arg]);
        m = [rest.slice(0, len)];
      } else break;
      i += m[0].length;
    }
    if (i === from) throw new Error("selector not understood: " + text);
    steps.push(step); join = "";
  }
  if (!steps.length) throw new Error("empty selector");
  return steps;
}

function nth(formula, index) {
  var f = String(formula).replace(/\s+/g, "").toLowerCase();
  if (f === "odd") f = "2n+1"; else if (f === "even") f = "2n";
  var m = /^([+-]?\d*)n([+-]\d+)?$/.exec(f);
  if (!m) return index === parseInt(f, 10);
  var a = m[1] === "" || m[1] === "+" ? 1 : m[1] === "-" ? -1 : parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : 0;
  return a === 0 ? index === b : (index - b) / a >= 0 && (index - b) % a === 0;
}

function passes(node, test) {
  if (test[0] === "id") return node.id === test[1];
  if (test[0] === "class") return node.classList.indexOf(test[1]) >= 0;
  if (test[0] === "attr") {
    var have = node.getAttribute(test[1]);
    if (have === null) return false;
    var want = test[3];
    if (test[4]) { have = have.toLowerCase(); want = want.toLowerCase(); }
    switch (test[2]) {
      case "": return true;
      case "=": return have === want;
      case "~=": return have.split(/\s+/).indexOf(want) >= 0;
      case "|=": return have === want || have.startsWith(want + "-");
      case "^=": return !!want && have.startsWith(want);
      case "$=": return !!want && have.endsWith(want);
      default: return !!want && have.indexOf(want) >= 0;
    }
  }
  var kin = node._parent ? node._parent.children : [node], at = kin.indexOf(node);
  var same = kin.filter(function (n) { return n._name === node._name; });
  switch (test[1]) {
    case "first-child": return at === 0;
    case "last-child": return at === kin.length - 1;
    case "only-child": return kin.length === 1;
    case "nth-child": return nth(test[2], at + 1);
    case "nth-last-child": return nth(test[2], kin.length - at);
    case "first-of-type": return same[0] === node;
    case "last-of-type": return same[same.length - 1] === node;
    case "nth-of-type": return nth(test[2], same.indexOf(node) + 1);
    case "empty": return node._kids.length === 0;
    case "not": return !matchesAny(node, compileSelector(test[2]), null);
    case "is": case "where": case "matches": return matchesAny(node, compileSelector(test[2]), null);
    case "has": return node.querySelector(test[2]) !== null;
    case "contains": return node.textContent.toLowerCase().indexOf(String(test[2]).replace(/^["']|["']$/g, "").toLowerCase()) >= 0;
    case "root": return node._name === "html";
    case "scope": return true;
    default: throw new Error("selector not supported: :" + test[1]);
  }
}

function fits(node, step) {
  return (!step.tag || node._name === step.tag) && step.tests.every(function (t) { return passes(node, t); });
}

function matchFrom(node, steps, at, scope) {
  if (!fits(node, steps[at])) return false;
  var join = steps[at].join;
  if (at === 0) return !join || join === " " || (join === ">" && node._parent === scope);
  var n;
  if (join === ">") return !!node.parentElement && matchFrom(node.parentElement, steps, at - 1, scope);
  if (join === "+") { n = node.previousElementSibling; return !!n && matchFrom(n, steps, at - 1, scope); }
  if (join === "~") {
    for (n = node.previousElementSibling; n; n = n.previousElementSibling) if (matchFrom(n, steps, at - 1, scope)) return true;
    return false;
  }
  for (n = node.parentElement; n; n = n.parentElement) if (matchFrom(n, steps, at - 1, scope)) return true;
  return false;
}

function matchesAny(node, plan, scope) {
  return plan.some(function (steps) { return matchFrom(node, steps, steps.length - 1, scope); });
}
`;
