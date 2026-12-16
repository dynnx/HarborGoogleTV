import { useEffect, useRef } from "react";
import { readActiveStremioAuthKey } from "@/lib/auth";
import { putList, readLists, subscribeLists } from "@/lib/custom-lists";
import { useFavorites, type StoredFavorite } from "@/lib/iptv/favorites";
import { readGroupPrefs, setGroupPrefs, subscribeGroupPrefs } from "@/lib/iptv/group-order";
import { readPlaylists, usePlaylists } from "@/lib/iptv/playlists-store";
import { getCachedPlaylist, subscribePlaylists as subscribeChannels } from "@/lib/iptv/store";
import { clearLocalCw, listLocalCw, saveLocalCw, subscribeLocalCw } from "@/lib/local-cw";
import {
  getMangaReadingPrefs,
  setMangaReadingPrefs,
  subscribeMangaReadingPrefs,
} from "@/lib/manga/reading-prefs";
import { useProfiles } from "@/lib/profiles";
import { readRemotePlayback } from "@/lib/remote/session";
import { saveResumeMs } from "@/lib/resume";
import { useSettings, type Settings } from "@/lib/settings";
import {
  readFollowedEsportsTeams,
  subscribeFollowedEsportsTeams,
  toggleFollowedEsportsTeam,
} from "@/lib/sports/esports-followed-teams";
import {
  leagueOf,
  readFavourites,
  subscribeFavourites,
  writeFavourites,
} from "@/lib/sports/favourites";
import { readLiveAlerts, subscribeLiveAlerts, toggleLiveAlert } from "@/lib/sports/live-alerts";
import { setItemWithRecovery } from "@/lib/storage-recovery";
import { linkDevices, updateLinkDevice } from "@/lib/tv-link/devices";
import { playlistKeys, preparePlaylistKeys } from "@/lib/tv-link/playlist-key";
import { look, readBook, syncAnswer, type SyncBook } from "@/lib/tv-link/sync";
import { syncLines, type SyncStores } from "@/lib/tv-link/sync-lines";
import { refuse, type LinkAnswer, type LinkDevice } from "@/lib/tv-link/types";
import { readLocalEntries, subscribeWatchlist, toggleWatchlist } from "@/lib/watchlist";

const BOOK_KEY = "harbor.tvlink.sync.v1.";
const LOOK_AFTER_MS = 400;

/** Keeps the choices made here in step with paired iPhones. */
export function useLinkSync(open: boolean) {
  const { activeId } = useProfiles();
  const { settings, update } = useSettings();
  const favorites = useFavorites();
  const playlists = usePlaylists();
  const pid = activeId ?? "default";

  // Settings and favorites live in React state, which a sync changes faster than it renders.
  const held = useRef({ settings, favorites: new Map(favorites.items) });
  held.current.settings = settings;
  held.current.favorites = new Map(favorites.items);
  const live = useRef({ update, toggle: favorites.toggle, pid, open });
  live.current = { update, toggle: favorites.toggle, pid, open };

  const sync = useRef<ReturnType<typeof createLinkSync> | null>(null);
  sync.current ??= createLinkSync({
    pid: () => live.current.pid,
    open: () => live.current.open,
    settings: () => held.current.settings,
    update: (patch) => {
      held.current.settings = { ...held.current.settings, ...patch };
      live.current.update(patch);
    },
    favorites: () => held.current.favorites.values(),
    toggleFavorite: (channel) => {
      const next = held.current.favorites;
      if (!next.delete(channel.id))
        next.set(channel.id, {
          id: channel.id,
          name: channel.name,
          logo: channel.logo,
          group: channel.group,
          url: channel.url,
          tvgId: channel.tvgId,
          sourceId: channel.id.split("::")[0],
        });
      live.current.toggle(channel);
    },
  });

  useEffect(() => {
    void preparePlaylistKeys(playlists).then(() => sync.current?.changed());
  }, [playlists]);
  useEffect(() => sync.current?.changed(), [settings, favorites.items, pid, open]);
  useEffect(() => sync.current?.listen(), []);
  return sync.current;
}

type Live = Pick<SyncStores, "update" | "toggleFavorite"> & {
  pid: () => string;
  open: () => boolean;
  settings: () => Settings;
  favorites: () => Iterable<StoredFavorite>;
};

function createLinkSync(live: Live) {
  const lines = syncLines({
    ...live,
    sports: readFavourites,
    saveSports: writeFavourites,
    league: leagueOf,
    esports: readFollowedEsportsTeams,
    toggleEsports: toggleFollowedEsportsTeam,
    twitch: () => readLiveAlerts().followed,
    toggleTwitch: toggleLiveAlert,
    manga: getMangaReadingPrefs,
    saveManga: setMangaReadingPrefs,
    playlists: () => playlistKeys(readPlaylists()),
    channels: (id) => getCachedPlaylist(id)?.channels ?? [],
    groups: readGroupPrefs,
    saveGroups: setGroupPrefs,
    lists: readLists,
    putList,
    watchlist: readLocalEntries,
    setWatchlist: (entry, on) => {
      if (readLocalEntries().some((held) => held.id === entry.id) !== on) toggleWatchlist(entry);
    },
    watching: () => listLocalCw(undefined, live.pid()),
    saveWatching: (entry) => {
      saveLocalCw(entry, live.pid());
      saveResumeMs(
        entry.id,
        entry.positionMs,
        entry.season,
        entry.episode,
        undefined,
        entry.positionMs / entry.durationMs,
        undefined,
        live.pid(),
      );
    },
    clearWatching: (id) => clearLocalCw(id, live.pid()),
    playing: () => readRemotePlayback()?.src?.meta.id ?? null,
  });

  let book: { pid: string; held: SyncBook } | null = null;
  const current = (): SyncBook => {
    const pid = live.pid();
    if (book?.pid !== pid) {
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(BOOK_KEY + pid);
      } catch {
        /* starts over, and adds up again at the next sync */
      }
      book = { pid, held: readBook(raw, Date.now()) };
    }
    return book.held;
  };
  const save = (next: SyncBook): void => {
    setItemWithRecovery(BOOK_KEY + live.pid(), JSON.stringify(next));
  };
  // Nothing is written down for a profile until a phone keeps in sync with it.
  const kept = (): boolean => live.open() && current().lines.length > 0;

  let timer = 0;
  const changed = (): void => {
    if (timer || !kept()) return;
    timer = window.setTimeout(() => {
      timer = 0;
      if (kept() && look(current(), lines, Date.now())) save(current());
    }, LOOK_AFTER_MS);
  };

  return {
    changed,
    listen: () => {
      const stops = [
        subscribeFavourites(changed),
        subscribeFollowedEsportsTeams(changed),
        subscribeLiveAlerts(changed),
        subscribeMangaReadingPrefs(changed),
        subscribeGroupPrefs(changed),
        subscribeChannels(changed),
        subscribeLists(changed),
        subscribeWatchlist(changed),
        subscribeLocalCw(changed),
      ];
      return () => {
        window.clearTimeout(timer);
        timer = 0;
        for (const stop of stops) stop();
      };
    },
    answer: (body: Record<string, unknown>, device: LinkDevice): LinkAnswer => {
      const pid = live.pid();
      // A phone belongs to the profile it was paired with, or else the first it synced with.
      if (device.profile && device.profile !== pid)
        return refuse(409, "profile", "Another profile is open there.");
      const given = syncAnswer(
        { book: current(), lines, save, stremio: readActiveStremioAuthKey() !== null },
        body,
        Date.now(),
      );
      if (given.status === 200 && linkDevices().some(({ id }) => id === device.id))
        updateLinkDevice(device.id, { profile: pid, syncedAt: Date.now() });
      return given;
    },
  };
}
