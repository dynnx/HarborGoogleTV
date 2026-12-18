import { load } from "cheerio";

// A chapter arrives as HTML from a stranger's site. None of it is ever put on the page: it becomes
// plain paragraphs and a list of picture addresses, and the reader draws those itself.

type Node = {
  type: string;
  name?: string;
  data?: string;
  children?: Node[];
  attribs?: Record<string, string>;
};

const SKIPPED = new Set(
  (
    "script style noscript template iframe object embed svg math head title form button input " +
    "select textarea audio video canvas nav rp rt"
  ).split(" "),
);
const BLOCKS = new Set(
  (
    "p div br hr li ul ol dl dt dd h1 h2 h3 h4 h5 h6 section article header footer aside main " +
    "blockquote pre table tr figure figcaption center details summary address"
  ).split(" "),
);
const MAX_TEXT = 4_000_000;
const MAX_IMAGES = 2_000;

const hidden = (attribs: Record<string, string>) =>
  "hidden" in attribs ||
  /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(attribs.style ?? "");

function pictureOf(attribs: Record<string, string>, base: string): string | null {
  for (const name of ["data-src", "data-lazy-src", "data-original", "src"]) {
    const raw = attribs[name]?.trim();
    if (!raw || /^data:/i.test(raw)) continue;
    try {
      const { href } = new URL(raw, base || undefined);
      if (/^https?:/i.test(href)) return href;
    } catch {
      // Not an address. The next attribute may hold one.
    }
  }
  return null;
}

export function readChapter(html: string, base: string): { text: string; images: string[] } {
  const root = load(String(html ?? "").slice(0, MAX_TEXT * 2)).root()[0] as unknown as Node;
  const blocks: string[] = [];
  const images: string[] = [];
  let line = "";
  let size = 0;
  const finish = () => {
    const clean = line.replace(/[\s ]+/g, " ").trim();
    line = "";
    if (clean && size < MAX_TEXT) {
      blocks.push(clean);
      size += clean.length;
    }
  };
  // A list of things still to do, so deeply nested HTML can't exhaust the call stack.
  const todo: (Node | "end")[] = [root];
  while (todo.length) {
    const node = todo.pop()!;
    if (node === "end") {
      finish();
      continue;
    }
    if (node.type === "text") {
      line += node.data ?? "";
      continue;
    }
    const name = node.name ?? "";
    if (node.type === "comment" || SKIPPED.has(name)) continue;
    const attribs = node.attribs ?? {};
    if (hidden(attribs)) continue;
    if (name === "img" || name === "image") {
      const link = pictureOf(attribs, base);
      if (link && images.length < MAX_IMAGES && !images.includes(link)) images.push(link);
      continue;
    }
    const block = BLOCKS.has(name);
    if (block) finish();
    if (name === "hr") blocks.push("* * *");
    if (name === "td" || name === "th") line += " ";
    if (block) todo.push("end");
    for (let i = (node.children?.length ?? 0) - 1; i >= 0; i--) todo.push(node.children![i]!);
  }
  finish();
  return { text: blocks.join("\n\n"), images };
}

/** A summary is text, but some sources hand over the HTML it sat in. */
export function plainText(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  return /<\/?[a-z][^>]*>|&[a-z#0-9]+;/i.test(text) ? readChapter(text, "").text : text;
}
