import { anilistRequest } from "@/lib/anilist/client";
import type { AnilistMedia } from "@/lib/anilist/types";
import type { MangaSummary } from "./model";
import { mangaTitleKey } from "./title";

/** One manga in the catalogue, whichever sources carry it. */
export type MangaListing = {
  /** "a:<AniList id>", or "s:<source::id>" for a title only a source knows. */
  key: string;
  /** AniList's id, 0 when AniList doesn't know the title. */
  id: number;
  malId?: number;
  title: string;
  altTitles: string[];
  cover?: string;
  banner?: string;
  synopsis?: string;
  genres: string[];
  /** Out of 10. */
  score?: number;
  year?: number;
  status?: string;
  country?: string;
};

export type MangaFilter = {
  sort: string;
  genres: string[];
  country?: string;
  status?: string;
  /** Average score out of 100. */
  minScore: number;
  /** Started within the last year and a half. */
  recent?: boolean;
};

export type MangaListingPage = { items: MangaListing[]; hidden: string[]; hasMore: boolean };

export const MANGA_GENRES = [
  "Action",
  "Adventure",
  "Comedy",
  "Drama",
  "Fantasy",
  "Horror",
  "Mahou Shoujo",
  "Mecha",
  "Music",
  "Mystery",
  "Psychological",
  "Romance",
  "Sci-Fi",
  "Slice of Life",
  "Sports",
  "Supernatural",
  "Thriller",
];

export const MANGA_SORTS = [
  { id: "POPULARITY_DESC", label: "Most popular" },
  { id: "TRENDING_DESC", label: "Trending now" },
  { id: "SCORE_DESC", label: "Best rated" },
  { id: "FAVOURITES_DESC", label: "Most loved" },
  { id: "START_DATE_DESC", label: "Newest" },
];

export const MANGA_COUNTRIES = [
  { id: "", label: "Any" },
  { id: "JP", label: "Manga (Japan)" },
  { id: "KR", label: "Manhwa (Korea)" },
  { id: "CN", label: "Manhua (China)" },
];

export const MANGA_STATUSES = [
  { id: "", label: "Any" },
  { id: "RELEASING", label: "Ongoing" },
  { id: "FINISHED", label: "Finished" },
  { id: "HIATUS", label: "On hiatus" },
];

export const MANGA_SCORES = [0, 60, 70, 80];

const base: MangaFilter = { sort: "POPULARITY_DESC", genres: [], minScore: 0 };

export const MANGA_SHELVES: Array<{ id: string; label: string; filter: MangaFilter }> = [
  { id: "popular", label: "Popular", filter: base },
  { id: "trending", label: "Trending", filter: { ...base, sort: "TRENDING_DESC" } },
  { id: "top", label: "Top rated", filter: { ...base, sort: "SCORE_DESC" } },
  { id: "new", label: "New", filter: { ...base, recent: true } },
  { id: "manhwa", label: "Manhwa", filter: { ...base, country: "KR" } },
  { id: "manhua", label: "Manhua", filter: { ...base, country: "CN" } },
  ...["Action", "Adventure", "Comedy", "Drama", "Fantasy", "Horror", "Mystery", "Romance"].map(
    (genre) => ({ id: genre, label: genre, filter: { ...base, genres: [genre] } }),
  ),
];

export function filterCount(filter: MangaFilter): number {
  return (
    filter.genres.length +
    (filter.country ? 1 : 0) +
    (filter.status ? 1 : 0) +
    (filter.minScore ? 1 : 0)
  );
}

const FIELDS = `
  id idMal isAdult synonyms genres averageScore status countryOfOrigin bannerImage format
  title { romaji english native userPreferred }
  coverImage { extraLarge large medium }
  startDate { year }
  description(asHtml: false)`;

type RawMedia = {
  id: number;
  idMal?: number | null;
  isAdult?: boolean | null;
  synonyms?: string[] | null;
  genres?: string[] | null;
  averageScore?: number | null;
  status?: string | null;
  countryOfOrigin?: string | null;
  bannerImage?: string | null;
  format?: string | null;
  title?: Partial<AnilistMedia["title"]> | null;
  coverImage?: Partial<AnilistMedia["coverImage"]> | null;
  startDate?: { year?: number | null } | null;
  seasonYear?: number | null;
  description?: string | null;
};

/** AniList writes synopses with stray tags and entities even when asked for plain text. */
export function plainSynopsis(raw: string | null | undefined): string | undefined {
  const text = (raw ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&rsquo;/g, "'")
    .replace(/&mdash;/g, "—")
    .replace(/&amp;/g, "&")
    // The credit, and the translators' notes that follow it.
    .replace(/\(Source:[^)]*\)[\s\S]*$/i, "")
    .replace(/(^|\n)\s*Notes?:[\s\S]*$/i, "")
    .replace(/\s*\n\s*/g, " ")
    .trim();
  return text || undefined;
}

export function toListing(media: RawMedia): MangaListing {
  const names = [
    media.title?.english,
    media.title?.userPreferred,
    media.title?.romaji,
    media.title?.native,
    ...(media.synonyms ?? []),
  ].flatMap((name) => (name?.trim() ? [name.trim()] : []));
  const unique = [...new Set(names)];
  return {
    key: `a:${media.id}`,
    id: media.id,
    malId: media.idMal ?? undefined,
    title: unique[0] ?? "Untitled",
    altTitles: unique.slice(1),
    cover: media.coverImage?.extraLarge ?? media.coverImage?.large ?? undefined,
    banner: media.bannerImage ?? undefined,
    synopsis: plainSynopsis(media.description),
    genres: media.genres ?? [],
    score: media.averageScore ? media.averageScore / 10 : undefined,
    year: media.startDate?.year ?? media.seasonYear ?? undefined,
    status: media.status ?? undefined,
    country: media.countryOfOrigin ?? undefined,
  };
}

/** A title only a source knows. `id` is the routed "source::id". */
export function listingFromSource(manga: MangaSummary): MangaListing {
  return {
    key: `s:${manga.id}`,
    id: 0,
    title: manga.title,
    altTitles: [...new Set([manga.altTitle, ...(manga.altTitles ?? [])])].filter(
      (name): name is string => !!name && name !== manga.title,
    ),
    cover: manga.cover,
    synopsis: plainSynopsis(manga.description),
    genres: [],
    year: manga.year,
    status: manga.status,
  };
}

export function listingNames(listing: MangaListing): string[] {
  return [listing.title, ...listing.altTitles];
}

export function listingKeys(listing: MangaListing): string[] {
  return listingNames(listing)
    .map(mangaTitleKey)
    .filter((key) => key !== "");
}

export const STATUS_LABEL: Record<string, string> = {
  RELEASING: "Ongoing",
  FINISHED: "Finished",
  HIATUS: "On hiatus",
  CANCELLED: "Cancelled",
  NOT_YET_RELEASED: "Not out yet",
};

type PageResponse = {
  Page: { pageInfo?: { hasNextPage?: boolean | null } | null; media?: RawMedia[] | null } | null;
};

function toPage(data: PageResponse): MangaListingPage {
  const media = data.Page?.media ?? [];
  const items: MangaListing[] = [];
  const hidden: string[] = [];
  for (const one of media) {
    // Light novels have no pages to turn.
    if (one.format === "NOVEL") continue;
    const listing = toListing(one);
    if (one.isAdult) hidden.push(...listingKeys(listing));
    else items.push(listing);
  }
  return { items, hidden, hasMore: data.Page?.pageInfo?.hasNextPage === true };
}

const PAGE_SIZE = 36;
const CACHE_MS = 20 * 60_000;
const pages = new Map<string, { at: number; page: MangaListingPage }>();

async function cached(
  key: string,
  load: () => Promise<MangaListingPage>,
): Promise<MangaListingPage> {
  const hit = pages.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.page;
  const page = await load();
  if (pages.size > 80) pages.clear();
  pages.set(key, { at: Date.now(), page });
  return page;
}

export function browseVariables(filter: MangaFilter, page: number, now = new Date()) {
  const from = new Date(now.getFullYear(), now.getMonth() - 18, 1);
  return {
    page,
    perPage: PAGE_SIZE,
    sort: [filter.sort],
    ...(filter.genres.length ? { genres: filter.genres } : null),
    ...(filter.country ? { country: filter.country } : null),
    ...(filter.status ? { status: filter.status } : null),
    ...(filter.minScore ? { minScore: filter.minScore } : null),
    ...(filter.recent
      ? { after: from.getFullYear() * 10_000 + (from.getMonth() + 1) * 100 + 1 }
      : null),
  };
}

export function browseManga(
  filter: MangaFilter,
  page = 1,
  signal?: AbortSignal,
): Promise<MangaListingPage> {
  return cached(`browse:${JSON.stringify(filter)}:${page}`, async () =>
    toPage(
      await anilistRequest<PageResponse>(
        `query ($page: Int, $perPage: Int, $sort: [MediaSort], $genres: [String], $country: CountryCode, $status: MediaStatus, $minScore: Int, $after: FuzzyDateInt) {
          Page(page: $page, perPage: $perPage) {
            pageInfo { hasNextPage }
            media(type: MANGA, isAdult: false, format_not: NOVEL, sort: $sort, genre_in: $genres, countryOfOrigin: $country, status: $status, averageScore_greater: $minScore, startDate_greater: $after) { ${FIELDS} }
          }
        }`,
        browseVariables(filter, page),
        undefined,
        false,
        signal,
      ),
    ),
  );
}

/** Adult titles are asked for too, so their names can be kept out of what the sources answer. */
export function searchListings(query: string, signal?: AbortSignal): Promise<MangaListingPage> {
  return cached(`search:${query.toLowerCase()}`, async () =>
    toPage(
      await anilistRequest<PageResponse>(
        `query ($search: String) {
          Page(page: 1, perPage: 40) {
            pageInfo { hasNextPage }
            media(type: MANGA, search: $search, sort: SEARCH_MATCH) { ${FIELDS} }
          }
        }`,
        { search: query },
        undefined,
        false,
        signal,
      ),
    ),
  );
}

export async function fetchListing(id: number, signal?: AbortSignal): Promise<MangaListing | null> {
  const data = await anilistRequest<{ Media: RawMedia | null }>(
    `query ($id: Int) { Media(id: $id, type: MANGA) { ${FIELDS} } }`,
    { id },
    undefined,
    false,
    signal,
  );
  return data.Media && !data.Media.isAdult ? toListing(data.Media) : null;
}

/** AniList's entry for a title met elsewhere. Exact names only: a near miss is somebody else's series. */
export async function findListing(names: string[]): Promise<MangaListing | null> {
  const wanted = new Set(names.map(mangaTitleKey).filter(Boolean));
  const name = names.find((n) => n.trim());
  if (!name || wanted.size === 0) return null;
  const { items } = await searchListings(name);
  return items.find((item) => listingKeys(item).some((key) => wanted.has(key))) ?? null;
}

export async function recommendedListings(id: number): Promise<MangaListing[]> {
  const data = await anilistRequest<{
    Media: {
      recommendations?: {
        nodes?: Array<{ mediaRecommendation?: (RawMedia & { type?: string }) | null }> | null;
      } | null;
    } | null;
  }>(
    `query ($id: Int) { Media(id: $id, type: MANGA) {
      recommendations(sort: RATING_DESC, perPage: 18) { nodes { mediaRecommendation { type ${FIELDS} } } }
    } }`,
    { id },
  );
  return (data.Media?.recommendations?.nodes ?? []).flatMap(({ mediaRecommendation: media }) =>
    media && media.type === "MANGA" && !media.isAdult && media.format !== "NOVEL"
      ? [toListing(media)]
      : [],
  );
}

/**
 * Catalogue titles first, then whatever only a source knows. `hidden` holds the
 * names of adult titles the catalogue left out, so a source can't bring them back.
 */
export function mergeSearch(
  query: string,
  page: Pick<MangaListingPage, "items" | "hidden"> | null,
  hits: MangaSummary[],
): MangaListing[] {
  const listed = page?.items ?? [];
  const taken = new Set([...(page?.hidden ?? []), ...listed.flatMap(listingKeys)]);
  const words = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const extra: MangaListing[] = [];
  for (const hit of hits) {
    const listing = listingFromSource(hit);
    const keys = listingKeys(listing);
    if (keys.some((key) => taken.has(key)) || soundsAdult(listing.title)) continue;
    const fits = listingNames(listing).some((name) =>
      words.every((word) => name.toLowerCase().includes(word)),
    );
    if (!fits) continue;
    for (const key of keys) taken.add(key);
    extra.push(listing);
  }
  return [...listed, ...extra];
}

/** Sources don't say what is adult, so the names that give it away are left out. */
export function soundsAdult(title: string): boolean {
  return /\b(dj|doujin(shi)?|r-?18|hentai|ecchi|smut|nsfw|uncensored|adult)\b/i.test(title);
}
