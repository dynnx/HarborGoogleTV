import type { EBook } from "./api";

/**
 * Search relevance for eBook results.
 *
 * Catalogues answer loosely: Open Library returns Shakespeare plays for "Project Hail Mary",
 * the Internet Archive ranks any item that shares one word, Z-Library lists every format and
 * language of the same book. This module scores each result against what was typed, drops the
 * ones that do not match, collapses copies of one book into a single card and puts the best
 * matches first.
 */

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "and",
  "or",
  "to",
  "in",
  "on",
  "for",
  "by",
  "with",
  "at",
  "from",
  "is",
  "de",
  "la",
  "le",
  "el",
  "los",
  "las",
  "les",
  "y",
  "et",
  "der",
  "die",
  "das",
  "und",
]);

/** Guides about a book rather than the book itself. Shown only when the search asks for them. */
const COMPANION =
  /\b(summary|summaries|study guide|sparknotes|cliffs ?notes|analysis|workbook|lesson plans?|quiz|trivia|unofficial guide|companion to|notes on|book review|readers? guide|reading guide|key takeaways)\b/i;

/** Lower-case, accents and punctuation removed, "&" read as "and". */
export function searchKey(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLocaleLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const words = (key: string) => (key ? key.split(" ") : []);

/** The title without its subtitle, series note or edition note. */
export function baseTitle(title: string): string {
  return title.split(/\s*[:;([\]{}|=]\s*|\s+[-–—]\s+|\s*\/\s*|,\s+or,?\s+/i)[0] || title;
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** One typed word against one word of a title or author: exact, a plural, or a one-letter typo. */
function wordMatches(typed: string, candidate: string): boolean {
  if (typed === candidate) return true;
  if (typed.length >= 4 && candidate.startsWith(typed) && candidate.length - typed.length <= 3)
    return true;
  if (/^\d+$/.test(typed) || /^\d+$/.test(candidate)) return false;
  return typed.length >= 5 && candidate.length >= 5 && editDistanceAtMostOne(typed, candidate);
}

const hasWord = (typed: string, list: string[]) => list.some((word) => wordMatches(typed, word));
const meaningful = (list: string[]) => {
  const strong = list.filter((word) => !STOP_WORDS.has(word));
  return strong.length ? strong : list;
};
const latin = (value: string) => /\p{Script=Latin}/u.test(value);

function titleScore(
  query: string,
  queryWords: string[],
  title: string,
  authorWords: string[],
): number {
  const full = searchKey(title);
  const base = searchKey(baseTitle(title));
  if (!full) return 0;
  if (full === query || base === query) return 100;
  const titleWords = words(full);
  const baseWords = meaningful(words(base));
  const inTitle = queryWords.filter((word) => hasWord(word, titleWords)).length;
  const inEither = queryWords.filter(
    (word) => hasWord(word, titleWords) || hasWord(word, authorWords),
  ).length;
  const coverage = inEither / queryWords.length;
  if (base.startsWith(`${query} `) || full.startsWith(`${query} `)) return 92;
  if (` ${full} `.includes(` ${query} `)) return 86;
  // "1984 orwell": the title words in the title and the author's name in the author field
  // beats a book about it that only names the author in its title.
  const asTitle = queryWords.filter((word) => !hasWord(word, authorWords));
  if (
    asTitle.length > 0 &&
    asTitle.length < queryWords.length &&
    asTitle.every((word) => hasWord(word, titleWords))
  ) {
    const extra = Math.max(0, baseWords.length - asTitle.length);
    return 84 - Math.min(12, extra * 3);
  }
  if (inTitle === queryWords.length) {
    // "Dracula" should beat "Dracula's Guest and Other Weird Stories".
    const extra = Math.max(0, baseWords.length - queryWords.length);
    return 80 - Math.min(12, extra * 3);
  }
  if (coverage === 1 && inTitle > 0) return 72; // "dracula stoker"
  if (coverage === 1) return 62; // an author search: "jane austen"
  return Math.round(45 * coverage);
}

/** 0–100: how well one book answers the search. 50 or more means every word was found. */
export function scoreEBookMatch(queryText: string, ebook: EBook): number {
  const query = searchKey(queryText);
  if (!query) return 50;
  const queryWords = meaningful(words(query));
  const authorWords = words(searchKey(ebook.authors.join(" ")));
  const titles = [
    workTitle(ebook),
    ...(ebook.altTitle?.split("|") ?? []),
    ...(ebook.sourceAliases ?? []),
    ...(ebook.verifiedAliases ?? []),
  ].filter((title) => title?.trim());
  let score = Math.max(
    0,
    ...titles.map((title) => titleScore(query, queryWords, title, authorWords)),
  );
  if (COMPANION.test(ebook.title) && !COMPANION.test(queryText)) score -= 30;
  // An upload whose author is just its title again ("1984 orwell" by "1984 orwell") has
  // broken details and is rarely the real book.
  if (ebook.authors.length === 1 && searchKey(ebook.authors[0]) === searchKey(ebook.title))
    score -= 20;
  // A Latin-script search wants a Latin-script edition first.
  if (latin(queryText) && /\p{L}/u.test(ebook.title) && !latin(ebook.title)) score -= 12;
  return Math.max(0, score);
}

/** Drops what clearly does not match before it ever reaches the screen. */
export function filterEBookMatches(queryText: string, items: EBook[]): EBook[] {
  if (!searchKey(queryText)) return items;
  return items.filter((item) =>
    (item.books ?? [item]).some((book) => scoreEBookMatch(queryText, book) >= 30),
  );
}

/**
 * The title with the author's name taken off, as file-sharing sites name copies
 * "George Orwell - 1984" or "1984 George Orwell".
 */
export function workTitle(ebook: EBook): string {
  const authors = authorKey(ebook);
  if (!authors.size) return ebook.title;
  const isAuthor = (part: string) => {
    const list = meaningful(words(searchKey(part)));
    return list.length > 0 && list.every((word) => authors.has(word) || word.length <= 2);
  };
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(ebook.title);
  const title = dash && isAuthor(dash[1]) ? dash[2] : ebook.title;
  const tokens = baseTitle(title).split(/\s+/);
  const named = (token: string) => authors.has(searchKey(token));
  let start = 0;
  let end = tokens.length;
  while (start < end && named(tokens[start])) start++;
  if (start < 2) start = 0;
  while (end > start && named(tokens[end - 1])) end--;
  if (tokens.length - end < 2) end = tokens.length;
  if (start === end) return title;
  return start > 0 || end < tokens.length ? tokens.slice(start, end).join(" ") : title;
}

function authorKey(ebook: EBook): Set<string> {
  return new Set(
    ebook.authors
      .flatMap((author) => words(searchKey(author)))
      .filter((word) => word.length > 2 && !STOP_WORDS.has(word)),
  );
}

export function sameWork(left: EBook, right: EBook): boolean {
  const a = meaningful(words(searchKey(baseTitle(workTitle(left))))).join(" ");
  const b = meaningful(words(searchKey(baseTitle(workTitle(right))))).join(" ");
  if (!a || a !== b) return false;
  const leftAuthors = authorKey(left);
  const rightAuthors = authorKey(right);
  if (!leftAuthors.size || !rightAuthors.size) return true;
  return [...leftAuthors].some((word) => rightAuthors.has(word));
}

const uiLanguageNames: Record<string, string[]> = {
  en: ["english", "eng", "en"],
  es: ["spanish", "español", "spa", "es"],
  fr: ["french", "français", "fre", "fra", "fr"],
  de: ["german", "deutsch", "ger", "deu", "de"],
  it: ["italian", "italiano", "ita", "it"],
  pt: ["portuguese", "português", "por", "pt"],
  ru: ["russian", "русский", "rus", "ru"],
  ar: ["arabic", "ara", "ar"],
  zh: ["chinese", "chi", "zho", "zh"],
  ja: ["japanese", "jpn", "ja"],
};

function languageRank(ebook: EBook, language: string): number {
  const wanted = uiLanguageNames[language] ?? [language];
  const tags = [ebook.originalLanguage, ...ebook.genres]
    .filter((tag): tag is string => !!tag)
    .map((tag) => tag.toLocaleLowerCase());
  const known = Object.values(uiLanguageNames).flat();
  if (tags.some((tag) => wanted.includes(tag))) return 0;
  if (tags.some((tag) => known.includes(tag))) return 2;
  return 1;
}

/**
 * Scores, filters, groups and sorts search results.
 * When nothing matches every word, close matches (most words) are kept instead of an empty page.
 */
export function rankEBookSearchResults(
  queryText: string,
  items: EBook[],
  language = "en",
): EBook[] {
  if (!searchKey(queryText) || !items.length) return items;
  const flat = items.flatMap((item) => item.books ?? [item]);
  const scored = flat.map((book, order) => ({
    book,
    order,
    score: scoreEBookMatch(queryText, book),
  }));
  const best = Math.max(...scored.map((entry) => entry.score));
  const floor = best >= 50 ? 50 : 30;
  const kept = scored.filter((entry) => entry.score >= floor);

  const groups: (typeof kept)[] = [];
  for (const entry of kept) {
    const group = groups.find((members) => sameWork(members[0].book, entry.book));
    if (group) group.push(entry);
    else groups.push([entry]);
  }
  return groups
    .map((members) => {
      const ordered = [...members].sort(
        (a, b) =>
          b.score - a.score ||
          languageRank(a.book, language) - languageRank(b.book, language) ||
          Number(!!b.book.cover) - Number(!!a.book.cover) ||
          a.book.title.length - b.book.title.length ||
          a.order - b.order,
      );
      const primary = ordered[0];
      const books = ordered.map((entry) => entry.book);
      return {
        item: { ...primary.book, books: books.length > 1 ? books : undefined },
        score: primary.score,
        language: languageRank(primary.book, language),
        size: books.length,
        order: Math.min(...members.map((entry) => entry.order)),
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score || a.language - b.language || b.size - a.size || a.order - b.order,
    )
    .map((group) => group.item);
}
