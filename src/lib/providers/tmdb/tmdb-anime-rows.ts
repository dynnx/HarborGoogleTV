import type { Meta } from "../../cinemeta";
import { tmdbDiscover } from "./tmdb-catalogs";

const NETWORK_CRUNCHYROLL = "1112";
const NETWORK_NETFLIX = "213";
const KEYWORD_BASED_ON_MANGA = "13141";
const STILL_RUNNING = "0";

export type TmdbAnimeRow = {
  key: string;
  title: string;
  fetcher: (tmdbKey: string, page: number) => Promise<Meta[]>;
};

const anime =
  (params: () => Record<string, string>): TmdbAnimeRow["fetcher"] =>
  (tmdbKey, page) =>
    tmdbDiscover(tmdbKey, "tv", {
      with_genres: "16",
      with_origin_country: "JP",
      sort_by: "popularity.desc",
      ...params(),
      page: String(page),
    });

/** Anime rows only TMDB can answer: who streams it, what it is based on, how long it has run. */
export const TMDB_ANIME_ROWS: readonly TmdbAnimeRow[] = [
  {
    key: "tmdb-anime-crunchyroll",
    title: "On Crunchyroll",
    fetcher: anime(() => ({ with_networks: NETWORK_CRUNCHYROLL })),
  },
  {
    key: "tmdb-anime-netflix",
    title: "Netflix Anime",
    fetcher: anime(() => ({ with_networks: NETWORK_NETFLIX })),
  },
  {
    key: "tmdb-anime-manga",
    title: "Based on Manga",
    fetcher: anime(() => ({ with_keywords: KEYWORD_BASED_ON_MANGA })),
  },
  {
    key: "tmdb-anime-long",
    title: "Long-Running Series",
    fetcher: anime(() => ({
      sort_by: "vote_count.desc",
      "with_runtime.lte": "30",
      "first_air_date.lte": `${new Date().getFullYear() - 10}-12-31`,
      with_status: STILL_RUNNING,
    })),
  },
];
