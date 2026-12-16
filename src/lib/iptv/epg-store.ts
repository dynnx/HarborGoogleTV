import { fetchAndParseXmltv, indexProgramsByChannel } from "./xmltv";
import { loadXmltvInBackground } from "./xmltv-background";
import { readIptvCache, writeIptvCache } from "./persistent-cache";
import { isAndroidTv } from "@/lib/platform";
import type { GuideSource } from "./playlist-sources";
import type { EpgChannelMeta, EpgIndex, EpgKeep, EpgProgram } from "./types";

const TTL_MS = 60 * 60 * 1000;
const DISK_TTL_MS = 12 * 60 * 60 * 1000;
const PROGRESS_PUBLISH_MS = 300;

// A TV stick closes Harbor between sessions, so without this every start fetched
// and read the whole guide again, while the home screen was still being drawn.
const HOUR_MS = 60 * 60 * 1000;
const TV_TTL_MS = 6 * HOUR_MS;
const TV_LEAST_AHEAD_MS = 2 * HOUR_MS;
// The TV guide steps back and ahead 26 hours at most (bp-guide-geometry).
const TV_KEEP_PAST_MS = 6 * HOUR_MS;
const TV_KEEP_AHEAD_MS = 27 * HOUR_MS;

const cache = new Map<string, EpgIndex>();
const inflight = new Map<string, Promise<EpgIndex>>();
// Which addresses a guide in memory was asked from, so adding one asks again.
const askedFrom = new Map<string, string>();
const listeners = new Set<() => void>();

let notifyScheduled = false;
function notify() {
  if (notifyScheduled) return;
  notifyScheduled = true;
  queueMicrotask(() => {
    notifyScheduled = false;
    listeners.forEach((l) => l());
  });
}

export function subscribeEpg(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getCachedEpg(playlistId: string): EpgIndex | null {
  return cache.get(playlistId) ?? null;
}

export function clearEpg(playlistId?: string) {
  if (playlistId) {
    cache.delete(playlistId);
    inflight.delete(playlistId);
    askedFrom.delete(playlistId);
  } else {
    cache.clear();
    askedFrom.clear();
    inflight.clear();
  }
  notify();
}

/**
 * Whether a saved guide still does for a TV. One with nothing in it counts as
 * well: some services publish a guide that ran out days ago, and asking again at
 * every start would bring the same one.
 */
export function tvGuideStillGood(index: EpgIndex, savedAt: number, now = Date.now()): boolean {
  if (now - savedAt >= TV_TTL_MS || savedAt > now) return false;
  if (index.byChannel.size === 0) return true;
  for (const programs of index.byChannel.values()) {
    const last = programs[programs.length - 1];
    if (last && last.endMs > now + TV_LEAST_AHEAD_MS) return true;
  }
  return false;
}

/**
 * Adds another guide's listings to a playlist's own. Where both know a channel
 * the playlist's own stays, unless everything in it is already over.
 */
export function mergeGuides(own: EpgIndex | null, extra: EpgIndex, now = Date.now()): EpgIndex {
  if (!own) return extra;
  const byChannel = new Map(own.byChannel);
  for (const [id, programs] of extra.byChannel) {
    const mine = byChannel.get(id);
    if (mine?.some((program) => program.endMs > now)) continue;
    if (programs.length > 0) byChannel.set(id, programs);
  }
  const channelMeta = new Map([...(extra.channelMeta ?? []), ...(own.channelMeta ?? [])]);
  return { byChannel, channelMeta, fetchedAt: own.fetchedAt };
}

/** Every guide that stands on its own, added in turn. One that fails is left out. */
async function addGuides(
  own: EpgIndex | null,
  guides: GuideSource[],
  load: (guide: GuideSource) => Promise<EpgIndex>,
): Promise<{ index: EpgIndex | null; failure: unknown }> {
  let index = own;
  let failure: unknown = null;
  for (const guide of guides) {
    try {
      index = mergeGuides(index, await load(guide));
    } catch (error) {
      failure = error;
      console.warn("[epg] a guide on its own failed:", error);
    }
  }
  return { index, failure };
}

function epgSignature(urls: string[], guides: GuideSource[]): string {
  const own = urls.join("|");
  return guides.length > 0 ? `${own}||${guides.map((guide) => guide.url).join("|")}` : own;
}

function asError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

async function loadTvEpg(
  playlistId: string,
  urls: string[],
  userAgent: string | undefined,
  guides: GuideSource[],
  force: boolean,
): Promise<EpgIndex> {
  const signature = epgSignature(urls, guides);
  if (!force) {
    const entry = await readIptvCache<EpgIndex>("epg", playlistId);
    if (
      entry?.sourceSignature === signature &&
      entry.value?.byChannel instanceof Map &&
      Date.now() - entry.savedAt <= DISK_TTL_MS
    ) {
      const value = { ...entry.value, fetchedAt: entry.savedAt };
      cache.set(playlistId, value);
      notify();
      if (tvGuideStillGood(value, entry.savedAt)) return value;
    }
  }
  if (urls.length + guides.length === 0) throw new Error("No EPG URL available for this playlist");
  const now = Date.now();
  const keep: EpgKeep = { fromMs: now - TV_KEEP_PAST_MS, toMs: now + TV_KEEP_AHEAD_MS };
  let own: EpgIndex | null = null;
  let failure: unknown = null;
  for (const url of urls) {
    try {
      const index = await loadXmltvInBackground(url, keep, userAgent);
      if (index.byChannel.size > 0) {
        own = index;
        break;
      }
      own ??= index;
    } catch (error) {
      failure = error;
      console.warn(`[epg] fetch failed for ${url}:`, error);
    }
  }
  const added = await addGuides(own, guides, (guide) =>
    loadXmltvInBackground(guide.url, keep, guide.userAgent),
  );
  if (added.index) return saveTvEpg(playlistId, signature, added.index);
  throw asError(failure ?? added.failure);
}

function saveTvEpg(playlistId: string, sourceSignature: string, value: EpgIndex): EpgIndex {
  void writeIptvCache<EpgIndex>("epg", playlistId, {
    sourceSignature,
    savedAt: value.fetchedAt,
    value,
  });
  return value;
}

async function restoreFromDisk(playlistId: string, signature: string) {
  const entry = await readIptvCache<EpgIndex>("epg", playlistId);
  if (!entry) return;
  if (entry.sourceSignature !== signature) return;
  if (Date.now() - entry.savedAt > DISK_TTL_MS) return;
  const value = entry.value;
  if (!value || !(value.byChannel instanceof Map) || value.byChannel.size === 0) return;
  const current = cache.get(playlistId);
  if (current && current.byChannel.size >= value.byChannel.size) return;
  cache.set(playlistId, value);
  notify();
}

export async function loadEpg(params: {
  playlistId: string;
  urls: string[];
  /** Sent to the playlist's own guide address. */
  userAgent?: string;
  /** Guides that stand on their own, added to the playlist's. */
  guides?: GuideSource[];
  force?: boolean;
}): Promise<EpgIndex> {
  const { playlistId, urls, userAgent, guides = [], force } = params;
  const signature = epgSignature(urls, guides);
  const sameAddresses = askedFrom.get(playlistId) === signature;
  const existing = cache.get(playlistId);
  const tv = isAndroidTv();
  if (
    !force &&
    sameAddresses &&
    existing &&
    Date.now() - existing.fetchedAt < (tv ? TV_TTL_MS : TTL_MS)
  ) {
    return existing;
  }
  const pending = inflight.get(playlistId);
  if (pending && sameAddresses && !force) return pending;
  askedFrom.set(playlistId, signature);
  if (tv) {
    const loading: Promise<EpgIndex> = loadTvEpg(
      playlistId,
      urls,
      userAgent,
      guides,
      force ?? false,
    )
      .then((index) => {
        if (inflight.get(playlistId) === loading) {
          cache.set(playlistId, index);
          notify();
        }
        return index;
      })
      .catch((error) => {
        if (inflight.get(playlistId) === loading) askedFrom.delete(playlistId);
        throw error;
      })
      .finally(() => {
        if (inflight.get(playlistId) === loading) inflight.delete(playlistId);
      });
    inflight.set(playlistId, loading);
    return loading;
  }
  let liveByChannel: Map<string, EpgProgram[]> | null = null;
  let lastPublish = 0;
  const onProgress = (delta: EpgProgram[], channelMeta: Map<string, EpgChannelMeta>) => {
    if (delta.length === 0) return;
    if (inflight.get(playlistId) !== promise) return;
    if (!liveByChannel) {
      const prev = cache.get(playlistId);
      liveByChannel = prev ? new Map(prev.byChannel) : new Map<string, EpgProgram[]>();
    }
    const byChannel = liveByChannel;
    const touched = new Set<string>();
    for (const p of delta) {
      let arr = byChannel.get(p.channelTvgId);
      if (!arr) {
        arr = [];
        byChannel.set(p.channelTvgId, arr);
      }
      arr.push(p);
      touched.add(p.channelTvgId);
    }
    for (const id of touched) byChannel.get(id)!.sort((a, b) => a.startMs - b.startMs);
    const now = Date.now();
    if (now - lastPublish < PROGRESS_PUBLISH_MS) return;
    lastPublish = now;
    cache.set(playlistId, { byChannel, channelMeta, fetchedAt: now });
    notify();
  };
  const promise: Promise<EpgIndex> = fetchOwnAndGuides(
    urls,
    userAgent,
    guides,
    onProgress,
    (own) => {
      if (inflight.get(playlistId) !== promise) return;
      cache.set(playlistId, own);
      notify();
    },
  ).then((idx) => {
    if (inflight.get(playlistId) === promise) {
      cache.set(playlistId, idx);
      notify();
    }
    void writeIptvCache<EpgIndex>("epg", playlistId, {
      sourceSignature: signature,
      savedAt: Date.now(),
      value: idx,
    });
    return idx;
  });
  inflight.set(playlistId, promise);
  if (!existing) void restoreFromDisk(playlistId, signature);
  try {
    return await promise;
  } catch (error) {
    if (inflight.get(playlistId) === promise) askedFrom.delete(playlistId);
    throw error;
  } finally {
    if (inflight.get(playlistId) === promise) inflight.delete(playlistId);
  }
}

async function fetchOwnAndGuides(
  urls: string[],
  userAgent: string | undefined,
  guides: GuideSource[],
  onProgress: (programs: EpgProgram[], channelMeta: Map<string, EpgChannelMeta>) => void,
  onOwn: (index: EpgIndex) => void,
): Promise<EpgIndex> {
  let own: EpgIndex | null = null;
  let failure: unknown = null;
  if (urls.length > 0 || guides.length === 0) {
    try {
      own = await doFetchWithFallback(urls, userAgent, onProgress);
    } catch (error) {
      failure = error;
    }
  }
  if (own && guides.length > 0) onOwn(own);
  const added = await addGuides(own, guides, async (guide) => {
    const { programs, channelMeta } = await fetchAndParseXmltv(
      guide.url,
      undefined,
      guide.userAgent,
    );
    return { byChannel: indexProgramsByChannel(programs), channelMeta, fetchedAt: Date.now() };
  });
  if (added.index) return added.index;
  throw asError(failure ?? added.failure);
}

async function doFetchWithFallback(
  urls: string[],
  userAgent: string | undefined,
  onProgress?: (programs: EpgProgram[], channelMeta: Map<string, EpgChannelMeta>) => void,
): Promise<EpgIndex> {
  if (urls.length === 0) throw new Error("No EPG URL available for this playlist");
  let lastErr: unknown = null;
  let lastMeta: Map<string, EpgChannelMeta> | undefined;
  for (const url of urls) {
    try {
      const { programs, channelMeta } = await fetchAndParseXmltv(url, onProgress, userAgent);
      if (channelMeta.size > 0) lastMeta = channelMeta;
      if (programs.length === 0) {
        lastErr = new Error("EPG endpoint returned no programs");
        console.warn(`[epg] empty result from ${url}`);
        continue;
      }
      return {
        byChannel: indexProgramsByChannel(programs),
        channelMeta,
        fetchedAt: Date.now(),
      };
    } catch (e) {
      lastErr = e;
      console.warn(`[epg] fetch failed for ${url}:`, e);
    }
  }
  if (lastMeta && lastMeta.size > 0) {
    return { byChannel: new Map(), channelMeta: lastMeta, fetchedAt: Date.now() };
  }
  throw asError(lastErr);
}
