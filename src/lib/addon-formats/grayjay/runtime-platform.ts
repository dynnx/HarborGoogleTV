/** Small stand-ins for browser pieces a bare JavaScriptCore context lacks, plus hashing. */
export const PLATFORM_SOURCE = String.raw`
var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function utf8Encode(text) {
  var s = String(text), out = [];
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
      var d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d < 0xe000) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      else c = 0xfffd;
    } else if (c >= 0xd800 && c < 0xe000) c = 0xfffd;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}

function utf8Decode(bytes) {
  var parts = [], chunk = "", i = 0;
  while (i < bytes.length) {
    var b = bytes[i++], need = 0, c = b;
    if (b >= 0xf0 && b < 0xf8) { need = 3; c = b & 7; }
    else if (b >= 0xe0 && b < 0xf0) { need = 2; c = b & 15; }
    else if (b >= 0xc2 && b < 0xe0) { need = 1; c = b & 31; }
    else if (b >= 0x80) c = 0xfffd;
    for (; need > 0; need--) {
      if (i >= bytes.length || (bytes[i] & 0xc0) !== 0x80) { c = 0xfffd; break; }
      c = (c << 6) | (bytes[i++] & 63);
    }
    chunk += c > 0xffff
      ? String.fromCharCode(0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 1023))
      : String.fromCharCode(c);
    if (chunk.length > 8192) { parts.push(chunk); chunk = ""; }
  }
  parts.push(chunk);
  return parts.join("");
}

function toBytes(value) {
  if (value == null) return new Uint8Array(0);
  if (typeof value === "string") return utf8Encode(value);
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (typeof value.length === "number") return Uint8Array.from(value);
  return utf8Encode(String(value));
}

function base64Encode(bytes) {
  var parts = [], chunk = "";
  for (var i = 0; i < bytes.length; i += 3) {
    var left = bytes.length - i;
    var n = (bytes[i] << 16) | ((left > 1 ? bytes[i + 1] : 0) << 8) | (left > 2 ? bytes[i + 2] : 0);
    chunk += B64[n >> 18] + B64[(n >> 12) & 63] + (left > 1 ? B64[(n >> 6) & 63] : "=") + (left > 2 ? B64[n & 63] : "=");
    if (chunk.length > 8192) { parts.push(chunk); chunk = ""; }
  }
  parts.push(chunk);
  return parts.join("");
}

var B64_AT = (function () {
  var t = {};
  for (var i = 0; i < 64; i++) t[B64[i]] = i;
  t["-"] = 62; t["_"] = 63;
  return t;
})();

function base64Decode(text) {
  var s = String(text).replace(/[\s=]+/g, "");
  var out = new Uint8Array(Math.floor((s.length * 3) / 4)), at = 0, acc = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var v = B64_AT[s[i]];
    if (v === undefined) throw new Error("not base64");
    acc = ((acc << 6) | v) & 0xffffff; bits += 6;
    if (bits >= 8) { bits -= 8; out[at++] = (acc >> bits) & 255; }
  }
  return out;
}

function binaryString(bytes) {
  var parts = [];
  for (var i = 0; i < bytes.length; i += 4096) parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 4096)));
  return parts.join("");
}

function hex(bytes) {
  var s = "";
  for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
  return s;
}

function padded(bytes, littleEndian) {
  var size = ((bytes.length + 8) >> 6) * 64 + 64;
  var out = new Uint8Array(size);
  out.set(bytes);
  out[bytes.length] = 0x80;
  var view = new DataView(out.buffer);
  var low = (bytes.length << 3) >>> 0, high = Math.floor(bytes.length / 0x20000000);
  view.setUint32(size - 8, littleEndian ? low : high, littleEndian);
  view.setUint32(size - 4, littleEndian ? high : low, littleEndian);
  return view;
}

var MD5_K = [], MD5_R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
for (var md5i = 0; md5i < 64; md5i++) MD5_K[md5i] = Math.floor(Math.abs(Math.sin(md5i + 1)) * 4294967296) | 0;

function md5(bytes) {
  var view = padded(bytes, true);
  var h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476];
  for (var off = 0; off < view.byteLength; off += 64) {
    var a = h[0], b = h[1], c = h[2], d = h[3];
    for (var i = 0; i < 64; i++) {
      var f, g, r = i >> 4;
      if (r === 0) { f = (b & c) | (~b & d); g = i; }
      else if (r === 1) { f = (d & b) | (~d & c); g = (5 * i + 1) & 15; }
      else if (r === 2) { f = b ^ c ^ d; g = (3 * i + 5) & 15; }
      else { f = c ^ (b | ~d); g = (7 * i) & 15; }
      var sum = (a + f + MD5_K[i] + view.getInt32(off + g * 4, true)) | 0;
      var by = MD5_R[r * 4 + (i & 3)];
      a = d; d = c; c = b;
      b = (b + ((sum << by) | (sum >>> (32 - by)))) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
  }
  var out = new DataView(new ArrayBuffer(16));
  for (var j = 0; j < 4; j++) out.setInt32(j * 4, h[j], true);
  return new Uint8Array(out.buffer);
}

var SHA_K = [], SHA_H = [];
(function () {
  var frac = function (n, p) { var r = Math.pow(n, 1 / p); return ((r - Math.floor(r)) * 4294967296) | 0; };
  for (var n = 2; SHA_K.length < 64; n++) {
    var prime = true;
    for (var d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (SHA_H.length < 8) SHA_H.push(frac(n, 2));
    SHA_K.push(frac(n, 3));
  }
})();

function sha256(bytes) {
  var view = padded(bytes, false), h = SHA_H.slice(), w = new Int32Array(64);
  var rot = function (x, n) { return (x >>> n) | (x << (32 - n)); };
  for (var off = 0; off < view.byteLength; off += 64) {
    for (var i = 0; i < 64; i++) {
      if (i < 16) { w[i] = view.getInt32(off + i * 4, false); continue; }
      var x = w[i - 15], y = w[i - 2];
      w[i] = (w[i - 16] + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7] + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10))) | 0;
    }
    var v = h.slice();
    for (var k = 0; k < 64; k++) {
      var t1 = (v[7] + (rot(v[4], 6) ^ rot(v[4], 11) ^ rot(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + SHA_K[k] + w[k]) | 0;
      var t2 = ((rot(v[0], 2) ^ rot(v[0], 13) ^ rot(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]))) | 0;
      v = [(t1 + t2) | 0, v[0], v[1], v[2], (v[3] + t1) | 0, v[4], v[5], v[6]];
    }
    for (var q = 0; q < 8; q++) h[q] = (h[q] + v[q]) | 0;
  }
  var out = new DataView(new ArrayBuffer(32));
  for (var j = 0; j < 8; j++) out.setInt32(j * 4, h[j], false);
  return new Uint8Array(out.buffer);
}

var TextEncoderImpl = typeof TextEncoder !== "undefined" ? TextEncoder : class {
  get encoding() { return "utf-8"; }
  encode(text) { return utf8Encode(text === undefined ? "" : text); }
};
var TextDecoderImpl = typeof TextDecoder !== "undefined" ? TextDecoder : class {
  constructor(label) { this.encoding = String(label || "utf-8").toLowerCase(); }
  decode(value) {
    var bytes = toBytes(value);
    if (/^(iso-8859-1|latin1|ascii|windows-1252)$/.test(this.encoding)) return binaryString(bytes);
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) bytes = bytes.subarray(3);
    return utf8Decode(bytes);
  }
};

function formDecode(s) {
  var plain = s.replace(/\+/g, " ");
  try { return decodeURIComponent(plain); } catch (e) { return plain; }
}
function formEncode(s) {
  return encodeURIComponent(s).replace(/%20/g, "+").replace(/[!'()~]/g, function (c) {
    return "%" + c.charCodeAt(0).toString(16).toUpperCase();
  });
}

class PlainSearchParams {
  constructor(init, changed) {
    this._list = []; this._changed = changed || null;
    if (init == null || init === "") return;
    if (typeof init === "object" && typeof init[Symbol.iterator] === "function") {
      for (var pair of init) this._list.push([String(pair[0]), String(pair[1])]);
    } else if (typeof init === "object") {
      for (var key of Object.keys(init)) this._list.push([key, String(init[key])]);
    } else {
      for (var bit of String(init).replace(/^\?/, "").split("&")) {
        if (!bit) continue;
        var eq = bit.indexOf("=");
        this._list.push(eq < 0 ? [formDecode(bit), ""] : [formDecode(bit.slice(0, eq)), formDecode(bit.slice(eq + 1))]);
      }
    }
  }
  _touch() { if (this._changed) this._changed(this.toString()); }
  get size() { return this._list.length; }
  get(name) { var hit = this._list.find(function (p) { return p[0] === String(name); }); return hit ? hit[1] : null; }
  getAll(name) { return this._list.filter(function (p) { return p[0] === String(name); }).map(function (p) { return p[1]; }); }
  has(name) { return this._list.some(function (p) { return p[0] === String(name); }); }
  append(name, value) { this._list.push([String(name), String(value)]); this._touch(); }
  delete(name) { this._list = this._list.filter(function (p) { return p[0] !== String(name); }); this._touch(); }
  set(name, value) {
    var at = this._list.findIndex(function (p) { return p[0] === String(name); });
    if (at < 0) this._list.push([String(name), String(value)]);
    else {
      this._list[at][1] = String(value);
      this._list = this._list.filter(function (p, i) { return i <= at || p[0] !== String(name); });
    }
    this._touch();
  }
  sort() { this._list.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; }); this._touch(); }
  forEach(fn, self) { for (var p of this._list.slice()) fn.call(self, p[1], p[0], this); }
  entries() { return this._list.map(function (p) { return p.slice(); })[Symbol.iterator](); }
  keys() { return this._list.map(function (p) { return p[0]; })[Symbol.iterator](); }
  values() { return this._list.map(function (p) { return p[1]; })[Symbol.iterator](); }
  [Symbol.iterator]() { return this.entries(); }
  toString() { return this._list.map(function (p) { return formEncode(p[0]) + "=" + formEncode(p[1]); }).join("&"); }
}

var PORTS = { "http:": "80", "https:": "443", "ws:": "80", "wss:": "443", "ftp:": "21" };

class PlainUrl {
  constructor(input, base) {
    var raw = String(input).trim();
    var abs = /^([a-z][a-z0-9+.-]*:)(.*)$/i.exec(raw);
    if (!abs) {
      if (base === undefined) throw new TypeError("Invalid URL");
      var b = new PlainUrl(base);
      if (/^\/\//.test(raw)) raw = b.protocol + raw;
      else if (raw[0] === "/") raw = b.origin + raw;
      else if (raw[0] === "?") raw = b.origin + b.pathname + raw;
      else if (raw[0] === "#" || raw === "") raw = b.origin + b.pathname + b.search + raw;
      else raw = b.origin + b.pathname.replace(/[^/]*$/, "") + raw;
      abs = /^([a-z][a-z0-9+.-]*:)(.*)$/i.exec(raw);
      if (!abs) throw new TypeError("Invalid URL");
    }
    this.protocol = abs[1].toLowerCase();
    this.username = ""; this.password = ""; this.hostname = ""; this.port = "";
    var rest = abs[2];
    var special = PORTS[this.protocol] !== undefined;
    if (special) rest = "//" + rest.replace(/^[\\/]+/, "");
    var m = /^(?:\/\/([^/?#\\]*))?([^?#]*)(\?[^#]*)?(#.*)?$/.exec(rest);
    if (!m) throw new TypeError("Invalid URL");
    if (m[1] !== undefined) {
      var host = m[1], at = host.lastIndexOf("@");
      if (at >= 0) {
        var who = host.slice(0, at).split(":");
        this.username = who.shift(); this.password = who.join(":");
        host = host.slice(at + 1);
      }
      var hp = /^(\[[^\]]+\]|[^:]*)(?::(\d*))?$/.exec(host);
      if (!hp || (special && !hp[1]) || /[\s<>^|%]/.test(hp[1])) throw new TypeError("Invalid URL");
      this.hostname = hp[1].toLowerCase();
      this.port = hp[2] && hp[2] !== PORTS[this.protocol] ? String(+hp[2]) : "";
    }
    this.pathname = special ? this._dots(m[2].replace(/\\/g, "/")) : m[2];
    this._search = m[3] && m[3] !== "?" ? this._safe(m[3]) : "";
    this.hash = m[4] && m[4] !== "#" ? this._safe(m[4]) : "";
    var self = this;
    this._params = new PlainSearchParams(this._search, function (text) { self._search = text ? "?" + text : ""; });
  }
  _safe(s) { return s.replace(/[\s"<>]|[^\x00-\x7f]+/g, function (c) { try { return encodeURIComponent(c); } catch (e) { return ""; } }); }
  _dots(path) {
    var out = [], parts = path.replace(/^\//, "").split("/");
    for (var i = 0; i < parts.length; i++) {
      var last = i === parts.length - 1;
      if (parts[i] === "..") { out.pop(); if (last) out.push(""); }
      else if (parts[i] === ".") { if (last) out.push(""); }
      else out.push(this._safe(parts[i]));
    }
    return "/" + out.join("/");
  }
  get search() { return this._search; }
  set search(v) {
    var s = String(v); this._search = s && s !== "?" ? this._safe(s[0] === "?" ? s : "?" + s) : "";
    this._params._list = new PlainSearchParams(this._search)._list;
  }
  get searchParams() { return this._params; }
  get host() { return this.hostname + (this.port ? ":" + this.port : ""); }
  get origin() { return PORTS[this.protocol] === undefined ? "null" : this.protocol + "//" + this.host; }
  get href() {
    var who = this.username ? this.username + (this.password ? ":" + this.password : "") + "@" : "";
    return this.protocol + (this.hostname || PORTS[this.protocol] !== undefined ? "//" + who + this.host : "") + this.pathname + this._search + this.hash;
  }
  toString() { return this.href; }
  toJSON() { return this.href; }
  static canParse(input, base) { try { new PlainUrl(input, base); return true; } catch (e) { return false; } }
}

var UrlImpl = typeof URL !== "undefined" ? URL : PlainUrl;
var SearchParamsImpl = typeof URLSearchParams !== "undefined" ? URLSearchParams : PlainSearchParams;
`;
