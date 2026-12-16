import type { TrackInfo } from "../bridge";
import type { AudioTrackList } from "./types";

export function bufferedAhead(v: HTMLVideoElement): number {
  if (!v.buffered || v.buffered.length === 0) return 0;
  const t = v.currentTime;
  for (let i = 0; i < v.buffered.length; i++) {
    if (t >= v.buffered.start(i) && t <= v.buffered.end(i)) {
      return v.buffered.end(i) - t;
    }
  }
  return 0;
}

export function videoAudio(v: HTMLVideoElement): AudioTrackList | null {
  const x = v as HTMLVideoElement & { audioTracks?: AudioTrackList };
  return x.audioTracks ?? null;
}

export function readAudioTracks(v: HTMLVideoElement): TrackInfo[] {
  const tracks = videoAudio(v);
  if (!tracks) return [];
  const out: TrackInfo[] = [];
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    out.push({
      id: (t as { id?: string }).id || String(i),
      label: t.label || t.language || `Audio ${i + 1}`,
      lang: t.language || undefined,
      kind: "audio",
      selected: t.enabled,
    });
  }
  return out;
}

function sameTrack(a: TrackInfo, b: TrackInfo): boolean {
  const keys = Object.keys(b) as (keyof TrackInfo)[];
  return Object.keys(a).length === keys.length && keys.every((key) => a[key] === b[key]);
}

/**
 * The list the player already has, unless something in it changed. The lists are
 * rebuilt on every time update, and a new array reads as a change there, which
 * redrew the whole player four times a second for as long as a video ran.
 */
export function keepTracks(had: TrackInfo[], now: TrackInfo[]): TrackInfo[] {
  if (had.length !== now.length) return now;
  return now.every((track, i) => sameTrack(had[i], track)) ? had : now;
}
