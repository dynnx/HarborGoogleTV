import { isCached } from "./cached";
import { rankAndPick } from "./scoring";
import type { DebridSlug, ParsedStream, RankedPicker, Resolution, ScoredStream } from "./types";
import type { Rejection } from "./trust";

export type QualityLimit = "any" | "4K" | "1080p" | "720p" | "480p";
export type SeasonPackChoice = "auto" | "allow" | "episodes" | "hide";

export const QUALITY_LIMITS: QualityLimit[] = ["any", "4K", "1080p", "720p", "480p"];
export const SEASON_PACK_CHOICES: SeasonPackChoice[] = ["auto", "allow", "episodes", "hide"];
/** In GB, 0 is no limit. */
export const SIZE_LIMITS = [0, 2, 5, 10, 15, 20, 30, 50, 80];

export type StreamLimits = {
  minQuality: QualityLimit;
  maxQuality: QualityLimit;
  hideCinema: boolean;
  seasonPacks: SeasonPackChoice;
  maxSizeGb: number;
  preferHdr: boolean;
};

type LimitSettings = {
  streamMinQuality?: QualityLimit;
  streamMaxQuality?: QualityLimit;
  streamHideCinema?: boolean;
  streamSeasonPacks?: SeasonPackChoice;
  streamMaxSizeGb?: number;
  streamPreferHdr?: boolean;
};

export function streamLimitsOf(settings: LimitSettings): StreamLimits {
  return {
    minQuality: settings.streamMinQuality ?? "any",
    maxQuality: settings.streamMaxQuality ?? "any",
    hideCinema: settings.streamHideCinema === true,
    seasonPacks: settings.streamSeasonPacks ?? "auto",
    maxSizeGb: settings.streamMaxSizeGb ?? 0,
    preferHdr: settings.streamPreferHdr !== false,
  };
}

/** Short text that changes whenever a limit does, for the cache of found sources. */
export function streamLimitsKey(limits: StreamLimits | undefined): string {
  return limits ? JSON.stringify(limits) : "off";
}

/** Could a limit be what hides a source? */
export function streamLimitsHide(limits: StreamLimits): boolean {
  return (
    limits.minQuality !== "any" ||
    limits.maxQuality !== "any" ||
    limits.hideCinema ||
    limits.seasonPacks === "hide" ||
    limits.maxSizeGb > 0
  );
}

const RANK: Record<Resolution, number> = { SD: 0, "480p": 1, "720p": 2, "1080p": 3, "4K": 4 };
const CINEMA = new Set(["CAM", "TS", "HDTS", "TC"]);
const GIB = 1024 ** 3;

type Check = { hard?: boolean; reason: string; hides: (s: ParsedStream) => boolean };

function checksOf(limits: StreamLimits, episode: boolean): Check[] {
  const checks: Check[] = [];
  if (limits.hideCinema) {
    checks.push({ hard: true, reason: "limit-cinema", hides: (s) => CINEMA.has(s.source) });
  }
  if (limits.minQuality !== "any") {
    const floor = RANK[limits.minQuality];
    checks.push({ reason: "limit-low-quality", hides: (s) => RANK[s.resolution] < floor });
  }
  if (limits.maxQuality !== "any") {
    const ceiling = RANK[limits.maxQuality];
    checks.push({ reason: "limit-high-quality", hides: (s) => RANK[s.resolution] > ceiling });
  }
  if (limits.maxSizeGb > 0) {
    const most = limits.maxSizeGb * GIB;
    checks.push({
      reason: "limit-too-large",
      // The size of a pack is the whole season's, which says nothing about this episode.
      hides: (s) => s.size != null && s.size > most && !(episode && s.seasonPack),
    });
  }
  if (episode && limits.seasonPacks === "hide") {
    checks.push({ reason: "limit-season-pack", hides: (s) => s.seasonPack });
  }
  return checks;
}

/** Single episodes ahead of packs, among sources that are equally ready and of the same addon rank. */
function episodesFirst(
  streams: ScoredStream[],
  debrids: DebridSlug[],
  byAddon: boolean,
): ScoredStream[] {
  const groups: ScoredStream[][] = [];
  let last = "";
  for (const s of streams) {
    const key = `${isCached(s, debrids)}|${byAddon ? (s.addonPriority ?? "") : ""}`;
    if (groups.length === 0 || key !== last) groups.push([]);
    groups[groups.length - 1].push(s);
    last = key;
  }
  return groups.flatMap((g) => [
    ...g.filter((s) => !s.seasonPack),
    ...g.filter((s) => s.seasonPack),
  ]);
}

/**
 * The limits picked in Settings. A limit that would leave nothing is not applied, so a choice of
 * quality never empties the list. Cinema recordings are the exception: hidden means hidden.
 */
export function applyStreamLimits(
  found: { picker: RankedPicker; rejected: Rejection[] },
  limits: StreamLimits | undefined,
  opts: {
    activeDebrids: DebridSlug[];
    preferAac: boolean;
    respectAddonOrder: boolean;
    byAddon?: boolean;
    episode: boolean;
  },
): { picker: RankedPicker; rejected: Rejection[] } {
  if (!limits) return found;
  let all = found.picker.all;
  const hidden: Rejection[] = [];
  for (const check of checksOf(limits, opts.episode)) {
    const keep = all.filter((s) => !check.hides(s));
    if (keep.length === all.length || (keep.length === 0 && !check.hard)) continue;
    for (const stream of all) if (check.hides(stream)) hidden.push({ stream, reason: check.reason });
    all = keep;
  }
  let reranked = hidden.length > 0;
  if (!limits.preferHdr && all.some((s) => s.hdrFormat)) {
    reranked = true;
    all = all.map((s) => {
      const bonus = s.reasons.find((r) => r.signal === s.hdrFormat)?.delta ?? 0;
      return bonus
        ? {
            ...s,
            score: s.score - bonus,
            reasons: s.reasons.filter((r) => r.signal !== s.hdrFormat),
          }
        : s;
    });
  }
  let picker = reranked
    ? rankAndPick(all, opts.activeDebrids, opts.preferAac, opts.respectAddonOrder)
    : found.picker;
  if (opts.episode && limits.seasonPacks === "episodes" && picker.all.some((s) => s.seasonPack)) {
    const ordered = episodesFirst(
      picker.all,
      opts.activeDebrids,
      opts.respectAddonOrder || opts.byAddon === true,
    );
    const single = picker.primary?.seasonPack
      ? ordered.find((s) => !s.seasonPack && isCached(s, opts.activeDebrids))
      : null;
    picker = { ...picker, all: ordered, primary: single ?? picker.primary };
  }
  return { picker, rejected: hidden.length > 0 ? [...hidden, ...found.rejected] : found.rejected };
}
