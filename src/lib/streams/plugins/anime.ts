import { aniZipEntryEpisode } from "@/lib/streams/anime-identity-core";
import {
  animeMappingByKitsu,
  externalToKitsu,
  kitsuToAnilist,
} from "@/lib/providers/anime-mapping";
import { aniZipByAnidb, aniZipByAnilist, aniZipByMal } from "@/lib/providers/anizip";
import { kitsuAnime, type KitsuAnimeDetail } from "@/lib/providers/kitsu";
import type { AniZipMapping } from "@/lib/providers/anizip";
import type { StreamRequest } from "../addons";
import type { AnimeIdentity } from "./types";

const LOOKUP_MS = 6_000;
const KEEP = 60;
const ANIME_ID = /^(kitsu|mal|anilist|anidb):(\d+)(?::(\d+))?$/;

type Ref = { scheme: string; id: number; episode: number };
type Entry = { kitsuId: number; mapping: AniZipMapping | null; detail: KitsuAnimeDetail | null };

/** The anime entry and the episode's number inside it, when the request has one it can stand by. */
export function animeRefOf(req: Pick<StreamRequest, "ids" | "animeIdUnverified">): Ref | null {
  if (req.animeIdUnverified) return null;
  for (const id of req.ids) {
    const m = ANIME_ID.exec(id);
    if (m) return { scheme: m[1], id: Number(m[2]), episode: m[3] ? Number(m[3]) : 1 };
  }
  return null;
}

const FORMATS: Record<string, string> = {
  tv: "TV",
  movie: "MOVIE",
  ova: "OVA",
  ona: "ONA",
  special: "SPECIAL",
  music: "MUSIC",
};

function statusOf(status: string | undefined): string {
  if (status === "current") return "RELEASING";
  return status === "finished" ? "FINISHED" : "NOT_YET_RELEASED";
}

function dateOf(value: string | undefined): AnimeIdentity["startDate"] {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  return m ? { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) } : null;
}

/** Puts what Kitsu and AniZip know into one description. Null when neither knows the show. */
export function animeIdentity(
  entry: { kitsuId: number; mapping: AniZipMapping | null; detail: KitsuAnimeDetail | null },
  episode: number,
  absoluteEpisode: number | null,
): AnimeIdentity | null {
  const { mapping, detail } = entry;
  const named = mapping?.titles ?? {};
  const canonical = detail?.altTitles[0] ?? "";
  const titles = {
    english: named.en ?? detail?.title ?? "",
    romaji: named["x-jat"] ?? canonical,
    native: named.ja ?? "",
  };
  if (!titles.english && !titles.romaji) return null;
  const main = new Set(Object.values(titles));
  const record = aniZipEntryEpisode(mapping, episode);
  const running = record?.absoluteEpisodeNumber ?? absoluteEpisode ?? 0;
  const ids = mapping?.mappings ?? {};
  return {
    anilistId: ids.anilist_id ?? 0,
    malId: ids.mal_id ?? 0,
    kitsuId: entry.kitsuId || (ids.kitsu_id ?? 0),
    anidbId: ids.anidb_id ?? 0,
    titles,
    synonyms: [...new Set([detail?.title ?? "", ...(detail?.altTitles ?? [])])].filter(
      (t) => t && !main.has(t),
    ),
    format: FORMATS[detail?.subtype?.toLowerCase() ?? ""] ?? "",
    status: detail ? statusOf(detail.status) : "",
    episodeCount: detail?.episodeCount ?? 0,
    absoluteOffset: Math.max(0, running - episode),
    startDate: dateOf(detail?.startDate),
    isAdult: detail?.ageRating === "R18",
    episode,
    anidbEpisodeId: record?.anidbEid ?? 0,
  };
}

const entries = new Map<string, Promise<Entry>>();

async function look(ref: Ref): Promise<Entry> {
  const quiet = () => null;
  let mapping: AniZipMapping | null = null;
  if (ref.scheme === "mal") mapping = await aniZipByMal(ref.id).catch(quiet);
  if (ref.scheme === "anilist") mapping = await aniZipByAnilist(ref.id).catch(quiet);
  if (ref.scheme === "anidb") mapping = await aniZipByAnidb(ref.id).catch(quiet);
  const kitsuId =
    ref.scheme === "kitsu"
      ? ref.id
      : (mapping?.mappings?.kitsu_id ??
        (await externalToKitsu(ref.scheme, ref.id).catch(quiet)) ??
        0);
  const [found, detail] = await Promise.all([
    mapping ?? (kitsuId ? animeMappingByKitsu(kitsuId).catch(quiet) : null),
    kitsuId ? kitsuAnime(kitsuId).catch(quiet) : null,
  ]);
  mapping = found;
  if (kitsuId && !mapping?.mappings?.anilist_id) {
    const anilistId = await kitsuToAnilist(kitsuId).catch(quiet);
    if (anilistId)
      mapping = { ...mapping, mappings: { ...mapping?.mappings, anilist_id: anilistId } };
  }
  return { kitsuId, mapping, detail };
}

function entryOf(ref: Ref): Promise<Entry> {
  const key = `${ref.scheme}:${ref.id}`;
  const held = entries.get(key);
  if (held) return held;
  if (entries.size >= KEEP) entries.delete(entries.keys().next().value!);
  const work = look(ref);
  entries.set(key, work);
  // Half an answer is used once and asked for again next time.
  void work.then(
    (e) => {
      if (!e.mapping || !e.detail) entries.delete(key);
    },
    () => entries.delete(key),
  );
  return work;
}

/** Shared by every anime add-on asked at once, and never longer than a few seconds. */
export async function animeFor(
  req: Pick<StreamRequest, "ids" | "animeIdUnverified" | "context">,
  waitMs = LOOKUP_MS,
): Promise<AnimeIdentity | null> {
  const ref = animeRefOf(req);
  if (!ref) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), waitMs);
  });
  try {
    const entry = await Promise.race([entryOf(ref).catch(() => null), late]);
    return entry && animeIdentity(entry, ref.episode, req.context?.absoluteEpisode ?? null);
  } finally {
    clearTimeout(timer);
  }
}
