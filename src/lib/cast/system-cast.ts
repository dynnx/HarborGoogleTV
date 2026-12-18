// Casting the page's own <video> through the system or browser device pickers:
// AirPlay (Safari and WKWebView, which includes AirPlay 2 TVs and Apple TVs that
// ask for a code) and Google Cast (Chrome's Remote Playback API). These need no
// desktop backend, so they are what the browser version has, and on the Mac they
// reach the AirPlay 2 receivers Harbor's own scan cannot pair with.

import type { PlayerCapabilities } from "@/lib/player/bridge";

/** Where the player runs, as far as casting cares. */
export type CastEnv = {
  /** A browser, Harbor Server included: no Tauri backend. */
  web: boolean;
  /** Harbor on Google TV: Tauri, but cast.rs, dlna.rs and roku.rs are desktop-only. */
  android: boolean;
  macos: boolean;
};

type RemotePlayback = {
  state?: string;
  prompt: () => Promise<void>;
  watchAvailability?: (cb: (available: boolean) => void) => Promise<number>;
  cancelWatchAvailability?: (id?: number) => Promise<void>;
};

/** The parts of a <video> the pickers use; a fake element (ExoPlayer's) has neither. */
export type PickerVideo = {
  webkitShowPlaybackTargetPicker?: () => void;
  remote?: RemotePlayback;
  disableRemotePlayback?: boolean;
};

export function systemPickers(video: PickerVideo | null | undefined): {
  airplay: boolean;
  googleCast: boolean;
} {
  if (!video) return { airplay: false, googleCast: false };
  return {
    airplay: typeof video.webkitShowPlaybackTargetPicker === "function",
    googleCast:
      !video.disableRemotePlayback &&
      video.remote != null &&
      typeof video.remote.prompt === "function",
  };
}

/** Harbor's own device scan (Chromecast, DLNA, Roku, AirPlay 1) runs in the desktop backend only. */
export function castNetworkScan(env: CastEnv): boolean {
  return !env.web && !env.android;
}

/** Said in the cast menu where the device scan cannot run, or where it misses devices. */
export function castMenuNote(env: CastEnv, hasVideoElement: boolean): string | null {
  if (env.web) {
    return "A browser can't scan for Roku or DLNA TVs. Use AirPlay in Safari or Google Cast in Chrome, or the Harbor app on a computer for every kind of TV.";
  }
  if (env.android) {
    return "Google TV can't cast to Chromecast, Roku or DLNA TVs: Harbor's casting engine is in the desktop app only. Play on another Harbor still works.";
  }
  if (env.macos && !hasVideoElement) {
    return "Apple TVs and AirPlay 2 TVs that ask for a code aren't listed here. Use Screen Mirroring in Control Center, or pick the built-in player in Settings, Player to get the AirPlay picker.";
  }
  return null;
}

/** Whether another Harbor can be found from here, and if not, what to say instead. */
export function harborsNote(env: CastEnv, linkAvailable: boolean): string | null {
  if (linkAvailable) return null;
  if (env.web) {
    return "A browser can't look for other Harbors on your Wi-Fi. To play on an Apple TV or Google TV Harbor, send it from the Harbor app on your iPhone or computer.";
  }
  return null;
}

/** The browser's own casting, for the html5 player's capabilities. */
export function browserCastCaps(web: boolean): { airplay: boolean; googleCast: boolean } {
  const airplay =
    typeof window !== "undefined" &&
    typeof (window as { WebKitPlaybackTargetAvailabilityEvent?: unknown })
      .WebKitPlaybackTargetAvailabilityEvent !== "undefined";
  // WebView2 and Android's WebView carry the API but have no Cast picker behind it.
  const googleCast =
    web && typeof HTMLMediaElement !== "undefined" && "remote" in HTMLMediaElement.prototype;
  return { airplay, googleCast };
}

/** The transport's cast button: on, or off with the reason in its tooltip. */
export function castButtonState(
  caps: Pick<PlayerCapabilities, "airplay" | "chromecast" | "external">,
  env: CastEnv,
): { enabled: boolean; reason: string } {
  if (caps.airplay || caps.chromecast) return { enabled: true, reason: "Cast to a device" };
  if (env.android) {
    return {
      enabled: false,
      reason: "Google TV can't cast to other TVs. Use Play on another Harbor.",
    };
  }
  if (env.web) {
    return {
      enabled: false,
      reason: "This browser can't cast. Use Safari for AirPlay or Chrome for Google Cast.",
    };
  }
  return { enabled: false, reason: "Casting comes with the mpv backend" };
}

/** What to say when Chrome's picker refuses; null when the user only closed it. */
export function remotePromptProblem(error: unknown): string | null {
  const name = error && typeof error === "object" ? (error as { name?: unknown }).name : undefined;
  if (name === "AbortError" || name === "NotAllowedError") return null;
  if (name === "NotFoundError") {
    return "No Google Cast device answered. Make sure it's on and on the same Wi-Fi.";
  }
  if (name === "NotSupportedError") {
    return "This stream can't be sent with Chrome's picker. Use Chrome's menu, Cast, then Cast tab.";
  }
  return "Couldn't start Google Cast.";
}
