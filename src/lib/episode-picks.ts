import type { FollowedEpisode } from "@/lib/calendar-library";

const DAY_MS = 86_400_000;
/** The same two weeks either way, and the same number of cards, as the iPhone's rows. */
export const EPISODE_WINDOW_MS = 14 * DAY_MS;
const MAX_CARDS = 20;

/** How far somebody is in a show. */
export type ShowProgress = {
  season?: number;
  episode?: number;
  /** The episode named here is the next one to watch, not the last one watched. */
  next?: boolean;
  lastWatched?: number;
};

type Dated = Pick<FollowedEpisode, "seriesId" | "seriesName" | "season" | "episode" | "at">;

const ANIME_ID = /^(kitsu|mal|anilist|anidb):/;
const showKey = (ep: Dated) =>
  ep.seriesName.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") || ep.seriesId;

export const episodeKey = (ep: Dated) => `${ep.seriesId}:${ep.season}:${ep.episode}`;

function isSeen(ep: Dated, progress: ShowProgress, marked: boolean | undefined): boolean {
  if (marked !== undefined) return marked;
  // Anime episodes are numbered differently by each source, so for those only the dates count.
  if (!ANIME_ID.test(ep.seriesId) && progress.season != null && progress.episode != null) {
    const order = ep.season - progress.season || ep.episode - progress.episode;
    return progress.next ? order < 0 : order <= 0;
  }
  return progress.lastWatched != null && ep.at <= progress.lastWatched;
}

/** What came out of started shows and was not seen yet, and what followed shows have next. */
export function pickEpisodes<E extends Dated>(
  episodes: E[],
  input: {
    progressOf: (seriesId: string) => ShowProgress | undefined;
    marked: (ep: E) => boolean | undefined;
    now: number;
  },
): { fresh: E[]; freshKeys: string[]; coming: E[] } {
  const { now } = input;
  const real = episodes.filter((ep) => ep.season > 0);
  const onePerShow = (list: E[]) => {
    const shows = new Set<string>();
    return list.filter((ep) => !shows.has(showKey(ep)) && shows.add(showKey(ep)));
  };
  const unseen = real
    .filter((ep) => {
      if (ep.at > now || now - ep.at > EPISODE_WINDOW_MS) return false;
      const progress = input.progressOf(ep.seriesId);
      return !!progress && !isSeen(ep, progress, input.marked(ep));
    })
    .sort((a, b) => a.at - b.at);
  const coming = real
    .filter((ep) => ep.at > now && ep.at - now < EPISODE_WINDOW_MS)
    .sort((a, b) => a.at - b.at);
  return {
    fresh: onePerShow(unseen)
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_CARDS),
    freshKeys: unseen.map(episodeKey),
    coming: onePerShow(coming).slice(0, MAX_CARDS),
  };
}
