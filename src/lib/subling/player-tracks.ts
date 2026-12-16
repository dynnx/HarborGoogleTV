import type { TrackInfo } from "@/lib/player/bridge";

/** "fr", "fre", "fra", "fr-FR" → "fr". */
export function baseLanguage(code: string | undefined): string {
  if (!code) return "";
  try {
    return new Intl.Locale(code.replace("_", "-")).language;
  } catch {
    return code.toLowerCase();
  }
}

/** Where a track's whole text can be read from without touching the video, if anywhere. */
export function trackAddress(track: TrackInfo): string | null {
  return track.url ?? track.originalUrl ?? track.externalFilename ?? null;
}

/**
 * The subtitles Subling gets: the one chosen in Harbor, and the first readable one in the
 * language being learned and in the person's own, for the line underneath. None when subtitles
 * are off in Harbor.
 */
export function tracksForSubling(
  tracks: TrackInfo[],
  languages: { learning: string; native: string },
): TrackInfo[] {
  const chosen = tracks.find((track) => track.selected);
  if (!chosen) return [];
  const list = [chosen];
  for (const wanted of [languages.learning, languages.native]) {
    const language = baseLanguage(wanted);
    if (!language || list.some((track) => baseLanguage(track.lang) === language)) continue;
    const other = tracks.find(
      (track) =>
        !track.secondary &&
        !track.forced &&
        baseLanguage(track.lang) === language &&
        trackAddress(track) !== null,
    );
    if (other) list.push(other);
  }
  return list;
}

/** The picture inside a player of this size, as the video is fitted into it. */
export function pictureRect(
  box: { width: number; height: number },
  video: { width: number; height: number },
): { x: number; y: number; w: number; h: number } {
  const whole = { x: 0, y: 0, w: Math.round(box.width), h: Math.round(box.height) };
  if (!(video.width > 0 && video.height > 0 && box.width > 0 && box.height > 0)) return whole;
  const scale = Math.min(box.width / video.width, box.height / video.height);
  const w = Math.round(video.width * scale);
  const h = Math.round(video.height * scale);
  return { x: Math.round((box.width - w) / 2), y: Math.round((box.height - h) / 2), w, h };
}
