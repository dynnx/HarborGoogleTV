import { useEffect, useMemo, useState } from "react";
import { anilistRequest } from "@/lib/anilist/client";
import type { Meta } from "@/lib/cinemeta";
import { loadMedia } from "@/lib/media-cache";
import { calendarDaysFromToday, relativeDay } from "@/lib/relative-day";
import type { BpRowMix } from "./bp-home-mix";

/** When an anime's episodes come out. Times are milliseconds. */
export type BpAnimeDate = {
  banner?: string;
  /** The newest episode that is out. No time when AniList does not list it any more. */
  aired?: { episode: number; at?: number };
  next?: { episode: number; at: number };
  /** The day the show starts; month and day are missing until they are announced. */
  start?: { year: number; month?: number; day?: number };
};
export type BpAnimeDates = Readonly<Record<string, BpAnimeDate>>;

type T = (key: string, vars?: Record<string, string | number>) => string;

type Media = {
  id: number;
  idMal: number | null;
  bannerImage: string | null;
  nextAiringEpisode: { episode: number; airingAt: number } | null;
  startDate: { year: number | null; month: number | null; day: number | null } | null;
};
type Aired = { mediaId: number; episode: number; airingAt: number };

const BATCH = 25;
const HOUR = 3_600_000;
// A weekly show has one entry in here, or two while it runs early.
const AIRED_WITHIN_S = 8 * 24 * 3600;

const MEDIA = `query ($ids: [Int]) {
  Page(perPage: 50) {
    media(idMal_in: $ids, type: ANIME) {
      id idMal bannerImage
      nextAiringEpisode { episode airingAt }
      startDate { year month day }
    }
  }
}`;
const AIRED = `query ($ids: [Int], $from: Int, $to: Int) {
  Page(perPage: 50) {
    airingSchedules(mediaId_in: $ids, airingAt_greater: $from, airingAt_lesser: $to, sort: TIME_DESC) {
      mediaId episode airingAt
    }
  }
}`;

export function bpMalId(meta: Meta): number | null {
  if (meta.malId) return meta.malId;
  const own = /^mal:(\d+)/.exec(meta.id);
  return own ? Number(own[1]) : null;
}

/** AniList's answer as one entry per MyAnimeList id. `aired` is newest first. */
export function bpReadAnimeDates(media: readonly Media[], aired: readonly Aired[]): BpAnimeDates {
  const out: Record<string, BpAnimeDate> = {};
  for (const m of media) {
    if (!m.idMal) continue;
    const last = aired.find((a) => a.mediaId === m.id);
    const next = m.nextAiringEpisode;
    const year = m.startDate?.year;
    out[m.idMal] = {
      banner: m.bannerImage ?? undefined,
      aired: last
        ? { episode: last.episode, at: last.airingAt * 1000 }
        : next && next.episode > 1
          ? { episode: next.episode - 1 }
          : undefined,
      next: next ? { episode: next.episode, at: next.airingAt * 1000 } : undefined,
      start: year
        ? {
            year,
            month: m.startDate?.month ?? undefined,
            day: m.startDate?.day ?? undefined,
          }
        : undefined,
    };
  }
  return out;
}

async function fetchDates(ids: readonly number[], withAired: boolean): Promise<BpAnimeDates> {
  const found = await anilistRequest<{ Page: { media: Media[] } }>(MEDIA, { ids }, undefined, true);
  const media = found.Page.media;
  if (!withAired || media.length === 0) return bpReadAnimeDates(media, []);
  const now = Math.floor(Date.now() / 1000);
  const past = await anilistRequest<{ Page: { airingSchedules: Aired[] } }>(
    AIRED,
    { ids: media.map((m) => m.id), from: now - AIRED_WITHIN_S, to: now },
    undefined,
    true,
  ).catch(() => null);
  return bpReadAnimeDates(media, past?.Page.airingSchedules ?? []);
}

const NONE: BpAnimeDates = {};

/** The dates of an anime row's titles, asked for 25 at a time as the row gets longer. */
export function useBpAnimeDates(
  metas: readonly Meta[],
  shown: number,
  mix: BpRowMix,
): { dateOf: (meta: Meta) => BpAnimeDate | undefined; settled: (index: number) => boolean } {
  const wanted = mix === "episodes" || mix === "days";
  const [dates, setDates] = useState<BpAnimeDates>(NONE);
  const [done, setDone] = useState(0);
  const batches = wanted ? Math.ceil(Math.min(shown, metas.length) / BATCH) : 0;

  useEffect(() => {
    setDates(NONE);
    setDone(0);
  }, [metas]);

  useEffect(() => {
    if (done >= batches) return;
    const ids = metas
      .slice(done * BATCH, (done + 1) * BATCH)
      .map(bpMalId)
      .filter((id): id is number => id !== null)
      .sort((a, b) => a - b);
    let alive = true;
    const load =
      ids.length === 0
        ? Promise.resolve<{ value: BpAnimeDates | null }>({ value: null })
        : loadMedia(
            "bp-anime-dates",
            [mix, ids.join(",")],
            () => fetchDates(ids, mix === "episodes"),
            {
              ttl: HOUR,
              maxAge: 12 * HOUR,
            },
          );
    load
      .catch(() => ({ value: null }))
      .then(({ value }) => {
        if (!alive) return;
        if (value) setDates((had) => ({ ...had, ...value }));
        setDone((n) => n + 1);
      });
    return () => {
      alive = false;
    };
  }, [metas, mix, batches, done]);

  return useMemo(
    () => ({
      dateOf: (meta) => {
        const id = bpMalId(meta);
        return id === null ? undefined : dates[id];
      },
      settled: (index) => index < done * BATCH,
    }),
    [dates, done],
  );
}

/** "Episode 12 · Today", or as much of it as is known. */
export function bpAnimeAired(
  date: BpAnimeDate | undefined,
  t: T,
  lang: string,
  now = Date.now(),
): string {
  const aired = date?.aired;
  if (!aired) return "";
  const episode = t("Episode {n}", { n: aired.episode });
  return aired.at === undefined ? episode : `${episode} · ${relativeDay(aired.at, lang, now)}`;
}

function dateText(ms: number, lang: string, options: Intl.DateTimeFormatOptions): string {
  const write = (locale: string) => new Intl.DateTimeFormat(locale, options).format(new Date(ms));
  try {
    return write(lang);
  } catch {
    return write("en");
  }
}

/** The day an upcoming anime is next on, and a quiet line with the episode and the time. */
export function bpAnimeWhen(
  date: BpAnimeDate | undefined,
  releaseInfo: string | undefined,
  t: T,
  lang: string,
  now = Date.now(),
): { day: string; line: string } {
  const next = date?.next;
  if (next && next.at > now) {
    const time = dateText(next.at, lang, { hour: "numeric", minute: "2-digit" });
    return {
      day: dayText(next.at, lang, now),
      line: `${t("Episode {n}", { n: next.episode })}, ${time}`,
    };
  }
  const start = date?.start;
  if (start?.month && start.day) {
    const at = new Date(start.year, start.month - 1, start.day).getTime();
    return { day: dayText(at, lang, now), line: "" };
  }
  if (start?.month) {
    const at = new Date(start.year, start.month - 1, 1).getTime();
    return { day: dateText(at, lang, { month: "long", year: "numeric" }), line: "" };
  }
  const year = start?.year ?? releaseInfo;
  return { day: year ? String(year) : t("Coming soon"), line: "" };
}

function dayText(ms: number, lang: string, now: number): string {
  const days = calendarDaysFromToday(ms, now);
  if (days >= -1 && days <= 1) return relativeDay(ms, lang, now);
  if (days > 1 && days < 7) {
    const name = dateText(ms, lang, { weekday: "long" });
    return name.charAt(0).toLocaleUpperCase(lang) + name.slice(1);
  }
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  return dateText(ms, lang, {
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  });
}
