export type ListedPlugin = { id: string; name: string; lang: string | string[] };

const ANY = new Set(["all", "multi", "*", "any"]);

const codesOf = (item: ListedPlugin): string[] =>
  (Array.isArray(item.lang) ? item.lang : [item.lang]).map((code) => code.toLowerCase());

/** "pt-BR" and "pt" are one choice in the filter. */
const family = (code: string): string => code.split(/[-_]/)[0]!;

export function listLanguages(items: ListedPlugin[]): string[] {
  const found = new Set<string>();
  for (const item of items)
    for (const code of codesOf(item)) if (code && !ANY.has(code)) found.add(family(code));
  return [...found];
}

/** Plugins for every language stay in, whichever language is asked for. */
export function filterPluginList<T extends ListedPlugin>(
  items: T[],
  query: string,
  language: string,
): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const codes = codesOf(item);
    if (language && !codes.some((code) => ANY.has(code) || family(code) === language)) return false;
    const name = `${item.name} ${item.id}`.toLowerCase();
    return words.every((word) => name.includes(word));
  });
}
