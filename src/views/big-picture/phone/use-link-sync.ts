import { useEffect, useRef } from "react";
import { useLocalDay } from "@/hooks/use-local-day";
import {
  ADDON_LIST_SAVED,
  installFromUrl,
  type InstalledAddon,
  loadDisabledAddons,
  loadInstalled,
  setAddonEnabled,
  uninstallAddon,
} from "@/lib/addon-store";
import { inInstalledOrder, saveOrderOnDevice } from "@/lib/addons-store/installed-order";
import { readActiveStremioAuthKey } from "@/lib/auth";
import { subscribeTrackerSessions, trackerSessions } from "@/lib/cloud/tracker-sessions";
import { putList, readLists, subscribeLists } from "@/lib/custom-lists";
import { listEBookSources, removeEBookSource, saveEBookOwnServer } from "@/lib/ebook/sources";
import { isFestiveSeason } from "@/lib/festive";
import { useFavorites, type StoredFavorite } from "@/lib/iptv/favorites";
import { readGroupPrefs, setGroupPrefs, subscribeGroupPrefs } from "@/lib/iptv/group-order";
import { newPlaylistId } from "@/lib/iptv/playlist-entry";
import { readPlaylists, usePlaylists, writePlaylists } from "@/lib/iptv/playlists-store";
import { purgePlaylistState } from "@/lib/iptv/source-cleanup";
import { getCachedPlaylist, subscribePlaylists as subscribeChannels } from "@/lib/iptv/store";
import { clearLocalCw, listLocalCw, saveLocalCw, subscribeLocalCw } from "@/lib/local-cw";
import { listMangaSources, removeMangaSource, saveOwnMangaSource } from "@/lib/manga/sources";
import { signInToAudiobookshelf } from "@/lib/own-servers/audiobookshelf";
import { planServers, type SharedServer } from "@/lib/own-servers/link";
import {
  ownServer,
  ownServerFromDraft,
  ownServerId,
  ownServerSecretsMissing,
  removeOwnServer,
  saveOwnServer,
  sharedOwnServers,
  subscribeOwnServers,
  type OwnServer,
} from "@/lib/own-servers/store";
import {
  getMangaReadingPrefs,
  setMangaReadingPrefs,
  subscribeMangaReadingPrefs,
} from "@/lib/manga/reading-prefs";
import {
  rememberedProfilePin,
  rememberProfilePin,
  hashProfilePassword,
} from "@/lib/profile-password";
import { useProfiles, type Profile } from "@/lib/profiles";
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
import { isNuvioProviderActive } from "@/lib/active-profile-id";
import { settingsLine } from "@/lib/cloud/settings-lines";
import { homeLine, readHomeCarry, saveHomeCarry } from "@/lib/cloud/home-layout";
import { look, readBook, syncAnswer, type Json, type SyncBook } from "@/lib/tv-link/sync";
import { syncLines, type SyncStores } from "@/lib/tv-link/sync-lines";
import { extensionLine } from "@/lib/tv-link/extension-lines";
import { createExtensionStore } from "@/lib/tv-link/extension-store";
import { createThemeHost } from "@/lib/tv-link/theme-host";
import { LinkVault } from "@/lib/tv-link/vault";
import { addonKey, vaultLines, type SealedAddon } from "@/lib/tv-link/vault-lines";
import { answer, refuse, type LinkAnswer, type LinkDevice } from "@/lib/tv-link/types";
import { readLocalEntries, subscribeWatchlist, toggleWatchlist } from "@/lib/watchlist";

const BOOK_KEY = "harbor.tvlink.sync.v1.";
const VAULT_BOOK_KEY = "harbor.tvlink.vault.v1.";
const LOOK_AFTER_MS = 400;
const PROFILE_SETTLES_MS = 1500;
const THEME_PAINTS_MS = 1200;
const ADDON_TRY_AGAIN_MS = 600_000;
// Stremio's own addons come with every app and are never someone's choice to pass on.
const BUILT_IN_ADDONS = new Set([
  "com.linvo.cinemeta",
  "org.stremio.local",
  "org.stremio.opensubtitlesv3",
]);
const BUILT_IN_HOSTS = ["v3-cinemeta.strem.io", "opensubtitles-v3.strem.io", "127.0.0.1:11470"];
const builtInUrl = (url: string): boolean => BUILT_IN_HOSTS.some((host) => url.includes(host));
const builtIn = (addon: InstalledAddon): boolean =>
  BUILT_IN_ADDONS.has(addon.id) || builtInUrl(addon.transportUrl);
/** One addon under two spellings of its address, as the iPhone tells them apart too. */
const sameAddress = (url: string): string =>
  url
    .toLowerCase()
    .replace(/^stremio:\/\//, "https://")
    .replace(/\/manifest\.json$/, "")
    .replace(/\/+$/, "");
const findInstalled = (key: string, url?: string): InstalledAddon | undefined => {
  const installed = loadInstalled();
  const address = url === undefined ? null : sameAddress(url);
  return (
    installed.find((addon) => addonKey(addon.transportUrl) === key) ??
    (address === null
      ? undefined
      : installed.find((addon) => sameAddress(addon.transportUrl) === address))
  );
};

/** Keeps the choices made here in step with paired iPhones, and with GitHub. Once in the app. */
export function useLinkSync(open: boolean) {
  const { activeId, activeProfile, updateProfile } = useProfiles();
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
  const live = useRef({
    update,
    toggle: favorites.toggle,
    removeForSource: favorites.removeForSource,
    pid,
    open,
    profile: activeProfile,
    updateProfile,
  });
  live.current = {
    update,
    toggle: favorites.toggle,
    removeForSource: favorites.removeForSource,
    pid,
    open,
    profile: activeProfile,
    updateProfile,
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
    profile: () => live.current.profile,
    updateProfile: (id, patch) => live.current.updateProfile(id, patch),
  });

  useEffect(() => {
    void preparePlaylistKeys(playlists).then(() => sync.current?.changed());
  }, [playlists]);
  useEffect(
    () => sync.current?.changed(),
    [
      settings,
      favorites.items,
      pid,
      open,
      activeProfile?.passwordHash,
      activeProfile?.shareStremioWith,
    ],
  );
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

export type LinkSync = ReturnType<typeof createLinkSync>;

type Live = Pick<SyncStores, "update" | "toggleFavorite"> & {
  pid: () => string;
  open: () => boolean;
  settled: () => boolean;
  removeFavorites: (sourceId: string) => void;
  settings: () => Settings;
  favorites: () => Iterable<StoredFavorite>;
  profile: () => Profile | null;
  updateProfile: (id: string, patch: Pick<Profile, "passwordHash">) => void;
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

  const lines = [...ownLines, ...themes.lines, settingsLine(live.settings, live.update)];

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
  const addons = createAddonPlacer(live, () => changed());
  const extensions = createExtensionStore(live.pid, () => changed());
  // How Home is arranged, the same on every Harbor; addon rows ride along, so it travels sealed.
  const homeRows = homeLine({
    settings: live.settings,
    update: live.update,
    addons: () => (isNuvioProviderActive() ? null : loadInstalled()),
    carry: () => readHomeCarry(live.pid()),
    saveCarry: (carry) => saveHomeCarry(live.pid(), carry),
  });
  const sealedLines = vaultLines({
    addons: addons.read,
    placeAddons: addons.place,
    sessions: trackerSessions(live.pid, () => Boolean(live.profile()?.shareStremioWith)),
    pin: () => {
      const profile = live.profile();
      if (!profile || profile.id !== live.pid() || profile.id.startsWith("nuvio-"))
        return undefined;
      return profile.passwordHash ? (rememberedProfilePin(profile.id) ?? undefined) : null;
    },
    setPin: (pin) => void placePin(live, pin),
    servers: sharedOwnServers,
    serversAway: ownServerSecretsMissing,
    placeServers: createServerPlacer(() => changed()),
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
  }).concat(homeRows, extensionLine(extensions));
  const vault = new LinkVault();

  // Nothing is written down for a profile until a phone keeps in sync with it.
  const steady = (): boolean => live.open() && live.settled();
  let timer = 0;
  const watchers = new Set<() => void>();
  const tell = (): void => watchers.forEach((notify) => notify());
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
        if (book.lines.length === 0 || !look(book, table, Date.now())) continue;
        held.save(book);
        tell();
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
    /** The same book, for keeping it on GitHub as well. */
    cloud: {
      pid: live.pid,
      // With Nuvio the profiles on screen are its own, not the ones in the sync file.
      steady: () => steady() && !isNuvioProviderActive(),
      lines,
      book: shelf.book,
      save: shelf.save,
      // Keys and sign-ins, kept on GitHub only inside a box locked with the sync passphrase.
      sealed: {
        ready: () => secretsReady && !live.profile()?.kid,
        lines: sealedLines,
        book: vaultShelf.book,
        save: vaultShelf.save,
      },
      subscribe: (notify: () => void) => {
        watchers.add(notify);
        return () => void watchers.delete(notify);
      },
    },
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
        subscribeTrackerSessions(changed),
        subscribeOwnServers(changed),
        extensions.listen(),
        (() => {
          window.addEventListener(ADDON_LIST_SAVED, changed);
          return () => window.removeEventListener(ADDON_LIST_SAVED, changed);
        })(),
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
            save: (book) => {
              shelf.save(book);
              tell();
            },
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
        const closed =
          refused(device) ?? (live.pid() === pid && secretsReady ? null : refuse(503, "busy"));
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

/** Sets the PIN another device has for this profile; each app keeps only its own hash of it. */
async function placePin(live: Live, pin: string | null): Promise<void> {
  const profile = live.profile();
  if (!profile || profile.id !== live.pid() || profile.id.startsWith("nuvio-")) return;
  if (pin === null) {
    if (!profile.passwordHash) return;
    rememberProfilePin(profile.id, null);
    live.updateProfile(profile.id, { passwordHash: null });
    return;
  }
  if (profile.passwordHash && rememberedProfilePin(profile.id) === pin) return;
  const hash = await hashProfilePassword(pin);
  if (live.profile()?.id !== profile.id) return;
  rememberProfilePin(profile.id, pin);
  live.updateProfile(profile.id, { passwordHash: hash });
}

/** Builds the server another device has, signing in to it here when it gave a password. */
async function serverFrom(
  shared: SharedServer,
  id: string | undefined,
): Promise<{ server: OwnServer; secret: string | null; addressKey?: string }> {
  const { kind, name, address, username, password, key, usesKey } = shared;
  if (kind === "opds") {
    // The feed address can hold the reader's key, which is kept with the secrets.
    const auth = username ? "password" : "none";
    return ownServerFromDraft({ kind, name, address, auth, username, secret: password }, id);
  }
  const base = { kind, name, baseUrl: address };
  if (kind === "audiobookshelf" && !usesKey && !key) {
    const secret = await signInToAudiobookshelf(address, username, password);
    return {
      server: { ...base, id: id ?? ownServerId(kind, address, username), auth: "key" },
      secret,
    };
  }
  // A Kavita password is swapped for a key once, and that key is what another device sends.
  if (usesKey || key)
    return { server: { ...base, id: id ?? ownServerId(kind, address), auth: "key" }, secret: key };
  return {
    server: { ...base, id: id ?? ownServerId(kind, address, username), auth: "password", username },
    secret: password,
  };
}

/**
 * Adds, changes and removes own servers as another device has them. A sign-in takes a fetch, so
 * changes wait their turn. A new library server goes in both the Manga and the eBook list, the way
 * one added here by hand does.
 */
function createServerPlacer(changed: () => void) {
  const queue: Record<string, Json>[] = [];
  let placing = false;
  const placeOne = async (changes: Record<string, Json>): Promise<void> => {
    const plan = planServers(changes, sharedOwnServers());
    for (const id of plan.remove) {
      if (listMangaSources().some((source) => source.id === id)) await removeMangaSource(id);
      if (listEBookSources().some((source) => source.id === id)) removeEBookSource(id);
      removeOwnServer(id);
    }
    for (const { shared, id } of plan.save) {
      let built: Awaited<ReturnType<typeof serverFrom>>;
      try {
        built = await serverFrom(shared, id);
      } catch {
        // Unreachable or refused here; it is left as it is until it changes again.
        continue;
      }
      const known = !!ownServer(built.server.id);
      const { username, password, key, usesKey } = shared;
      saveOwnServer(built.server, built.secret, built.addressKey, {
        username,
        password,
        key,
        usesKey,
      });
      if (built.server.kind === "audiobookshelf") continue;
      if (!known || listMangaSources().some((source) => source.id === built.server.id))
        saveOwnMangaSource(built.server);
      if (!known || listEBookSources().some((source) => source.id === built.server.id))
        saveEBookOwnServer(built.server);
    }
  };
  const drain = async (): Promise<void> => {
    placing = true;
    try {
      for (let next = queue.shift(); next; next = queue.shift()) await placeOne(next);
    } finally {
      placing = false;
      changed();
    }
  };
  return (changes: Record<string, Json>): void => {
    queue.push(changes);
    if (!placing) void drain();
  };
}

/**
 * Installs, removes, orders and turns off addons as another device has them. Installing takes a
 * fetch, so changes wait their turn; one that fails is tried again after a while.
 */
function createAddonPlacer(live: Live, changed: () => void) {
  const queue: Record<string, Json>[] = [];
  const failed = new Map<string, number>();
  let placing = false;

  const read = (): SealedAddon[] | null => {
    if (isNuvioProviderActive()) return null;
    const disabled = loadDisabledAddons();
    return inInstalledOrder(loadInstalled())
      .filter((addon) => !builtIn(addon))
      .map((addon) => ({ url: addon.transportUrl, off: disabled.has(addon.transportUrl) }));
  };

  const placeOne = async (changes: Record<string, Json>): Promise<void> => {
    const pid = live.pid();
    const still = () => live.pid() === pid && !isNuvioProviderActive();
    if (!still()) return;
    const touched = new Set<string>();
    const wanted: { url: string; n: number; off: boolean }[] = [];
    for (const [key, value] of Object.entries(changes)) {
      const sent = value && typeof value === "object" && !Array.isArray(value) ? value.url : null;
      const held = findInstalled(key, typeof sent === "string" ? sent : undefined);
      if (value === null) {
        if (!held || builtIn(held)) continue;
        await uninstallAddon(held.id, held.transportUrl).catch(() => undefined);
        if (!still()) return;
        touched.add(held.id);
        continue;
      }
      if (typeof value !== "object" || Array.isArray(value)) continue;
      const { url, n, off } = value;
      if (typeof url !== "string" || addonKey(url) !== key || !/^https?:\/\//i.test(url)) continue;
      if (builtInUrl(url)) continue;
      const place = { n: typeof n === "number" && n >= 0 ? n : Infinity, off: off === true };
      // Placed under the address this device already has it by.
      if (held) {
        wanted.push({ url: held.transportUrl, ...place });
        continue;
      }
      wanted.push({ url, ...place });
      try {
        // Beside one of the same kind set up differently, never in its place: that one is
        // synced under its own address.
        const { addon } = await installFromUrl(url, { newInstance: true });
        if (addon.transportUrl !== url) wanted[wanted.length - 1].url = addon.transportUrl;
        touched.add(addon.manifest.id);
        failed.delete(key);
      } catch {
        failed.set(key, Date.now());
      }
      if (!still()) return;
    }
    const urls = loadInstalled().map((addon) => addon.transportUrl);
    const present = wanted.filter(({ url }) => urls.includes(url)).sort((a, b) => a.n - b.n);
    if (present.length > 0) {
      // Places count among the addons that are passed on; the built-in ones keep their slots.
      const placed = new Set(present.map(({ url }) => url));
      const current = inInstalledOrder(loadInstalled());
      const before = current.map((addon) => addon.transportUrl);
      const slots = current.flatMap((addon, i) => (builtIn(addon) ? [] : [i]));
      const shared = slots.map((i) => before[i]).filter((url) => !placed.has(url));
      for (const { url, n } of present) shared.splice(Math.min(n, shared.length), 0, url);
      const order = before.slice();
      slots.forEach((slot, i) => (order[slot] = shared[i]));
      if (order.some((url, i) => url !== before[i])) saveOrderOnDevice(order);
      const disabled = loadDisabledAddons();
      for (const { url, off } of present) if (disabled.has(url) !== off) setAddonEnabled(url, !off);
    }
    for (const id of touched) {
      const installed = loadInstalled().some((addon) => addon.id === id);
      window.dispatchEvent(new CustomEvent("harbor:addons-changed", { detail: { id, installed } }));
    }
    if (present.length > 0 && touched.size === 0)
      window.dispatchEvent(new Event("harbor:addons-changed"));
  };

  const drain = async (): Promise<void> => {
    placing = true;
    try {
      for (let next = queue.shift(); next; next = queue.shift()) await placeOne(next);
    } finally {
      placing = false;
      changed();
    }
  };

  return {
    read,
    place: (changes: Record<string, Json>): void => {
      // Every look offers the missing ones again; asking a dead address each time would never end.
      const now = Date.now();
      const due = Object.entries(changes).filter(
        ([key, value]) => value === null || now - (failed.get(key) ?? 0) >= ADDON_TRY_AGAIN_MS,
      );
      if (due.length === 0) return;
      queue.push(Object.fromEntries(due));
      if (!placing) void drain();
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
