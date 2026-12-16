import { useEffect, useRef } from "react";
import { useLocalDay } from "@/hooks/use-local-day";
import { readActiveStremioAuthKey } from "@/lib/auth";
import { putList, readLists, subscribeLists } from "@/lib/custom-lists";
import { isFestiveSeason } from "@/lib/festive";
import { useFavorites, type StoredFavorite } from "@/lib/iptv/favorites";
import { readGroupPrefs, setGroupPrefs, subscribeGroupPrefs } from "@/lib/iptv/group-order";
import { newPlaylistId } from "@/lib/iptv/playlist-entry";
import { readPlaylists, usePlaylists, writePlaylists } from "@/lib/iptv/playlists-store";
import { purgePlaylistState } from "@/lib/iptv/source-cleanup";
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
import { getSecret, setSecret, subscribeSecretsSettled } from "@/lib/secret-store";
import { setItemWithRecovery } from "@/lib/storage-recovery";
import { linkDevices, updateLinkDevice } from "@/lib/tv-link/devices";
import { playlistKeys, preparePlaylistKeys } from "@/lib/tv-link/playlist-key";
import { look, readBook, syncAnswer, type SyncBook } from "@/lib/tv-link/sync";
import { syncLines, type SyncStores } from "@/lib/tv-link/sync-lines";
import { createThemeHost } from "@/lib/tv-link/theme-host";
import { LinkVault } from "@/lib/tv-link/vault";
import { vaultLines } from "@/lib/tv-link/vault-lines";
import { answer, refuse, type LinkAnswer, type LinkDevice } from "@/lib/tv-link/types";
import { readLocalEntries, subscribeWatchlist, toggleWatchlist } from "@/lib/watchlist";

const BOOK_KEY = "harbor.tvlink.sync.v1.";
const VAULT_BOOK_KEY = "harbor.tvlink.vault.v1.";
const LOOK_AFTER_MS = 400;
const PROFILE_SETTLES_MS = 1500;
const THEME_PAINTS_MS = 1200;

/** Keeps the choices made here in step with paired iPhones. */
export function useLinkSync(open: boolean) {
  const { activeId } = useProfiles();
  const { settings, update } = useSettings();
  const favorites = useFavorites();
  const playlists = usePlaylists();
  const today = useLocalDay(settings.festivePalette);
  const festive = settings.festivePalette && isFestiveSeason(today);
  const pid = activeId ?? "default";

  // Settings and favorites live in React state, which a sync changes faster than it renders.
  const held = useRef({ settings, favorites: new Map(favorites.items) });
  held.current.settings = settings;
  held.current.favorites = new Map(favorites.items);
  // A profile's settings arrive a moment after the profile itself. Looking in between would
  // take the last profile's choices for this one's.
  const since = useRef({ pid, at: Date.now() });
  if (since.current.pid !== pid) since.current = { pid, at: Date.now() };
  const live = useRef({ update, toggle: favorites.toggle, removeForSource: favorites.removeForSource, pid, open });
  live.current = {
    update,
    toggle: favorites.toggle,
    removeForSource: favorites.removeForSource,
    pid,
    open,
  };

  const sync = useRef<ReturnType<typeof createLinkSync> | null>(null);
  sync.current ??= createLinkSync({
    pid: () => live.current.pid,
    open: () => live.current.open,
    settled: () => Date.now() - since.current.at > PROFILE_SETTLES_MS,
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
    removeFavorites: (sourceId) => live.current.removeForSource(sourceId),
  });

  useEffect(() => {
    void preparePlaylistKeys(playlists).then(() => sync.current?.changed());
  }, [playlists]);
  useEffect(() => sync.current?.changed(), [settings, favorites.items, pid, open]);
  useEffect(() => sync.current?.themes.prepare(), [settings.theme]);
  useEffect(() => {
    // The theme's own CSS is put in after the colours are.
    const id = window.setTimeout(() => {
      sync.current?.themes.note(held.current.settings, festive);
      sync.current?.changed();
    }, THEME_PAINTS_MS);
    return () => window.clearTimeout(id);
  }, [settings.theme, festive]);
  useEffect(() => {
    const id = window.setTimeout(() => sync.current?.changed(), PROFILE_SETTLES_MS + 100);
    return () => window.clearTimeout(id);
  }, [pid]);
  useEffect(() => sync.current?.listen(), []);
  return sync.current;
}

type Live = Pick<SyncStores, "update" | "toggleFavorite"> & {
  pid: () => string;
  open: () => boolean;
  settled: () => boolean;
  removeFavorites: (sourceId: string) => void;
  settings: () => Settings;
  favorites: () => Iterable<StoredFavorite>;
};

function createLinkSync(live: Live) {
  const themes = createThemeHost({
    settings: live.settings,
    update: live.update,
    changed: () => changed(),
  });
  const ownLines = syncLines({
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

  const lines = [...ownLines, ...themes.lines];

  const shelf = bookShelf(
    live.pid,
    (pid) => {
      try {
        return localStorage.getItem(BOOK_KEY + pid);
      } catch {
        return null;
      }
    },
    (pid, text) => void setItemWithRecovery(BOOK_KEY + pid, text),
  );
  // Holds no login, only what tells whether one has changed. Still nobody else's business.
  const vaultShelf = bookShelf(
    live.pid,
    (pid) => getSecret(VAULT_BOOK_KEY + pid),
    (pid, text) => setSecret(VAULT_BOOK_KEY + pid, text),
  );

  let secretsReady = false;
  const sealedLines = vaultLines({
    ready: () => secretsReady,
    settings: live.settings,
    update: live.update,
    playlists: readPlaylists,
    playlistKeys: () => playlistKeys(readPlaylists()),
    addPlaylist: (build) => {
      const list = build(newPlaylistId());
      const lists = readPlaylists();
      const known = lists.some(({ id }) => id === list.id);
      writePlaylists(
        known ? lists.map((held) => (held.id === list.id ? list : held)) : [...lists, list],
      );
      if (!known && !live.settings().showPlaylistsTab) live.update({ showPlaylistsTab: true });
    },
    removePlaylist: (id) => {
      writePlaylists(readPlaylists().filter((list) => list.id !== id));
      purgePlaylistState(id, live.removeFavorites);
    },
  });
  const vault = new LinkVault();

  // Nothing is written down for a profile until a phone keeps in sync with it.
  const steady = (): boolean => live.open() && live.settled();
  let timer = 0;
  const changed = (): void => {
    if (timer || !steady()) return;
    timer = window.setTimeout(() => {
      timer = 0;
      if (!steady()) return;
      for (const [held, table] of [
        [shelf, lines],
        [vaultShelf, sealedLines],
      ] as const) {
        const book = held.book();
        if (book.lines.length > 0 && look(book, table, Date.now())) held.save(book);
      }
    }, LOOK_AFTER_MS);
  };

  const refused = (device: LinkDevice): LinkAnswer | null => {
    // A phone belongs to the profile it was paired with, or else the first it synced with.
    if (device.profile && device.profile !== live.pid())
      return refuse(409, "profile", "Another profile is open there.");
    return live.settled() ? null : refuse(503, "busy");
  };
  const noteSynced = (device: LinkDevice, given: LinkAnswer): LinkAnswer => {
    if (given.status === 200 && linkDevices().some(({ id }) => id === device.id))
      updateLinkDevice(device.id, { profile: live.pid(), syncedAt: Date.now() });
    return given;
  };

  return {
    changed,
    themes,
    listen: () => {
      let settling = 0;
      const stops = [
        ...themes.listen(),
        // Settings take the stored keys up a render after they have been read.
        subscribeSecretsSettled(() => {
          settling = window.setTimeout(() => {
            secretsReady = true;
            changed();
          }, PROFILE_SETTLES_MS);
        }),
        () => window.clearTimeout(settling),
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
    answer: (body: Record<string, unknown>, device: LinkDevice): LinkAnswer =>
      refused(device) ??
      noteSynced(
        device,
        syncAnswer(
          {
            book: shelf.book(),
            lines,
            save: shelf.save,
            stremio: readActiveStremioAuthKey() !== null,
          },
          body,
          Date.now(),
        ),
      ),
    vault: {
      offer: (device: LinkDevice) => vault.offer(device.id),
      answer: async (
        body: Record<string, unknown>,
        device: LinkDevice,
        token: string,
      ): Promise<LinkAnswer> => {
        const pid = live.pid();
        const opened = await vault.take(device.id, device.key ?? "", token, body);
        if (!opened) return refuse(403, "sealed");
        await preparePlaylistKeys(readPlaylists());
        // Opening it takes a moment, in which someone may have switched profile.
        const closed = refused(device) ?? (live.pid() === pid && secretsReady ? null : refuse(503, "busy"));
        if (closed) return closed;
        let inside: Record<string, unknown>;
        try {
          inside = JSON.parse(opened.text) as Record<string, unknown>;
        } catch {
          return refuse(400, "bad-json");
        }
        const current = linkDevices().find(({ id }) => id === device.id);
        if (!current) return refuse(401, "pair");
        const given = syncAnswer(
          {
            book: vaultShelf.book(),
            lines: sealedLines,
            save: vaultShelf.save,
            stremio: false,
            secret: true,
            first: current.met !== true,
            gives: current.gives === true,
          },
          inside,
          Date.now(),
        );
        if (given.status !== 200) return given;
        if (!current.met) updateLinkDevice(device.id, { met: true });
        return answer(await opened.box.seal("answer", JSON.stringify(given.body)));
      },
    },
  };
}

/** One book for each profile, kept in memory for the open one. */
function bookShelf(
  pid: () => string,
  read: (pid: string) => string | null,
  write: (pid: string, text: string) => void,
) {
  let held: { pid: string; book: SyncBook } | null = null;
  return {
    book: (): SyncBook => {
      if (held?.pid !== pid()) held = { pid: pid(), book: readBook(read(pid()), Date.now()) };
      return held.book;
    },
    save: (book: SyncBook): void => write(pid(), JSON.stringify(book)),
  };
}
