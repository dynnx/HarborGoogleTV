import { aniZipByImdb } from "@/lib/providers/anizip";
import { tvmazeEpisodes, tvmazeShow } from "@/lib/providers/tvmaze";

/** An episode by its IMDb show and the numbers the show's list gives it. */
export type StillAbout = {
  imdb?: string | null;
  season: number;
  episode: number;
  aired?: string | null;
};

export type Still = {
  season?: number;
  episode?: number;
  aired?: string | null;
  image?: string | null;
};

const DAY = 86_400_000;

function daysApart(a: string | null | undefined, b: string | null | undefined): number | null {
  const gap = Math.abs(Date.parse(a ?? "") - Date.parse(b ?? ""));
  return Number.isFinite(gap) ? gap / DAY : null;
}

/** By number when the dates agree, else the only episode that came out then: sources cut long shows
 * into different seasons. */
export function pickStill(stills: Still[], about: Omit<StillAbout, "imdb">): string | null {
  const { season, episode, aired } = about;
  const numbered = stills.find((s) => {
    if (s.season !== season || s.episode !== episode) return false;
    const days = daysApart(s.aired, aired);
    // Specials are numbered differently everywhere, so theirs must match closely.
    return season === 0 ? days != null && days < 2 : days == null || days < 21;
  });
  if (numbered) return numbered.image ?? null;
  if (season <= 0) return null;
  const sameDay = stills.filter(
    (s) => (s.season ?? 0) > 0 && (daysApart(s.aired, aired) ?? Infinity) <= 1,
  );
  return sameDay.length === 1 ? (sameDay[0].image ?? null) : null;
}

/** Another picture for an episode whose own is missing, without a key: TVmaze, then ani.zip. Both
 * keep their lists, so a season of missing pictures asks once. */
export async function backupStill(about: StillAbout): Promise<string | null> {
  const imdb = about.imdb;
  if (!imdb || !/^tt\d+$/.test(imdb)) return null;
  const show = await tvmazeShow(imdb);
  const listed = show ? await tvmazeEpisodes(show.id) : [];
  const first = pickStill(
    listed.map((e) => ({ season: e.season, episode: e.number, aired: e.airdate, image: e.image })),
    about,
  );
  if (first) return first;
  const anime = await aniZipByImdb(imdb).catch(() => null);
  return pickStill(
    Object.values(anime?.episodes ?? {}).map((e) => ({
      season: e.seasonNumber,
      episode: e.episodeNumber,
      aired: e.airDateUtc ?? e.airDate ?? e.airdate,
      image: e.image,
    })),
    about,
  );
}
