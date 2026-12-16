import { useCallback, useEffect, useMemo, useState } from "react";
import { usePlaylists, writePlaylists } from "@/lib/iptv/playlists-store";
import { clearPlaylistCache } from "@/lib/iptv/store";
import { clearEpg } from "@/lib/iptv/epg-store";
import { purgePlaylistState } from "@/lib/iptv/source-cleanup";
import { useFavorites } from "@/lib/iptv/favorites";
import type { IptvPlaylistSource } from "@/lib/iptv/types";
import {
  materializePlaylistEntry,
  newPlaylistId,
  type PlaylistFormValue,
} from "@/lib/iptv/playlist-entry";
import { channelSources } from "@/lib/iptv/playlist-sources";
import { clearXtreamVodLibraryCache } from "./use-xtream-vod-library";
import { alertDialog } from "@/lib/dialog";
import { useT } from "@/lib/i18n";

const ACTIVE_KEY = "harbor.vod.active";

function readActive(): string | null {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

function writeActive(id: string | null) {
  try {
    if (id) localStorage.setItem(ACTIVE_KEY, id);
    else localStorage.removeItem(ACTIVE_KEY);
  } catch {
    /* noop */
  }
}

export function useVodSources() {
  const playlists = usePlaylists();
  const favorites = useFavorites();
  const t = useT();

  const sources = useMemo<IptvPlaylistSource[]>(() => channelSources(playlists), [playlists]);

  const [activeId, setActiveId] = useState<string | null>(() => readActive());

  useEffect(() => {
    if (sources.length === 0) {
      if (activeId !== null) {
        setActiveId(null);
        writeActive(null);
      }
      return;
    }
    if (!activeId || !sources.find((s) => s.id === activeId)) {
      const fallback = sources[0]?.id ?? null;
      setActiveId(fallback);
      writeActive(fallback);
    }
  }, [sources, activeId]);

  const selectId = useCallback((id: string) => {
    setActiveId(id);
    writeActive(id);
  }, []);

  const addPlaylist = useCallback(
    (entry: PlaylistFormValue) => {
      if (entry.kind === "epg") return;
      const id = newPlaylistId();
      const persisted = writePlaylists([...playlists, materializePlaylistEntry(id, entry)]);
      if (!persisted) {
        console.warn("harbor: playlist not persisted (storage quota)", id);
        void alertDialog(
          t("Couldn't save the playlist. Free up storage space in Settings and try again."),
        );
      }
      setActiveId(id);
      writeActive(id);
    },
    [playlists, t],
  );

  const editPlaylist = useCallback(
    (id: string, entry: PlaylistFormValue) => {
      const next = playlists.map((s) => (s.id === id ? materializePlaylistEntry(id, entry, s) : s));
      writePlaylists(next);
      clearPlaylistCache(id);
      clearXtreamVodLibraryCache(id);
      clearEpg(id);
    },
    [playlists],
  );

  const removePlaylist = useCallback(
    (id: string) => {
      const next = playlists.filter((s) => s.id !== id);
      if (activeId === id) {
        const fallback = channelSources(next)[0]?.id ?? null;
        setActiveId(fallback);
        writeActive(fallback);
      }
      writePlaylists(next);
      clearXtreamVodLibraryCache(id);
      purgePlaylistState(id, favorites.removeForSource);
    },
    [playlists, activeId, favorites.removeForSource],
  );

  return { sources, activeId, selectId, addPlaylist, editPlaylist, removePlaylist };
}
