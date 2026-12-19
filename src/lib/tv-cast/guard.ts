import type { PlayerBridge, PlayerSnapshot } from "@/lib/player/bridge";
import { CastCenter, type CastView } from "./center";
import { nativeCastWire } from "./port";

type Cast = Pick<CastCenter, "read" | "subscribe" | "play" | "pause" | "seek" | "stop">;

let center: CastCenter | null = null;

export function castCenter(): CastCenter | null {
  const wire = center ? null : nativeCastWire();
  if (wire) center = new CastCenter(wire);
  return center;
}

const isLive = ({ device, connecting }: CastView) => device !== null || connecting !== null;

/** Another TV has the film, or is getting it. */
export function tvCastLive(): boolean {
  return center !== null && isLive(center.read());
}

const locals = new WeakMap<PlayerBridge, PlayerBridge>();

/** The player on this TV itself, past the guard. */
export function localPlayer(bridge: PlayerBridge): PlayerBridge {
  return locals.get(bridge) ?? bridge;
}

/** What the controls here show while the film is on the other TV. */
function shown(
  here: PlayerSnapshot,
  { device, state, position, duration }: CastView,
): PlayerSnapshot {
  if (!device) return here;
  return {
    ...here,
    status: state === "paused" ? "paused" : "playing",
    positionSec: position,
    durationSec: duration || here.durationSec,
    bufferedSec: position,
    buffering: false,
    errorMessage: null,
    errorCode: null,
  };
}

/**
 * Every play, pause and jump (media keys, the phone, the controls on screen) goes through the
 * player's bridge, so while a film is on another TV this one hands them to that TV.
 */
export function guardPlayer(local: PlayerBridge, cast: Cast | null = castCenter()): PlayerBridge {
  if (!cast) return local;
  const away = () => cast.read().device !== null;
  const guarded: PlayerBridge = {
    ...local,
    play: async (options) => {
      if (away()) cast.play();
      else if (!isLive(cast.read())) await local.play(options);
    },
    pause: (reason) => (away() ? cast.pause() : local.pause(reason)),
    seek: (sec, precision) => (away() ? cast.seek(sec) : local.seek(sec, precision)),
    load: async (source) => {
      // Something else was opened here, which ends the film over there.
      if (away()) void cast.stop();
      await local.load(source);
    },
    subscribe: (listener) => {
      let here: PlayerSnapshot | null = null;
      let was = away();
      const offLocal = local.subscribe((snapshot) => {
        here = snapshot;
        // Started past the bridge, by the system or by a load that finished late.
        if (away() && snapshot.status === "playing") local.pause("cast");
        listener(shown(snapshot, cast.read()));
      });
      const offCast = cast.subscribe(() => {
        const is = away();
        if (here && (is || was)) listener(shown(here, cast.read()));
        was = is;
      });
      return () => {
        offLocal();
        offCast();
      };
    },
  };
  locals.set(guarded, local);
  return guarded;
}
