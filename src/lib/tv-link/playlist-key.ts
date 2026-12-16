import type { StoredPlaylist } from "@/lib/iptv/playlists-store";

/** What makes two devices' channel lists the same one: the address without any login but the user name. */
export function playlistIdentity(playlist: StoredPlaylist): string | null {
  if (playlist.kind === "epg") return null;
  const text = playlist.kind === "xtream" ? playlist.xtream?.server : playlist.url;
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const user =
      playlist.kind === "xtream" ? playlist.xtream?.username : url.searchParams.get("username");
    return `${url.host.toLowerCase()}\n${user || url.pathname}`;
  } catch {
    return null;
  }
}

const cache = new Map<string, string>();

/** Slow on purpose: some addresses carry a login in their path, which a plain digest would let
 * anyone who sees the key guess at. */
export async function playlistKey(identity: string): Promise<string> {
  const held = cache.get(identity);
  if (held) return held;
  const text = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", text.encode(identity), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: text.encode("harbor-playlist-1"),
      iterations: 100_000,
    },
    base,
    96,
  );
  const key = [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
  cache.set(identity, key);
  return key;
}

const identities = (playlists: StoredPlaylist[]) =>
  playlists.flatMap((playlist) => {
    const identity = playlistIdentity(playlist);
    return identity ? [[playlist.id, identity] as const] : [];
  });

let held = new Map<string, string>();
let ready = "";

/** Keys by playlist id, or null until they have been worked out. */
export function playlistKeys(playlists: StoredPlaylist[]): Map<string, string> | null {
  const wanted = identities(playlists);
  return JSON.stringify(wanted) === ready ? held : null;
}

export async function preparePlaylistKeys(playlists: StoredPlaylist[]): Promise<void> {
  const wanted = identities(playlists);
  if (JSON.stringify(wanted) === ready) return;
  const next = new Map<string, string>();
  for (const [id, identity] of wanted) next.set(id, await playlistKey(identity));
  held = next;
  ready = JSON.stringify(wanted);
}
