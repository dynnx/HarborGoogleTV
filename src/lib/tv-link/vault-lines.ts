import { materializePlaylistEntry, type PlaylistFormValue } from "@/lib/iptv/playlist-entry";
import type { StoredPlaylist } from "@/lib/iptv/playlists-store";
import { SERVER_PREFIX, serverValues, type HeldServer } from "@/lib/own-servers/link";
import type { Settings } from "@/lib/settings";
import { SECRET_NESTED_PATHS, SECRET_SETTING_KEYS } from "@/lib/settings/secret-fields";
import { canonical, type Json, type SyncLine } from "./sync";
import { cleanText } from "./types";

/** The stores behind the sealed half of the link. */
export type VaultStores = {
  /** False until the secret store has been read, when a missing key would look removed. */
  ready: () => boolean;
  settings: () => Settings;
  update: (patch: Partial<Settings>) => void;
  playlists: () => StoredPlaylist[];
  /** Keys of the channel lists by their id here; null until worked out. */
  playlistKeys: () => Map<string, string> | null;
  addPlaylist: (build: (id: string) => StoredPlaylist) => void;
  removePlaylist: (id: string) => void;
  /** This profile's addons in their order; null while they can't be told, such as with Nuvio. */
  addons: () => SealedAddon[] | null;
  /** Installs, removes, orders and turns off addons as another device has them. */
  placeAddons: (changes: Record<string, Json>) => void;
  /** Sign-ins to trackers and to Stremio, in the shapes every Harbor shares. */
  sessions: Record<SessionName, { get: () => Json; set: (value: Json) => void }>;
  /** This profile's PIN as typed; undefined when it has one that was never kept as typed. */
  pin: () => string | null | undefined;
  setPin: (pin: string | null) => void;
  /** Own library and audiobook servers with how each signs in. */
  servers: () => HeldServer[];
  /** True while a server's sign-in can't be read, when a missing one would look removed. */
  serversAway: () => boolean;
  /** Adds, changes and removes own servers as another device has them. */
  placeServers: (changes: Record<string, Json>) => void;
};

export type SealedAddon = { url: string; off: boolean };
export type SessionName = "trakt" | "simkl" | "anilist" | "mal" | "stremio";

export const ADDON_PREFIX = "key|addon|";

/**
 * An addon's address can hold a key, so its name in the file is a digest of it: two 32-bit
 * FNV-style hashes over the UTF-16 code units, the same in every Harbor.
 */
export function addonKey(url: string): string {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < url.length; i++) {
    const c = url.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619) >>> 0;
    b = Math.imul(b ^ c, 2246822507) >>> 0;
  }
  return ADDON_PREFIX + a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/** Shared name of a key, and the setting it is kept in here. To share another, add a line. */
const KEYS = {
  "key|tmdb": "tmdbKey",
  "key|debrid|realdebrid": "rdKey",
  "key|debrid|torbox": "tbKey",
  "key|debrid|alldebrid": "adKey",
  "key|debrid|premiumize": "pmKey",
  "key|debrid|debridlink": "dlKey",
  "key|omdb": "omdbKey",
  "key|rpdb": "rpdbKey",
  "key|mdblist": "mdblistKey",
  "key|fanart": "fanartKey",
  "key|wyzie": "wyzieApiKey",
  "key|theintrodb": "theIntroDbKey",
} as const;

/** The other keys kept with the settings, which only Harbors made from this code know. */
const OWN_KEYS = SECRET_SETTING_KEYS.filter(
  (name) => !(Object.values(KEYS) as string[]).includes(name),
);
const OWN_PREFIX = "key|ts|";

/** Enough to see a change by. The value itself is only read while a box is being sealed. */
function stamp(value: Json): string {
  const text = canonical(value);
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b ^ text.charCodeAt(i), 2246822507);
  }
  return `${text.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`;
}

/** Keeps the values out of the book: it only ever holds their stamps. */
function sealedLine(
  key: string,
  values: () => Record<string, Json> | null,
  write: SyncLine["write"],
  away?: SyncLine["away"],
): SyncLine {
  return {
    key,
    away,
    read: () => {
      const held = values();
      if (!held) return null;
      return Object.fromEntries(Object.entries(held).map(([name, v]) => [name, stamp(v)]));
    },
    load: (name) => values()?.[name],
    write,
  };
}

const webAddress = (value: Json | undefined): string => {
  const text = cleanText(value, 2000);
  if (!text) return "";
  try {
    return /^https?:$/.test(new URL(text).protocol) ? text : "";
  } catch {
    return "";
  }
};

function playlistValue(list: StoredPlaylist): Json {
  if (list.kind === "xtream" && list.xtream)
    return { kind: "xtream", name: list.name, ...list.xtream };
  return { kind: "m3u", name: list.name, url: list.url, epg: list.epgUrl ?? "" };
}

function playlistForm(value: Json): PlaylistFormValue | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const name = cleanText(value.name, 120);
  if (!name) return null;
  const empty = { server: "", username: "", password: "" };
  if (value.kind === "xtream") {
    const server = webAddress(value.server);
    const username = cleanText(value.username, 300);
    const password = cleanText(value.password, 300);
    if (!server || !username || !password) return null;
    return { name, kind: "xtream", url: "", epgUrl: "", xtream: { server, username, password } };
  }
  const url = webAddress(value.url);
  if (value.kind !== "m3u" || !url) return null;
  return { name, kind: "m3u", url, epgUrl: webAddress(value.epg), xtream: empty };
}

const record = (value: Json | undefined): Record<string, Json> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value : null;

const keyText = (value: Json): value is string =>
  typeof value === "string" && /^[\x21-\x7e]{1,2000}$/.test(value);

/** A setting kept by its dotted path, such as webhooks.discordUrl. */
function readPath(settings: Settings, path: string): unknown {
  return path.split(".").reduce<unknown>((at, part) => (record(at as Json) ?? {})[part], settings);
}

function patchPath(settings: Settings, path: string, value: string): Partial<Settings> {
  const [top, inner] = path.split(".") as [keyof Settings, string | undefined];
  if (!inner) return { [top]: value };
  return { [top]: { ...(settings[top] as object), [inner]: value } } as Partial<Settings>;
}

export function vaultLines(stores: VaultStores): SyncLine[] {
  const sealed = (
    key: string,
    values: () => Record<string, Json> | null,
    write: SyncLine["write"],
    away?: SyncLine["away"],
  ) => sealedLine(key, () => (stores.ready() ? values() : null), write, away);
  // A sign-out or a refresh that failed on one device never signs the others out; the newest
  // sign-in arrives when any device refreshes it.
  const session = (name: SessionName) =>
    sealed(
      `key|${name}`,
      () => {
        const value = stores.sessions[name].get();
        return value === null ? {} : { [`key|${name}`]: value };
      },
      (changes) => {
        const value = record(changes[`key|${name}`]);
        if (value) stores.sessions[name].set(value);
      },
      () => true,
    );
  const ownPaths = [...OWN_KEYS, ...SECRET_NESTED_PATHS];
  const keyed = () => {
    const keys = stores.playlistKeys();
    if (!keys) return null;
    const out: Record<string, Json> = {};
    for (const list of stores.playlists()) {
      const key = keys.get(list.id);
      if (key && list.kind !== "epg") out[`live.list|${key}`] = playlistValue(list);
    }
    return out;
  };
  return [
    sealed("live.list|", keyed, (changes) => {
      const keys = stores.playlistKeys();
      if (!keys) return;
      for (const [key, value] of Object.entries(changes)) {
        const held = [...keys].flatMap(([id, own]) => (`live.list|${own}` === key ? [id] : []));
        if (value === null) {
          for (const id of held) stores.removePlaylist(id);
          continue;
        }
        const form = playlistForm(value);
        if (!form) continue;
        // A new password or name on the same list: the list keeps its id, and so its favorites.
        for (const id of held) stores.addPlaylist(() => materializePlaylistEntry(id, form));
        if (held.length === 0) stores.addPlaylist((id) => materializePlaylistEntry(id, form));
      }
    }),
    ...Object.entries(KEYS).map(([key, name]) =>
      sealed(
        key,
        () => {
          const value = stores.settings()[name];
          return value ? { [key]: value } : {};
        },
        (changes) => {
          const value = changes[key];
          if (value === null) stores.update({ [name]: "" });
          else if (typeof value === "string" && /^[\x21-\x7e]{4,400}$/.test(value))
            stores.update({ [name]: value });
        },
      ),
    ),
    sealed(
      OWN_PREFIX,
      () => {
        const out: Record<string, Json> = {};
        for (const path of ownPaths) {
          const value = readPath(stores.settings(), path);
          if (typeof value === "string" && value) out[OWN_PREFIX + path] = value;
        }
        return out;
      },
      (changes) => {
        let settings = stores.settings();
        const patch: Partial<Settings> = {};
        for (const [key, value] of Object.entries(changes)) {
          const path = key.slice(OWN_PREFIX.length);
          if (!(ownPaths as string[]).includes(path)) continue;
          if (value !== null && !keyText(value)) continue;
          const next = patchPath(settings, path, value ?? "");
          Object.assign(patch, next);
          settings = { ...settings, ...next };
        }
        if (Object.keys(patch).length > 0) stores.update(patch);
      },
    ),
    ...(["trakt", "simkl", "anilist", "mal", "stremio"] as const).map(session),
    sealed(
      "key|pin",
      (): Record<string, Json> => {
        const pin = stores.pin();
        return pin ? { "key|pin": pin } : {};
      },
      (changes) => {
        const pin = changes["key|pin"];
        if (pin === null) stores.setPin(null);
        else if (typeof pin === "string" && /^\S{1,64}$/.test(pin)) stores.setPin(pin);
      },
      // A PIN set before this version was never kept as typed, and that says nothing.
      () => stores.pin() === undefined,
    ),
    // The iPhone's separate parental PIN (key|pin|parental) has no line here: these apps lock
    // their tabs with the profile PIN, which is key|pin. Like the Apple TV, they leave it alone.
    sealed(
      SERVER_PREFIX,
      () => serverValues(stores.servers()),
      (changes) => stores.placeServers(changes),
      () => stores.serversAway(),
    ),
    {
      key: ADDON_PREFIX,
      read: () => {
        const list = stores.ready() ? stores.addons() : null;
        if (!list) return null;
        const out: Record<string, Json> = {};
        list.forEach(({ url, off }, n) => {
          out[addonKey(url)] = off ? { url, n, off: true } : { url, n };
        });
        return out;
      },
      // An addon that couldn't be installed yet is tried again at the next look.
      retry: true,
      write: (changes) => stores.placeAddons(changes),
    },
    sealed(
      "together",
      () => {
        const address = stores.settings().togetherRelayUrl;
        const out: Record<string, Json> = {};
        if (address) out.together = address;
        return out;
      },
      (changes) => {
        const value = changes.together;
        if (value === null) stores.update({ togetherRelayUrl: "" });
        else if (typeof value === "string" && /^(?:wss?|https?):\/\/[^\s@]+$/.test(value))
          stores.update({ togetherRelayUrl: value });
      },
    ),
  ];
}
