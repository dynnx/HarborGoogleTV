import { object, text, type AddonEntry } from "../shared/text";

// LNReader's list is one flat array. It names each language in that language, where the rest of
// Harbor keeps short codes.
const CODES: Record<string, string> = {
  English: "en",
  العربية: "ar",
  "中文, 汉语, 漢語": "zh",
  Español: "es",
  Français: "fr",
  "Bahasa Indonesia": "id",
  Italiano: "it",
  日本語: "ja",
  "조선말, 한국어": "ko",
  Polski: "pl",
  Polish: "pl",
  Português: "pt",
  Русский: "ru",
  ไทย: "th",
  Türkçe: "tr",
  Українська: "uk",
  "Tiếng Việt": "vi",
  বাংলা: "bn",
  Deutsch: "de",
  हिन्दी: "hi",
  Multi: "multi",
};

const languageCode = (value: unknown): string => {
  const name = (text(value, 60) ?? "").replace(/[‎‏]/g, "").trim();
  return CODES[name] ?? (name.toLowerCase() || "multi");
};

/** File names in these lists hold brackets and spaces as they are. */
const webLink = (value: unknown): string | undefined => {
  const raw = text(value);
  return raw && /^https?:\/\/[^/\s]+\//i.test(raw)
    ? raw.replace(/\s/g, "%20").replace(/\[/g, "%5B").replace(/\]/g, "%5D")
    : undefined;
};

export function parseLnreaderListing(json: unknown): AddonEntry[] {
  if (!Array.isArray(json)) return [];
  const seen = new Set<string>();
  return json.slice(0, 5_000).flatMap((raw): AddonEntry[] => {
    const row = object(raw);
    const id = text(row?.id, 200);
    const name = text(row?.name, 200);
    const codeUrl = webLink(row?.url);
    const site = text(row?.site);
    if (!row || !id || !name || !site || !codeUrl || !/\.js(?:[?#]|$)/i.test(codeUrl)) return [];
    if (seen.has(id)) return [];
    seen.add(id);
    return [
      {
        format: "lnreader",
        id,
        name,
        version: text(row.version, 40) ?? "0",
        codeUrl,
        codeLanguage: "javascript",
        icon: webLink(row.iconUrl),
        description: site,
        lang: [languageCode(row.lang)],
        types: [],
        animeOnly: false,
        nsfw: false,
        fields: [],
      },
    ];
  });
}
