import { linkFrom, object, text, type AddonEntry } from "../shared/text";

const BOOK_TYPES = new Set(["ebook", "novel", "book", "books"]);
const isBooks = (value: unknown) =>
  typeof value === "string" && BOOK_TYPES.has(value.toLowerCase());

/** The extensions in one of Harbor's own book repos:
 * `{ "type": "ebook", "name": …, "plugins": [{ id, name, version, entry, … }] }`. A repo of another
 * kind may still mark single rows with `"type": "ebook"`. */
export function parseHarborEbookListing(json: unknown, url: string): AddonEntry[] {
  const repo = object(json);
  if (!repo) return [];
  const whole = isBooks(repo.type) || isBooks(repo.mediaType);
  const rows = Array.isArray(repo.plugins)
    ? repo.plugins
    : Array.isArray(repo.extensions)
      ? repo.extensions
      : [];
  const entries: AddonEntry[] = [];
  for (const raw of rows) {
    const row = object(raw);
    if (!row || (!whole && !isBooks(row.type) && !isBooks(row.mediaType))) continue;
    // LNReader rows in a Harbor repo are added through the LNReader format, not this one.
    if (row.format !== undefined && row.format !== "harbor") continue;
    const id = text(row.id, 120);
    const name = text(row.name, 120);
    const codeUrl = linkFrom(row.entry, url);
    if (!id || !name || !codeUrl) continue;
    entries.push({
      format: "harbor-ebook",
      id,
      name,
      version: text(row.version, 40) ?? "0",
      manifestUrl: url,
      codeUrl,
      codeLanguage: "javascript",
      icon: linkFrom(row.icon, url),
      description: text(row.description, 600) ?? text(row.site, 300),
      author: text(row.author, 120),
      lang: [text(row.lang, 20)?.toLowerCase() ?? "en"],
      types: [],
      animeOnly: false,
      nsfw: row.nsfw === true,
      fields: [],
    });
  }
  return entries;
}
