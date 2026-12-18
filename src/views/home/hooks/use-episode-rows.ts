import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { FollowedEpisode, SavedCandidate } from "@/lib/calendar-library";
import { episodeKey, pickEpisodes, type ShowProgress } from "@/lib/episode-picks";
import { manualWatchedState } from "@/lib/manual-watched";
import { dismissEpisodes, isDismissed, type NewEpisode } from "@/lib/new-episodes";
import { resolveNuvioProfileIndex } from "@/lib/nuvio/nuvio-sync";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";
import { episodeFromVideoId, type LibraryItem } from "@/lib/stremio";
import { useTrakt } from "@/lib/trakt/provider";

const REFRESH_MS = 30 * 60_000;

type Rows = { fresh: NewEpisode[]; freshKeys: string[]; coming: NewEpisode[]; scope: string };

const NONE: Rows = { fresh: [], freshKeys: [], coming: [], scope: "" };
let rows = NONE;
let found: { key: string; episodes: FollowedEpisode[] } | null = null;
const listeners = new Set<() => void>();

function publish(next: Rows): void {
  rows = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** New Releases and Coming Up as they stand. Home loads them; the rows only draw them. */
export function useEpisodeRowsStore(): Rows {
  return useSyncExternalStore(subscribe, () => rows);
}

function progressOf(item: LibraryItem): ShowProgress | undefined {
  const state = item.state;
  const seen = Date.parse(state?.lastWatched ?? "");
  const named = episodeFromVideoId(state?.video_id);
  const season = state?.season ?? named?.season;
  const episode = state?.episode ?? named?.episode;
  if (!Number.isFinite(seen) && episode == null) return undefined;
  return {
    season,
    episode,
    next: item.upNext || item.waitingForAir,
    lastWatched: Number.isFinite(seen) ? seen : Date.parse(item._mtime) || undefined,
  };
}

const card = (ep: FollowedEpisode): NewEpisode => ({
  key: episodeKey(ep),
  seriesId: ep.seriesId,
  seriesName: ep.seriesName,
  season: ep.season,
  episode: ep.episode,
  title: ep.title,
  still: ep.still,
  poster: ep.poster,
  released: ep.at,
});

/** Loads the episodes of followed shows for Home's New Releases and Coming Up rows. */
export function useEpisodeRows(library: LibraryItem[], cwItems: LibraryItem[], enabled: boolean) {
  const { settings } = useSettings();
  const { activeProfile } = useProfiles();
  const { isConnected: includeTrakt } = useTrakt();
  const scope =
    settings.accountProvider === "nuvio"
      ? `nuvio.${resolveNuvioProfileIndex()}`
      : `stremio.${activeProfile?.id ?? "default"}`;
  const noAnime = settings.animeOnlyInAnimeRoom || settings.hideContent.anime;
  const [loaded, setLoaded] = useState(0);
  const [tick, setTick] = useState(0);

  const shows = useMemo(
    () => [...library, ...cwItems].filter((i) => i.type === "series" || i.type === "anime"),
    [library, cwItems],
  );
  const followed = useMemo(() => [...new Set(shows.map((i) => i._id))].sort().join(","), [shows]);
  const key = `${scope}|${followed}|${settings.tmdbKey ? 1 : 0}|${includeTrakt ? 1 : 0}`;
  const input = useRef({ library, cwItems, tmdbKey: settings.tmdbKey, includeTrakt });
  input.current = { library, cwItems, tmdbKey: settings.tmdbKey, includeTrakt };

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    return () => clearInterval(id);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (found && found.key.split("|")[0] !== scope) found = null;
    let stopped = false;
    // Home's own rows go first, and the list of shows settles while the library arrives.
    const timer = setTimeout(
      async () => {
        const { library, cwItems, tmdbKey, includeTrakt } = input.current;
        const watching = cwItems
          .filter((i) => i.type === "series" || i.type === "anime")
          .map<SavedCandidate>((i) => ({
            id: i._id,
            type: "series",
            name: i.name ?? "",
            mtime: Date.parse(i._mtime) || Date.now(),
            temp: false,
          }));
        const { fetchFollowedEpisodes } = await import("@/lib/calendar-library");
        const episodes = await fetchFollowedEpisodes(library, watching, { tmdbKey, includeTrakt });
        if (stopped) return;
        found = { key, episodes };
        setLoaded((n) => n + 1);
      },
      found?.key === key && tick === 0 ? 0 : 1500,
    );
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [enabled, key, scope, tick]);

  useEffect(() => {
    if (!enabled || !found || found.key.split("|")[0] !== scope) return publish(NONE);
    const progress = new Map<string, ShowProgress>();
    for (const item of shows) {
      const at = progressOf(item);
      if (at) progress.set(item._id, at);
    }
    const picked = pickEpisodes(
      noAnime ? found.episodes.filter((ep) => !ep.isAnime) : found.episodes,
      {
        progressOf: (id) => progress.get(id),
        marked: (ep) =>
          isDismissed(episodeKey(ep), scope) ||
          manualWatchedState(ep.seriesId, ep.season, ep.episode),
        now: Date.now(),
      },
    );
    publish({
      fresh: picked.fresh.map(card),
      freshKeys: picked.freshKeys,
      coming: picked.coming.map(card),
      scope,
    });
  }, [enabled, shows, loaded, tick, scope, noAnime]);
}

/** Clears cards from New Releases for good. */
export function dismissReleases(keys: string[]): void {
  dismissEpisodes(keys, rows.scope);
  const gone = new Set(keys);
  publish({
    ...rows,
    fresh: rows.fresh.filter((ep) => !gone.has(ep.key)),
    freshKeys: rows.freshKeys.filter((key) => !gone.has(key)),
  });
}
