import { materializePlaylistEntry, type PlaylistFormValue } from "@/lib/iptv/playlist-entry";
import type { StoredPlaylist } from "@/lib/iptv/playlists-store";
import type { Settings } from "@/lib/settings";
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
};

/** Shared name of a key, and the setting it is kept in here. To share another, add a line. */
const KEYS = {
  "key|tmdb": "tmdbKey",
  "key|debrid|realdebrid": "rdKey",
  "key|debrid|torbox": "tbKey",
  "key|debrid|alldebrid": "adKey",
  "key|debrid|premiumize": "pmKey",
  "key|debrid|debridlink": "dlKey",
} as const;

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
): SyncLine {
  return {
    key,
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

export function vaultLines(stores: VaultStores): SyncLine[] {
  const sealed = (
    key: string,
    values: () => Record<string, Json> | null,
    write: SyncLine["write"],
  ) => sealedLine(key, () => (stores.ready() ? values() : null), write);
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
