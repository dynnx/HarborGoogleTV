import { load, type Cheerio, type CheerioAPI } from "cheerio";

// Aidoku sources are written against SwiftSoup, whose selectors and text rules are jsoup's. Cheerio
// does the parsing and matching; what jsoup does differently is added here.

// Cheerio's own node types are not reachable from this package, so nodes keep the shape used here.
type Node = {
  type: string;
  name?: string;
  data?: string;
  parent?: Node | null;
  children?: Node[];
  attribs?: Record<string, string>;
};

export type HtmlItem = { doc: HtmlDoc; node: Node };

const BLOCKS = new Set(
  (
    "html head body frameset script noscript style meta link title frame noframes section nav aside " +
    "hgroup header footer p h1 h2 h3 h4 h5 h6 ul ol pre div blockquote hr address figure figcaption " +
    "form fieldset ins del dl dt dd li table caption thead tfoot tbody colgroup col tr th td video " +
    "audio canvas details menu plaintext template article main svg math center"
  ).split(" "),
);
const RAW = new Set(["script", "style"]);

const isElement = (n: Node) => n.type === "tag" || n.type === "script" || n.type === "style";
const endsBlank = (s: string) => s === "" || /\s$/.test(s);
const squeeze = (s: string) => s.replace(/[\s\u00a0]+/g, " ");

function addText(out: string, s: string, keep: boolean): string {
  if (keep) return out + s;
  const clean = squeeze(s);
  return out + (endsBlank(out) ? clean.replace(/^ /, "") : clean);
}

function keepsSpace(n: Node): boolean {
  for (let p = n.parent, i = 0; p && i < 6; p = p.parent, i++)
    if (p.name === "pre" || p.name === "textarea") return true;
  return false;
}

function textOf(node: Node, trim: boolean): string {
  let out = "";
  const stack: Node[] = [node];
  while (stack.length) {
    const n = stack.pop()!;
    if (n.type === "text") {
      out = addText(out, n.data ?? "", !trim || keepsSpace(n));
      continue;
    }
    if (isElement(n)) {
      if (RAW.has(n.name!) && n !== node) continue;
      if (out && (BLOCKS.has(n.name!) || n.name === "br") && !endsBlank(out)) out += " ";
    }
    const kids = n.children ?? [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!);
  }
  return trim ? out.trim() : out;
}

function ownText(node: Node): string {
  let out = "";
  for (const n of node.children ?? []) {
    if (n.type === "text") out = addText(out, n.data ?? "", keepsSpace(n));
    else if (n.name === "br" && !endsBlank(out)) out += " ";
  }
  return out.trim();
}

const unquote = (s: string) => s.trim().replace(/^(["'])([\s\S]*)\1$/, "$2");
const matchers = new Map<string, RegExp>();

/** ICU patterns as Swift takes them; only the leading flags differ from JavaScript's. */
function matcher(raw: string): RegExp {
  let re = matchers.get(raw);
  if (!re) {
    const flags = /^\(\?([ims]+)\)/.exec(raw);
    const body = flags ? raw.slice(flags[0].length) : raw;
    if (body.length > 500) throw new Error("pattern too long");
    re = new RegExp(body.replace(/\(\?([ims]+)\)/g, ""), flags?.[1] ?? "");
    matchers.set(raw, re);
  }
  return re;
}

function place(node: Node): number {
  const kids = (node.parent?.children ?? []).filter(isElement);
  return kids.indexOf(node);
}

const attrValue = (node: Node, data: string): [string | undefined, string] => {
  const cut = data.indexOf("=");
  return [node.attribs?.[data.slice(0, cut).trim().toLowerCase()], unquote(data.slice(cut + 1))];
};

const pseudos = {
  "harbor-contains": (n: Node, v: string) =>
    textOf(n, true)
      .toLowerCase()
      .includes(squeeze(unquote(v)).trim().toLowerCase()),
  "harbor-contains-own": (n: Node, v: string) =>
    ownText(n)
      .toLowerCase()
      .includes(squeeze(unquote(v)).trim().toLowerCase()),
  "harbor-contains-data": (n: Node, v: string) =>
    dataOf(n).toLowerCase().includes(unquote(v).toLowerCase()),
  "harbor-matches": (n: Node, v: string) => matcher(unquote(v)).test(textOf(n, true)),
  "harbor-matches-own": (n: Node, v: string) => matcher(unquote(v)).test(ownText(n)),
  "harbor-eq": (n: Node, v: string) => place(n) === Number(v),
  "harbor-lt": (n: Node, v: string) => place(n) < Number(v),
  "harbor-gt": (n: Node, v: string) => place(n) > Number(v),
  "harbor-attr": (n: Node, v: string) => {
    const [value, pattern] = attrValue(n, v);
    return value !== undefined && matcher(pattern).test(value);
  },
  "harbor-attr-prefix": (n: Node, v: string) =>
    Object.keys(n.attribs ?? {}).some((k) => k.startsWith(v.trim().toLowerCase())),
};

const RENAMED: Record<string, string> = {
  contains: "harbor-contains",
  containsown: "harbor-contains-own",
  containsdata: "harbor-contains-data",
  matches: "harbor-matches",
  matchesown: "harbor-matches-own",
  eq: "harbor-eq",
  lt: "harbor-lt",
  gt: "harbor-gt",
};

const queries = new Map<string, string>();

/** jsoup's selector written as one Cheerio understands. Text inside quotes is left alone. */
export function toCssQuery(query: string): string {
  const known = queries.get(query);
  if (known !== undefined) return known;
  let out = "";
  let i = 0;
  while (i < query.length) {
    const c = query[i]!;
    if (c === "\\") {
      out += query.slice(i, i + 2);
      i += 2;
    } else if (c === '"' || c === "'") {
      const end = closing(query, i, c);
      out += query.slice(i, end + 1);
      i = end + 1;
    } else if (c === "[") {
      const end = closing(query, i, "]");
      out += attribute(query.slice(i + 1, end));
      i = end + 1;
    } else if (c === ":") {
      const m = /^:([A-Za-z-]+)\(/.exec(query.slice(i));
      const to = m && RENAMED[m[1]!.toLowerCase()];
      if (m && to) {
        const open = i + m[0].length - 1;
        const end = closing(query, open, ")");
        out += `:${to}(${query.slice(open + 1, end)})`;
        i = end + 1;
      } else {
        out += c;
        i++;
      }
    } else {
      out += c;
      i++;
    }
  }
  if (queries.size > 2_000) queries.clear();
  queries.set(query, out);
  return out;
}

function closing(s: string, open: number, end: string): number {
  let depth = 0;
  let quote = "";
  for (let i = open + 1; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\\") i++;
    else if (end === '"' || end === "'") {
      if (c === end) return i;
    } else if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === s[open]) depth++;
    else if (c === end && depth-- === 0) return i;
  }
  throw new Error("The selector never closes");
}

function attribute(inner: string): string {
  if (inner.startsWith("^")) return `:harbor-attr-prefix(${inner.slice(1)})`;
  const m = /^\s*([^=!~^$*|\s]+)\s*(~=|[!^$*|]?=)\s*([\s\S]*)$/.exec(inner);
  if (!m) return `[${inner.trim().replace(/^abs:/, "")}]`;
  const name = m[1]!.replace(/^abs:/, "");
  if (m[2] === "~=") return `:harbor-attr(${name}=${JSON.stringify(unquote(m[3]!))})`;
  const value = unquote(m[3]!).replace(/["\\]/g, "\\$&");
  // jsoup compares attribute values without regard to case.
  return `[${name}${m[2]}"${value}" i]`;
}

function dataOf(node: Node): string {
  if (node.type === "text" || node.type === "comment") return node.data ?? "";
  return (node.children ?? [])
    .map((n) => (n.type === "text" || n.type === "comment" ? (n.data ?? "") : dataOf(n)))
    .join("");
}

export class HtmlDoc {
  readonly $: CheerioAPI;
  readonly base: string;

  constructor(html: string, base: string, fragment = false) {
    this.$ = load(
      fragment ? `<body>${html}` : html,
      { scriptingEnabled: false, pseudos: pseudos as never },
      true,
    );
    const own = this.$("base[href]").first().attr("href");
    this.base = own ? absolute(own, base) || base : base;
  }

  root(): HtmlItem {
    return { doc: this, node: this.$.root()[0] as unknown as Node };
  }
}

export function absolute(url: string, base: string): string {
  try {
    return new URL(url, base || undefined).href;
  } catch {
    return "";
  }
}

const wrap = (i: HtmlItem) => i.doc.$(i.node as never) as unknown as Cheerio<never>;
const items = (i: HtmlItem, nodes: ArrayLike<unknown>): HtmlItem[] =>
  Array.from(nodes, (node) => ({ doc: i.doc, node: node as Node }));

export const Html = {
  kind(i: HtmlItem): number {
    const n = i.node;
    if (n.type === "root") return 7;
    if (isElement(n)) return 5;
    if (n.type === "comment") return 4;
    if (n.type !== "text") return 1;
    return RAW.has(n.parent?.name ?? "") ? 3 : 2;
  },
  isElement: (i: HtmlItem) => i.node.type === "root" || isElement(i.node),
  select(i: HtmlItem, query: string): HtmlItem[] {
    const q = toCssQuery(query);
    const found = items(i, wrap(i).find(q as never));
    // jsoup looks at the element itself as well as what is inside it.
    if (isElement(i.node) && !/^\s*[>+~]/.test(q) && wrap(i).is(q as never)) found.unshift(i);
    return found;
  },
  children: (i: HtmlItem) => items(i, (i.node.children ?? []).filter(isElement)),
  childNodes: (i: HtmlItem) => items(i, i.node.children ?? []),
  siblings: (i: HtmlItem) =>
    items(
      i,
      (i.node.parent?.children ?? []).filter((n) => isElement(n) && n !== i.node),
    ),
  parent(i: HtmlItem): HtmlItem | null {
    const p = i.node.parent;
    return p && isElement(p) ? { doc: i.doc, node: p } : null;
  },
  beside(i: HtmlItem, step: 1 | -1): HtmlItem | null {
    const kids = (i.node.parent?.children ?? []).filter(isElement);
    const at = kids.indexOf(i.node);
    const node = at < 0 ? undefined : kids[at + step];
    return node ? { doc: i.doc, node } : null;
  },
  attr(i: HtmlItem, name: string): string | undefined {
    const abs = /^abs:/i.test(name);
    const value = i.node.attribs?.[(abs ? name.slice(4) : name).toLowerCase()];
    return value === undefined || !abs ? value : absolute(value, i.doc.base);
  },
  setAttr(i: HtmlItem, name: string, value: string | null): void {
    if (value === null) wrap(i).removeAttr(name);
    else wrap(i).attr(name, value);
  },
  text: (i: HtmlItem) => textOf(i.node, true),
  rawText: (i: HtmlItem) => textOf(i.node, false),
  ownText: (i: HtmlItem) => ownText(i.node),
  data: (i: HtmlItem) => dataOf(i.node),
  inner: (i: HtmlItem) => (i.node.type === "root" ? i.doc.$.html() : (wrap(i).html() ?? "")),
  outer: (i: HtmlItem) =>
    i.node.type === "root" ? i.doc.$.html() : i.doc.$.html(wrap(i) as never),
  tag: (i: HtmlItem) => (i.node.type === "root" ? "#root" : (i.node.name ?? "")),
  hasClass: (i: HtmlItem, name: string) =>
    (i.node.attribs?.class ?? "").toLowerCase().split(/\s+/).includes(name.toLowerCase()),
  setClass(i: HtmlItem, name: string, on: boolean): void {
    if (on) wrap(i).addClass(name);
    else wrap(i).removeClass(name);
  },
  setText: (i: HtmlItem, s: string) => void wrap(i).text(s),
  setHtml: (i: HtmlItem, s: string) => void wrap(i).html(s),
  prepend: (i: HtmlItem, s: string) => void wrap(i).prepend(s),
  append: (i: HtmlItem, s: string) => void wrap(i).append(s),
  remove: (i: HtmlItem) => void wrap(i).remove(),
};

export function unescapeHtml(s: string): string {
  if (!s.includes("&")) return s;
  // Only the references are turned into text: "<" goes in escaped so no tag is ever read.
  return load(`<textarea>\n${s.replace(/</g, "&lt;")}</textarea>`, null, false)("textarea").text();
}

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
