import type { StoredPlaylist } from "./playlists-store";
import type { IptvPlaylistSource } from "./types";

/** A web address with guide listings, and the User-Agent its server wants, if any. */
export type GuideSource = { url: string; userAgent?: string };

/** Lists saved before they could be switched off have no field, and are on. */
export function isPlaylistOn(playlist: Pick<StoredPlaylist, "enabled">): boolean {
  return playlist.enabled !== false;
}

export function isGuideOnly(playlist: Pick<StoredPlaylist, "kind">): boolean {
  return playlist.kind === "epg";
}

/** The playlists that are switched on. The same array comes back when all are. */
export function enabledPlaylists(playlists: StoredPlaylist[]): StoredPlaylist[] {
  return playlists.every(isPlaylistOn) ? playlists : playlists.filter(isPlaylistOn);
}

export function toPlaylistSource(playlist: StoredPlaylist): IptvPlaylistSource {
  return {
    id: playlist.id,
    name: playlist.name,
    url: playlist.url,
    epgUrl: playlist.epgUrl,
    kind: playlist.kind,
    xtream: playlist.xtream,
    ...(playlist.enabled === false ? { enabled: false } : {}),
    ...(playlist.userAgent ? { userAgent: playlist.userAgent } : {}),
  };
}

/** What Live TV can show channels from: switched on, and more than a guide. */
export function channelSources(playlists: StoredPlaylist[]): IptvPlaylistSource[] {
  return playlists.filter((p) => isPlaylistOn(p) && !isGuideOnly(p)).map(toPlaylistSource);
}

/** The guides that stand on their own. Their listings are offered to every playlist. */
export function guideOnlySources(playlists: StoredPlaylist[]): GuideSource[] {
  return playlists
    .filter((p) => isPlaylistOn(p) && isGuideOnly(p))
    .map((p) => ({
      url: (p.epgUrl || p.url).trim(),
      ...(p.userAgent ? { userAgent: p.userAgent } : {}),
    }))
    .filter((source) => source.url !== "");
}

/** The playlist a channel came from: channel ids start with it. */
export function playlistIdOf(channelId: string): string {
  return channelId.split("::")[0] ?? "";
}
