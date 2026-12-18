// Android TV: plays through ExoPlayer, behind the page. The WebView's own
// <video> cannot open MKV or most of what addons return, so this gives the
// html5 bridge an element that looks like a <video> but hands everything to
// android-tv/java/HarborPlayer.kt. Subtitles Harbor downloads, seeking, resume
// and progress keep running through the bridge unchanged.

import { registerStreamProxy, unregisterStreamProxy } from "@/lib/stream-proxy";
import type { Stream } from "@/lib/streams/types";

type Port = {
  postMessage: (message: string) => void;
  onmessage: ((e: MessageEvent) => void) | null;
  addEventListener?: (type: "message", listen: (e: MessageEvent) => void) => void;
};

type NativeTrack = {
  id: string;
  label: string | null;
  lang: string | null;
  codec: string;
  channels: number;
  forced: boolean;
  default: boolean;
  on: boolean;
  plays: boolean;
};

type NativeMessage = { load: number } & (
  | {
      t: "state";
      pos: number;
      dur: number | null;
      buf: number;
      live: boolean;
      play: boolean;
      state: number;
      w: number;
      h: number;
    }
  | { t: "tracks"; audio: NativeTrack[]; text: NativeTrack[] }
  | { t: "cue"; text: string; at: number }
  | { t: "error"; code: number; message: string }
  | { t: "can"; uhd: boolean }
);

export type ExoSubtitle = {
  id: string;
  title?: string;
  lang?: string;
  codec: string;
  forced: boolean;
  default: boolean;
};

export type ExoVideo = HTMLVideoElement & {
  open: (source: {
    url: string;
    headers?: Record<string, string>;
    startAtSec?: number;
    isLive?: boolean;
    play?: boolean;
  }) => void;
  embeddedSubtitles: () => ExoSubtitle[];
  selectEmbeddedSubtitle: (id: string | null) => void;
  embeddedCue: () => { text: string; startSec: number };
};

const EMBEDDED = "exo-";
const BUFFERING = 2;
const READY = 3;
const ENDED = 4;
const MEDIA_ERR_NETWORK = 2;

function port(): Port | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { HarborExo?: Port }).HarborExo ?? null;
}

export function exoAvailable(): boolean {
  return port() !== null;
}

// Asked once, as the page starts, so the answer is there before any source list.
let uhd = true;
port()?.addEventListener?.("message", (event) => {
  try {
    const m = JSON.parse(String(event.data)) as NativeMessage;
    if (m.t === "can") uhd = m.uhd;
  } catch {
    // Not for us.
  }
});
port()?.postMessage(JSON.stringify({ c: "can" }));

/** Whether the device has a decoder for video above Full HD. */
export function playsUhd(): boolean {
  return uhd;
}

/** Whether ExoPlayer gave up because the device has no decoder for the video. */
export function cannotDecode(message: string | null): boolean {
  return /EXCEEDS_CAPABILITIES|FORMAT_UNSUPPORTED|DECODER_INIT_FAILED|DECODING_FAILED/.test(
    message ?? "",
  );
}

type Candidate = Pick<Stream, "name" | "title" | "description"> & {
  resolution: string;
  hdrFormat?: string | null;
  size?: number | null;
  seasonPack?: unknown;
};

const HEAVY_BYTES = 20 * 1024 ** 3;
// Harbor calls a quality it could not read SD; the addon's label then tells.
const UHD_RX = /\b(?:2160p|4k|uhd)\b/i;
const SILENT_RX = /\b(?:DTS|TrueHD)\b/i;
const AUDIBLE_RX = /\b(?:DDP?|DD\+|E-?AC-?3|AC-?3|AAC|Dolby Digital)(?:\b|\d|\+)/i;

// How badly a Full HD stick takes a source. It has no 4K decoder, so that never
// plays. A Blu-ray copy of 20 GB and up needs very good Wi-Fi all the time. DTS and
// TrueHD stay silent unless the file also has a plainer track.
function trouble(s: Candidate): number {
  const label = [s.name, s.title, s.description].join(" ");
  const uhdVideo =
    s.resolution === "4K" || (s.resolution === "SD" && (!!s.hdrFormat || UHD_RX.test(label)));
  const heavy = !s.seasonPack && (s.size ?? 0) > HEAVY_BYTES;
  const silent = SILENT_RX.test(label) && !AUDIBLE_RX.test(label);
  return (uhdVideo ? 4 : 0) + (heavy ? 2 : 0) + (silent ? 1 : 0);
}

/** On a Full HD stick: what it can play first, otherwise in the order given. */
export function playableFirst<T extends Candidate>(streams: T[]): T[] {
  if (uhd) return streams;
  const rank = new Map(streams.map((s) => [s, trouble(s)]));
  return streams.slice().sort((a, b) => rank.get(a)! - rank.get(b)!);
}

export function isExoVideo(video: HTMLVideoElement | null): video is ExoVideo {
  return video != null && "open" in video;
}

// One native player exists at a time; numbering its loads tells a late message
// about the last video from one about this one.
let loads = 0;

// The app may only use plain http with the device itself
// (android-tv/res/xml/network_security_config.xml), so such a stream goes
// through Harbor's own local relay rather than opening that up.
function needsRelay(url: string): boolean {
  return /^http:\/\//i.test(url) && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/i.test(url);
}

// A site that keeps picture and sound apart is handed over as the one joined address
// mpv opens (joinedAddress in lib/video-sites/streams.ts). ExoPlayer takes the two parts.
export function splitJoined(url: string): { video: string; sound: string } | null {
  if (!url.startsWith("edl://")) return null;
  const bytes = new TextEncoder().encode(url);
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== 37) continue;
    const end = bytes.indexOf(37, i + 1);
    const length = Number(new TextDecoder().decode(bytes.subarray(i + 1, end)));
    if (end < 0 || !Number.isInteger(length) || length <= 0) return null;
    parts.push(new TextDecoder().decode(bytes.subarray(end + 1, end + 1 + length)));
    i = end + length;
  }
  return parts.length === 2 ? { video: parts[0], sound: parts[1] } : null;
}

// Harbor's torrent engine fetches ahead by itself.
const ENGINE_RX = /^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/stream\//i;

function range(start: number, end: number): TimeRanges {
  return { length: end > start ? 1 : 0, start: () => start, end: () => end };
}

export function createExoVideo(): ExoVideo {
  const native = port()!;
  const el = document.createElement("div");
  const audioEvents = new EventTarget();
  const textEvents = new EventTarget();

  let load = 0;
  let url = "";
  let position = 0;
  let duration = Number.NaN;
  let buffered = 0;
  let live = false;
  let wantsPlay = false;
  let phase = 1;
  let width = 0;
  let height = 0;
  let volume = 1;
  let muted = false;
  let rate = 1;
  let seeking = false;
  let error: { code: number; message: string } | null = null;
  let audio: NativeTrack[] = [];
  let text: NativeTrack[] = [];
  let cue = { text: "", startSec: 0 };
  let waitingPlay: { resolve: () => void; reject: (e: Error) => void }[] = [];

  let relays: string[] = [];
  let held: Record<string, unknown>[] | null = null;

  // While a relay is being set up the native player has no video yet, so what is
  // asked of it meanwhile waits its turn.
  const say = (message: Record<string, unknown>) => {
    if (held) held.push(message);
    else native.postMessage(JSON.stringify(message));
  };
  const fire = (type: string) => el.dispatchEvent(new Event(type));

  const settlePlay = (failure?: Error) => {
    const waiting = waitingPlay;
    waitingPlay = [];
    for (const one of waiting) {
      if (failure) one.reject(failure);
      else one.resolve();
    }
  };

  const fail = (code: number, message: string) => {
    error = { code, message };
    settlePlay(new Error(message));
    fire("error");
  };

  const dropRelays = (sessions: string[]) => {
    for (const session of sessions) void unregisterStreamProxy(session).catch(() => {});
  };

  const clear = () => {
    held = null;
    dropRelays(relays);
    relays = [];
    position = 0;
    duration = Number.NaN;
    buffered = 0;
    live = false;
    phase = 1;
    width = 0;
    height = 0;
    seeking = false;
    error = null;
    audio = [];
    text = [];
    cue = { text: "", startSec: 0 };
    settlePlay(new Error("replaced"));
  };

  const stop = () => {
    if (!url) return;
    url = "";
    wantsPlay = false;
    clear();
    say({ c: "stop" });
    showPage();
  };

  const receive = (event: MessageEvent) => {
    let m: NativeMessage;
    try {
      m = JSON.parse(String(event.data)) as NativeMessage;
    } catch {
      return;
    }
    if (m.load !== load || !url) return;
    if (m.t === "can") return;
    if (m.t === "tracks") {
      audio = m.audio;
      text = m.text;
      audioEvents.dispatchEvent(new Event("change"));
      textEvents.dispatchEvent(new Event("change"));
      return;
    }
    if (m.t === "cue") {
      cue = { text: m.text, startSec: m.at };
      return;
    }
    if (m.t === "error") {
      fail(m.code, m.message);
      return;
    }
    const before = { phase, duration, wantsPlay };
    const known = Number.isFinite(duration);
    position = m.pos;
    duration = m.dur ?? (m.live ? Number.POSITIVE_INFINITY : Number.NaN);
    buffered = Math.max(m.buf, m.pos);
    live = m.live;
    wantsPlay = m.play;
    phase = m.state;
    width = m.w;
    height = m.h;
    if (before.phase < READY && phase >= READY) {
      if (!known) fire("loadedmetadata");
      fire("canplay");
      settlePlay();
    }
    if (seeking && phase !== BUFFERING) {
      seeking = false;
      fire("seeked");
    }
    if (phase === ENDED && before.phase !== ENDED) fire("ended");
    if (before.wantsPlay !== wantsPlay) fire(wantsPlay ? "play" : "pause");
    if (phase === BUFFERING && before.phase === READY) fire("waiting");
    fire("timeupdate");
  };
  native.onmessage = receive;

  const audioTracks = new Proxy(
    {},
    {
      get(_, key) {
        if (key === "length") return audio.length;
        if (key === "addEventListener") return audioEvents.addEventListener.bind(audioEvents);
        if (key === "removeEventListener") return audioEvents.removeEventListener.bind(audioEvents);
        const track = typeof key === "string" ? audio[Number(key)] : undefined;
        if (!track) return undefined;
        return {
          id: track.id,
          label: [track.label, track.plays ? "" : "(no sound on this device)"]
            .filter(Boolean)
            .join(" "),
          language: track.lang ?? "",
          get enabled() {
            return track.on;
          },
          // The bridge switches every other track off before or after the one it
          // wants, and ExoPlayer only needs to hear about that one.
          set enabled(on: boolean) {
            if (on && !track.on) say({ c: "audio", id: track.id });
          },
        };
      },
    },
  );

  const props: PropertyDescriptorMap = {
    src: { get: () => url },
    currentTime: {
      get: () => position,
      set: (sec: number) => {
        if (!url || !Number.isFinite(sec)) return;
        position = Math.max(0, sec);
        seeking = true;
        cue = { text: "", startSec: 0 };
        say({ c: "seek", ms: Math.round(position * 1000) });
      },
    },
    duration: { get: () => duration },
    paused: { get: () => !wantsPlay },
    ended: { get: () => phase === ENDED },
    readyState: {
      get: () => (phase >= READY ? 4 : Number.isFinite(duration) && width > 0 ? 2 : 0),
    },
    error: { get: () => error },
    videoWidth: { get: () => width },
    videoHeight: { get: () => height },
    buffered: { get: () => range(position, buffered) },
    seekable: {
      get: () => range(0, Number.isFinite(duration) ? duration : live ? buffered : 0),
    },
    volume: {
      get: () => volume,
      set: (v: number) => {
        volume = v;
        say({ c: "volume", v: muted ? 0 : volume });
        fire("volumechange");
      },
    },
    muted: {
      get: () => muted,
      set: (on: boolean) => {
        if (muted === on) return;
        muted = on;
        say({ c: "volume", v: muted ? 0 : volume });
        fire("volumechange");
      },
    },
    playbackRate: {
      get: () => rate,
      set: (r: number) => {
        rate = r;
        say({ c: "rate", r });
        fire("ratechange");
      },
    },
    audioTracks: { value: audioTracks },
    textTracks: { value: textEvents },
    playsInline: { value: true, writable: true },
    preload: { value: "auto", writable: true },
    play: {
      value: () => {
        if (!url) return Promise.reject(new Error("nothing loaded"));
        say({ c: "play" });
        if (phase >= READY) return Promise.resolve();
        if (error) return Promise.reject(new Error(error.message));
        return new Promise<void>((resolve, reject) => waitingPlay.push({ resolve, reject }));
      },
    },
    pause: { value: () => say({ c: "pause" }) },
    load: { value: () => {} },
    open: {
      value: (source: Parameters<ExoVideo["open"]>[0]) => {
        clear();
        const mine = ++loads;
        load = mine;
        url = source.url;
        wantsPlay = source.play === true;
        hidePage();
        const joined = splitJoined(url);
        const picture = joined?.video ?? url;
        const bare = picture.toLowerCase();
        // Addons often hide the playlist behind a path with no extension.
        const playlist = /m3u8|\/playlist\//.test(bare);
        const start = (from: string, headers: Record<string, string>, sound?: string) =>
          native.postMessage(
            JSON.stringify({
              c: "load",
              load: mine,
              url: from,
              sound,
              headers,
              ms: source.isLive ? 0 : Math.round((source.startAtSec ?? 0) * 1000),
              play: source.play === true,
              ahead:
                !source.isLive &&
                !playlist &&
                !joined &&
                bare.startsWith("http") &&
                !ENGINE_RX.test(url),
              mime: playlist ? "application/x-mpegURL" : "",
            }),
          );
        const parts = joined ? [joined.video, joined.sound] : [url];
        if (parts.some(needsRelay)) {
          held = [];
          // All through the relay or none: the player sends one set of headers to both.
          void Promise.all(parts.map((part) => registerStreamProxy(part, source.headers))).then(
            (via) => {
              const sessions = via.map((one) => one.sessionId);
              if (load !== mine || !url) return dropRelays(sessions);
              relays = sessions;
              const waiting = held ?? [];
              held = null;
              start(via[0].url, {}, via[1]?.url);
              waiting.forEach(say);
            },
            () => {
              if (load !== mine || !url) return;
              held = null;
              fail(MEDIA_ERR_NETWORK, "relay unavailable");
            },
          );
        } else start(picture, source.headers ?? {}, joined?.sound);
        say({ c: "volume", v: muted ? 0 : volume });
        if (rate !== 1) say({ c: "rate", r: rate });
      },
    },
    embeddedSubtitles: {
      value: (): ExoSubtitle[] =>
        text.map((track) => ({
          id: EMBEDDED + track.id,
          title: track.label ?? undefined,
          lang: track.lang ?? undefined,
          codec: track.codec,
          forced: track.forced,
          default: track.default,
        })),
    },
    selectEmbeddedSubtitle: {
      value: (id: string | null) => {
        cue = { text: "", startSec: 0 };
        say({ c: "text", id: id === null ? null : id.slice(EMBEDDED.length) });
      },
    },
    embeddedCue: { value: () => cue },
  };
  Object.defineProperties(el, props);

  // The bridge clears a <video> by dropping its src, and sets how it fills the
  // screen through objectFit; both have to reach the native player.
  const removeAttribute = el.removeAttribute.bind(el);
  el.removeAttribute = (name: string) => {
    if (name === "src") stop();
    removeAttribute(name);
  };
  let fit = "contain";
  Object.defineProperty(el.style, "objectFit", {
    get: () => fit,
    set: (mode: string) => {
      if (mode === fit) return;
      fit = mode;
      say({ c: "fit", mode });
    },
  });
  // What is behind the page is the video, so this box stays see-through.
  Object.defineProperty(el.style, "background", { get: () => "transparent", set: () => {} });

  return el as unknown as ExoVideo;
}

// The same switch the embedded mpv uses: src/index.css clears every backdrop in
// front of the video while it is set.
function hidePage(): void {
  document.documentElement.dataset.mpvEmbed = "1";
}

function showPage(): void {
  delete document.documentElement.dataset.mpvEmbed;
}
