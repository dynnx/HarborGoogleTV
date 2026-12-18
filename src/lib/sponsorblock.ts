import { useSyncExternalStore } from "react";
import { safeFetch } from "@/lib/safe-fetch";

/**
 * SponsorBlock (https://sponsor.ajay.app) skipping for YouTube videos that Harbor plays itself
 * (trailers on the native player, and the YouTube player on sports video cards).
 * Segment data is from the SponsorBlock database, licensed CC BY-NC-SA 3.0 by Ajay Ramachandran
 * and contributors. Harbor Plus is a personal, non-commercial app: keep it that way, keep the
 * credit visible in Settings, and do not sell or ship this data inside a paid product.
 * YouTube embeds that Harbor does not control (plain iframes) are NOT skipped.
 */
export const SPONSORBLOCK_API = "https://sponsor.ajay.app/api/skipSegments";
export const SPONSORBLOCK_CATEGORIES = ["sponsor", "selfpromo", "interaction"] as const;

export type SkipSegment = { start: number; end: number };

const KEY = "harbor.sponsorblock.v1";
const listeners = new Set<() => void>();

export function sponsorBlockEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSponsorBlockEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* Private mode: the choice just does not stick. */
  }
  listeners.forEach((listener) => listener());
}

export function useSponsorBlockEnabled(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    sponsorBlockEnabled,
    () => true,
  );
}

async function hashPrefix(videoId: string): Promise<string> {
  const bytes = new TextEncoder().encode(videoId);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 2)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Keep only usable skip ranges, sorted, with overlaps joined. */
export function normaliseSegments(raw: unknown): SkipSegment[] {
  if (!Array.isArray(raw)) return [];
  const out: SkipSegment[] = [];
  for (const item of raw) {
    const entry = item as { segment?: unknown; actionType?: unknown };
    if (entry?.actionType !== undefined && entry.actionType !== "skip") continue;
    const pair = entry?.segment;
    if (!Array.isArray(pair) || pair.length !== 2) continue;
    const [start, end] = pair as [unknown, unknown];
    if (typeof start !== "number" || typeof end !== "number") continue;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 0.5) continue;
    out.push({ start, end });
  }
  out.sort((a, b) => a.start - b.start);
  const joined: SkipSegment[] = [];
  for (const segment of out) {
    const last = joined[joined.length - 1];
    if (last && segment.start <= last.end + 0.2) last.end = Math.max(last.end, segment.end);
    else joined.push({ ...segment });
  }
  return joined;
}

/** The place to jump to when `time` is inside a segment, otherwise null. */
export function skipTarget(segments: SkipSegment[], time: number): number | null {
  for (const segment of segments) {
    if (time >= segment.start && time < segment.end - 0.25) return segment.end;
  }
  return null;
}

const cache = new Map<string, Promise<SkipSegment[]>>();

/**
 * Looks up segments with the privacy-friendly hash-prefix route (the server never sees the exact
 * video id). Any failure, including 404 for "no segments", gives an empty list and the video just
 * plays on.
 */
export function loadSkipSegments(videoId: string, signal?: AbortSignal): Promise<SkipSegment[]> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return Promise.resolve([]);
  let pending = cache.get(videoId);
  if (!pending) {
    pending = (async () => {
      const prefix = await hashPrefix(videoId);
      const params = new URLSearchParams({
        categories: JSON.stringify(SPONSORBLOCK_CATEGORIES),
        actionTypes: JSON.stringify(["skip"]),
      });
      const response = await safeFetch(`${SPONSORBLOCK_API}/${prefix}?${params}`, { signal });
      if (!response.ok) return [];
      const groups = (await response.json()) as { videoID?: string; segments?: unknown }[];
      const mine = groups.find((group) => group.videoID === videoId);
      return normaliseSegments(mine?.segments);
    })().catch(() => []);
    cache.set(videoId, pending);
    while (cache.size > 60) cache.delete(cache.keys().next().value!);
  }
  return pending;
}

/** Skips on a plain <video> element. Returns a cleanup function. */
export function attachSponsorBlockToVideo(video: HTMLVideoElement, videoId: string): () => void {
  if (!sponsorBlockEnabled()) return () => {};
  let segments: SkipSegment[] = [];
  let live = true;
  const controller = new AbortController();
  void loadSkipSegments(videoId, controller.signal).then((found) => {
    if (live) segments = found;
  });
  const onTime = () => {
    if (!segments.length || !sponsorBlockEnabled() || video.seeking) return;
    const target = skipTarget(segments, video.currentTime);
    if (target !== null) video.currentTime = Math.min(target, video.duration || target);
  };
  video.addEventListener("timeupdate", onTime);
  return () => {
    live = false;
    controller.abort();
    video.removeEventListener("timeupdate", onTime);
  };
}

type TimedPlayer = { getCurrentTime(): number; seekTo(seconds: number, allowSeekAhead: boolean): void };

/** Skips in the official YouTube IFrame player (which Harbor drives through its own API). */
export function attachSponsorBlockToYoutubePlayer(
  getPlayer: () => TimedPlayer | undefined,
  videoId: string,
): () => void {
  if (!sponsorBlockEnabled()) return () => {};
  let segments: SkipSegment[] = [];
  let live = true;
  const controller = new AbortController();
  void loadSkipSegments(videoId, controller.signal).then((found) => {
    if (live) segments = found;
  });
  const timer = setInterval(() => {
    if (!segments.length || !sponsorBlockEnabled()) return;
    try {
      const player = getPlayer();
      if (!player) return;
      const target = skipTarget(segments, player.getCurrentTime());
      if (target !== null) player.seekTo(target, true);
    } catch {
      /* The player may not be ready yet. */
    }
  }, 400);
  return () => {
    live = false;
    controller.abort();
    clearInterval(timer);
  };
}
