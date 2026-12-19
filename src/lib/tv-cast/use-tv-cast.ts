import { useEffect, useSyncExternalStore } from "react";
import { getPlaybackPosition } from "@/lib/player/playback-clock";
import { readRemotePlayback } from "@/lib/remote/session";
import type { PlayerSrc } from "@/lib/view";
import type { CastView } from "./center";
import type { CastDevice } from "./devices";
import { castCenter, localPlayer } from "./guard";

const EMPTY: CastView = {
  devices: [],
  looking: false,
  connecting: null,
  problem: null,
  device: null,
  media: null,
  state: "idle",
  position: 0,
  duration: 0,
  canSeek: false,
  canVolume: false,
};
const noop = () => () => {};
const nothing = () => EMPTY;

function keyOf(src: PlayerSrc): string {
  const { meta, episode } = src;
  return episode ? `${meta.id}:${episode.season}:${episode.episode}` : meta.id;
}

/** The player on this TV, when it still has this title open. */
function playerOf(key: string) {
  const here = readRemotePlayback();
  return here?.bridge && here.src && keyOf(here.src) === key ? localPlayer(here.bridge) : null;
}

/** Plays what is on here on another TV, and takes it back where it got to. */
export function useTvCast(src: PlayerSrc, url: string) {
  const all = castCenter();
  const view = useSyncExternalStore(all?.subscribe ?? noop, all?.read ?? nothing);
  useEffect(() => all?.watch(), [all]);

  const key = keyOf(src);
  const pick = async (device: CastDevice): Promise<void> => {
    if (!all || view.connecting) return;
    const playing = readRemotePlayback()?.snap.status === "playing";
    const live = !!src.isLive;
    const position = live ? 0 : getPlaybackPosition();
    playerOf(key)?.pause();
    const name = src.meta.name || src.title;
    const media = {
      url,
      headers: src.headers,
      key,
      title: src.subtitle ? `${name} - ${src.subtitle}` : name,
      poster: src.meta.poster ?? undefined,
      position,
      live,
    };
    const took = await all.cast(media, device, (at) => {
      if (!live && at > 0) playerOf(key)?.seek(at);
    });
    if (!took && playing) void playerOf(key)?.play();
  };

  return {
    view,
    here: view.media?.key === key,
    pick,
    look: () => all?.look(),
    toggle: () => all?.toggle(),
    skip: (seconds: number) => all?.skip(seconds),
    volume: (step: 1 | -1) => all?.volume(step),
    /** Ends it over there; goes on here when this is the same title. */
    stop: () => {
      const same = view.media?.key === key;
      void all?.stop();
      if (same) void playerOf(key)?.play();
    },
  };
}
