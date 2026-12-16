import type { Settings } from "@/lib/settings";
import type { IptvPlaylistSource } from "./types";

export type PlaylistKind = "m3u" | "xtream" | "epg";

export type PlaylistFormValue = {
  name: string;
  kind: PlaylistKind;
  url: string;
  epgUrl: string;
  xtream: { server: string; username: string; password: string };
  /** Empty means Harbor's own. */
  userAgent?: string;
};

export type StoredPlaylist = Settings["iptvPlaylists"][number];

export const EMPTY_PLAYLIST_FORM: PlaylistFormValue = {
  name: "",
  kind: "m3u",
  url: "",
  epgUrl: "",
  xtream: { server: "", username: "", password: "" },
};

export function buildXtreamUrls(server: string, username: string, password: string) {
  const base = server.replace(/\/+$/, "");
  const u = encodeURIComponent(username);
  const p = encodeURIComponent(password);
  return {
    m3u: `${base}/get.php?username=${u}&password=${p}&type=m3u_plus&output=ts`,
    epg: `${base}/xmltv.php?username=${u}&password=${p}`,
  };
}

/**
 * The one place a form value becomes a stored playlist. Big Picture's setup
 * screen and the desktop source picker both route through here so a playlist
 * added on a TV is byte-identical to the same playlist added on a desktop.
 */
export function materializePlaylistEntry(
  id: string,
  entry: PlaylistFormValue,
  previous?: StoredPlaylist,
): StoredPlaylist {
  const userAgent = cleanUserAgent(entry.userAgent);
  return {
    ...entryForKind(id, entry),
    // Whether it is on is not part of the form, so an edit must not change it.
    ...(previous?.enabled === false ? { enabled: false } : {}),
    ...(userAgent ? { userAgent } : {}),
  };
}

/** One line of plain text: a line break would end the header early. */
export function cleanUserAgent(value: string | undefined): string {
  return (value ?? "")
    .replace(/[^\x20-\x7e]+/g, " ")
    .trim()
    .slice(0, 300);
}

/** What the form starts from when an existing playlist is edited. */
export function playlistFormFrom(source: IptvPlaylistSource): PlaylistFormValue {
  const xtream = source.xtream ?? EMPTY_PLAYLIST_FORM.xtream;
  const built = source.xtream
    ? buildXtreamUrls(xtream.server, xtream.username, xtream.password).epg
    : null;
  return {
    name: source.name,
    kind: source.kind ?? "m3u",
    url: source.url,
    // The address Harbor worked out itself follows the login, so it is not shown as typed.
    epgUrl: source.epgUrl && source.epgUrl !== built ? source.epgUrl : "",
    xtream,
    userAgent: source.userAgent ?? "",
  };
}

function entryForKind(id: string, entry: PlaylistFormValue): StoredPlaylist {
  if (entry.kind === "xtream") {
    const { m3u, epg } = buildXtreamUrls(
      entry.xtream.server,
      entry.xtream.username,
      entry.xtream.password,
    );
    return {
      id,
      name: entry.name,
      url: m3u,
      epgUrl: entry.epgUrl || epg,
      kind: "xtream",
      xtream: {
        server: entry.xtream.server.replace(/\/+$/, ""),
        username: entry.xtream.username,
        password: entry.xtream.password,
      },
    };
  }
  if (entry.kind === "epg") {
    return { id, name: entry.name, url: "", epgUrl: entry.epgUrl, kind: "epg" };
  }
  return { id, name: entry.name, url: entry.url, epgUrl: entry.epgUrl || undefined, kind: "m3u" };
}

export function newPlaylistId(): string {
  return `pl-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}
