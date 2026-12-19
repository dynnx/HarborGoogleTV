import type { CastWire } from "./port";

export type CastState = "idle" | "buffering" | "playing" | "paused";

/** One look at what the other TV is doing. */
export type CastStatus = {
  state: CastState | null;
  position?: number;
  duration?: number;
  /** It says itself that it can't play this. */
  failed?: boolean;
  /** It played to the end. */
  finished?: boolean;
};

/** A film on another TV, whatever language that TV speaks. */
export type CastPlayer = {
  play: () => Promise<void>;
  pause: () => Promise<void>;
  /** Missing where it can't jump to a moment. */
  seek?: (seconds: number) => Promise<void>;
  /** One step up or down. */
  volume?: (step: 1 | -1) => Promise<void>;
  status: () => Promise<CastStatus>;
  stop: () => Promise<void>;
};

export type CastTools = { wire: CastWire; wait: (ms: number) => Promise<void> };

/** The words of all three kinds for what they are doing. */
export function readState(raw: string | null | undefined): CastState | null {
  switch (raw?.trim().toUpperCase()) {
    case "PLAY":
    case "PLAYING":
      return "playing";
    case "PAUSE":
    case "PAUSED":
    case "PAUSED_PLAYBACK":
    case "PAUSED_RECORDING":
      return "paused";
    case "BUFFER":
    case "BUFFERING":
    case "LOADING":
    case "TRANSITIONING":
    case "STARTUP":
      return "buffering";
    case "STOP":
    case "STOPPED":
    case "IDLE":
    case "NO_MEDIA_PRESENT":
    case "CLOSE":
    case "NONE":
    case "ERROR":
      return "idle";
    default:
      return null;
  }
}
