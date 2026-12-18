import { linkFrom, object, text, type AddonEntry } from "../shared/text";

/** The sources in an Aidoku list: `{"name", "sources": [...]}`, or the older bare array. */
export function parseAidokuListing(json: unknown, url: string): AddonEntry[] {
  const rows = Array.isArray(json) ? json : object(json)?.sources;
  if (!Array.isArray(rows)) return [];
  const seen = new Set<string>();
  return rows.slice(0, 5_000).flatMap((raw): AddonEntry[] => {
    const row = object(raw);
    const id = text(row?.id, 200);
    const name = text(row?.name, 200);
    if (!row || !id || !name || seen.has(id)) return [];
    // Lists made before the rewrite name a file inside two fixed folders.
    const file = text(row.file);
    const codeUrl = linkFrom(row.downloadURL ?? (file && `sources/${file}`), url);
    if (!codeUrl || !/\.aix(?:[?#]|$)/i.test(codeUrl)) return [];
    seen.add(id);
    const old = text(row.icon);
    const languages = Array.isArray(row.languages)
      ? row.languages.filter((l): l is string => typeof l === "string")
      : [text(row.lang) ?? "multi"];
    const rating = Number(row.contentRating ?? row.nsfw) || 0;
    const base = text(row.baseURL);
    return [
      {
        format: "aidoku",
        id,
        name,
        version: text(row.version, 40) ?? "0",
        codeUrl,
        codeLanguage: "javascript",
        icon: linkFrom(row.iconURL ?? (old && `icons/${old}`), url),
        description: base,
        lang: languages.slice(0, 200),
        types: [],
        animeOnly: false,
        nsfw: rating >= 2,
        fields: [],
      },
    ];
  });
}

export const aidokuListName = (json: unknown): string | undefined => text(object(json)?.name, 120);
