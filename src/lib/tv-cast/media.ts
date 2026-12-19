import type { CastSaid } from "./problem";

export type CastKind = "chromecast" | "roku" | "dlna";

export type CastMedia = {
  url: string;
  headers?: Record<string, string>;
  /** The title or episode it is here, to know whether to go on with it here. */
  key: string;
  title: string;
  poster?: string;
  /** Seconds to start from. */
  position: number;
  live: boolean;
};

// Headers every client sends anyway, or that only shape the request.
const HARMLESS = new Set([
  "user-agent",
  "accept",
  "accept-language",
  "accept-encoding",
  "connection",
  "range",
  "icy-metadata",
]);

/**
 * Why another TV can't get this stream, or null when it may. It fetches the address by itself, so
 * that has to be one any device can open.
 */
export function castRefusal(url: string): CastSaid | null {
  if (url.startsWith("edl://")) {
    return { text: "Picture and sound come separately here, and a TV takes only one address." };
  }
  let at: URL;
  try {
    at = new URL(url);
  } catch {
    return { text: "Only streams with a web address can be cast." };
  }
  if (at.protocol !== "http:" && at.protocol !== "https:") {
    if (at.protocol === "file:" || at.protocol === "content:" || at.protocol === "blob:") {
      return { text: "This is a file on this TV, and another TV can't open it." };
    }
    return { text: "Only streams with a web address can be cast." };
  }
  const host = at.hostname.toLowerCase();
  if (!host || host === "localhost" || /^(127\.|0\.0\.0\.0$|\[::1\]$)/.test(host)) {
    return {
      text: "Pier on this TV is fetching this stream itself, so another TV can't open it. Pick a debrid or direct source.",
    };
  }
  return null;
}

export function neededHeaders(headers: Record<string, string> | undefined): string[] {
  return Object.keys(headers ?? {})
    .filter((name) => !HARMLESS.has(name.toLowerCase()))
    .sort();
}

const EXTENSIONS: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  mks: "video/x-matroska",
  webm: "video/webm",
  avi: "video/x-msvideo",
  wmv: "video/x-ms-wmv",
  flv: "video/x-flv",
  mpg: "video/mpeg",
  mpeg: "video/mpeg",
  ts: "video/mp2t",
  m2ts: "video/mp2t",
  mts: "video/mp2t",
  "3gp": "video/3gpp",
  m3u8: "application/x-mpegURL",
  m3u: "application/x-mpegURL",
  mpd: "application/dash+xml",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  m4b: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
};

function path(url: string): string {
  try {
    return new URL(url).pathname.toLowerCase();
  } catch {
    return "";
  }
}

function byExtension(url: string): string | null {
  const end = /\.([a-z0-9]+)$/.exec(path(url))?.[1];
  return (end && EXTENSIONS[end]) || null;
}

/** A served type worth trusting: a real media type, not a generic download type. */
function usable(served: string): string | null {
  const base = served.split(";")[0].trim().toLowerCase();
  return /^(video|audio)\/|mpegurl|dash\+xml/.test(base) ? base : null;
}

export function isAudio(mime: string | null): boolean {
  return !!mime && mime.trim().toLowerCase().startsWith("audio/");
}

export function dlnaMime(url: string, served: string, live: boolean): string {
  const mime = usable(served) ?? byExtension(url) ?? (live ? "video/mpeg" : "video/mp4");
  switch (mime.toLowerCase()) {
    // Older Samsungs refuse video/mp2t.
    case "video/mp2t":
    case "video/mp2ts":
    case "video/vnd.dlna.mpeg-tts":
      return "video/mpeg";
    case "application/x-mpegurl":
      return "application/vnd.apple.mpegurl";
    default:
      return mime;
  }
}

/**
 * Its stock player won't try video/x-matroska, but plays an MKV it can decode when told it is an
 * MP4, so every other video is called that.
 */
export function chromecastMime(url: string, served: string): string {
  const mime = usable(served) ?? byExtension(url);
  if (mime && isAudio(mime)) return mime;
  if (mime?.toLowerCase().includes("mpegurl") || path(url).endsWith(".m3u8")) {
    return "application/x-mpegURL";
  }
  if (mime?.includes("dash+xml")) return "application/dash+xml";
  if (mime === "video/mp2t" || mime === "video/webm") return mime;
  return "video/mp4";
}

export function rokuFormat(url: string, served: string): string {
  const type = served.toLowerCase();
  if (type.includes("dash+xml")) return "dash";
  if (type.includes("mpegurl")) return "hls";
  if (type.includes("matroska")) return "mkv";
  if (/video\/mp4|video\/quicktime|m4v/.test(type)) return "mp4";
  if (/ms-sstr\+xml|smoothstreaming/.test(type)) return "ism";
  const at = path(url);
  if (at.endsWith(".m3u8")) return "hls";
  if (/\.(mpd|dash)$/.test(at)) return "dash";
  if (/\.(mkv|mks)$/.test(at)) return "mkv";
  if (at.endsWith(".ism") || at.includes("/manifest")) return "ism";
  return "mp4";
}
