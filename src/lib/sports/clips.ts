import { involvesTeam, type FavouriteTeam } from "./favourites";
import { parseEvents } from "./espn-parse";
import type { LeagueDef } from "./espn-types";

/** A highlight or interview ESPN publishes for playing, streamed from ESPN. */
export type SportsClip = {
  id: string;
  headline: string;
  seconds: number;
  image: string;
  url: string;
  published: number;
  /** League tag. */
  league: string;
  /** The game involves a followed team. */
  mine: boolean;
};

type Json = Record<string, unknown>;
const record = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string =>
  typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
const https = (value: unknown): string => (text(value).startsWith("https://") ? text(value) : "");

function permits(rule: Json, key: string, value: string): boolean {
  const values = list(rule[key]).map((entry) => text(entry).toLowerCase());
  if (!values.length || !value) return true;
  const listed = values.includes(value.toLowerCase());
  return text(rule.type) === "blacklist" ? !listed : listed;
}

/** ESPN says where, when and on what each clip may play. One not cleared for this viewer is left out. */
function cleared(video: Json, now: number, region: string): boolean {
  if (video.premium === true || text(video.premium) === "true") return false;
  const time = record(video.timeRestrictions);
  if (Date.parse(text(time.embargoDate)) > now) return false;
  if (Date.parse(text(time.expirationDate)) < now) return false;
  return (
    permits(record(video.geoRestrictions), "countries", region) &&
    permits(record(video.deviceRestrictions), "devices", "desktop")
  );
}

export function parseClip(
  value: unknown,
  league: string,
  opts: { now?: number; region?: string; mine?: boolean } = {},
): SportsClip | null {
  const video = record(value);
  const source = record(record(video.links).source);
  const hls = record(source.HLS);
  const url = https(source.href) || https(record(hls.HD).href) || https(hls.href);
  const id = text(video.id);
  const headline = text(video.headline);
  if (!id || !headline || !url) return null;
  if (!cleared(video, opts.now ?? Date.now(), opts.region ?? "")) return null;
  return {
    id,
    headline,
    seconds: Math.max(0, Math.round(Number(video.duration) || 0)),
    image: https(video.thumbnail),
    url,
    published: Date.parse(text(video.originalPublishDate) || text(video.lastModified)) || 0,
    league,
    mine: opts.mine === true,
  };
}

/** Highlights attached to the games of one scoreboard answer. */
export function clipsFromScoreboard(
  data: unknown,
  def: LeagueDef,
  teams: readonly FavouriteTeam[],
  opts: { now?: number; region?: string } = {},
): SportsClip[] {
  return list(record(data).events).flatMap((event) => {
    const competition = record(list(record(event).competitions)[0]);
    const videos = [
      ...list(competition.highlights),
      ...list(competition.headlines).flatMap((headline) => list(record(headline).video)),
    ];
    if (!videos.length) return [];
    const games = parseEvents([event], def);
    const mine = games.some((game) => teams.some((team) => involvesTeam(game, team)));
    return videos.flatMap((video) => parseClip(video, def.tag, { ...opts, mine }) ?? []);
  });
}

/** "Iraola: Difficult to accept…" is someone talking, not play. */
export function isTalk(clip: SportsClip): boolean {
  const colon = clip.headline.indexOf(": ");
  return (
    colon > 0 &&
    !/highlights/i.test(clip.headline) &&
    clip.headline.slice(0, colon).split(/\s+/).length <= 3
  );
}

/** One sport's full slate must not bury the rest, so leagues take turns. */
function takingTurns(clips: SportsClip[]): SportsClip[] {
  const queues = new Map<string, SportsClip[]>();
  for (const clip of clips) queues.set(clip.league, [...(queues.get(clip.league) ?? []), clip]);
  const out: SportsClip[] = [];
  for (let turn = 0; out.length < clips.length; turn++)
    for (const queue of queues.values()) if (queue[turn]) out.push(queue[turn]);
  return out;
}

export function orderClips(clips: SportsClip[], onlyMine: boolean, limit = 30): SportsClip[] {
  const rest = onlyMine ? [] : takingTurns(clips.filter((clip) => !clip.mine));
  const ordered = [
    ...clips.filter((clip) => clip.mine),
    ...rest.filter((clip) => !isTalk(clip)),
    ...rest.filter(isTalk),
  ];
  const ids = new Set<string>();
  const titles = new Set<string>();
  return ordered
    .filter((clip) => {
      if (ids.has(clip.id) || titles.has(clip.headline)) return false;
      ids.add(clip.id);
      titles.add(clip.headline);
      return true;
    })
    .slice(0, limit);
}

export const clipLength = (seconds: number): string =>
  seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "";
