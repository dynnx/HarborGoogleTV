import type { SiteDetails, SiteStream } from "@/lib/addon-formats/grayjay";

/** One thing the player can open: a stream, with its sound beside it when the site splits them. */
export type SiteChoice = { id: string; label: string; stream: SiteStream; sound: SiteStream | null };
export type WhyNot = "browser" | "protected" | "format" | "nothing";

const playable = (s: SiteStream): boolean =>
  (s.kind === "hls" || s.kind === "video" || s.kind === "audio") &&
  !s.throughPlugin &&
  !s.needsBrowser &&
  /^https?:\/\//i.test(s.url);

const isMp4 = (s: SiteStream): boolean =>
  /mp4|m4a|aac/i.test(`${s.container} ${s.codec}`) || /\.(mp4|m4a)(\?|$)/i.test(s.url);

function bestSound(list: SiteStream[], beside: SiteStream | null): SiteStream | null {
  const rank = (s: SiteStream) =>
    (s.original ? 8 : 0) + (s.priority ? 4 : 0) + (beside && isMp4(beside) === isMp4(s) ? 2 : 0);
  return (
    [...list].filter(playable).sort((a, b) => rank(b) - rank(a) || b.bitrate - a.bitrate)[0] ?? null
  );
}

/** Best first. An HLS address holds every quality at once, so it counts as 1080 unless it says. */
export function siteChoices(details: SiteDetails): SiteChoice[] {
  const separate = details.audio.length > 0;
  const height = (s: SiteStream) => s.height || (s.kind === "hls" ? 1080 : 0);
  const rank = (s: SiteStream) => (s.live ? 4 : 0) + (s.kind === "hls" ? 2 : 0) + (isMp4(s) ? 1 : 0);
  const choices: SiteChoice[] = [];
  const seen = new Set<string>();
  const sorted = details.streams
    .filter((s) => playable(s) && s.kind !== "audio")
    .sort(
      (a, b) =>
        Number(b.live ?? false) - Number(a.live ?? false) ||
        Number(b.priority) - Number(a.priority) ||
        height(b) - height(a) ||
        rank(b) - rank(a) ||
        b.bitrate - a.bitrate,
    );
  for (const stream of sorted) {
    const sound = separate && stream.kind === "video" ? bestSound(details.audio, stream) : null;
    const label =
      stream.kind === "hls" && !stream.height
        ? "Auto"
        : stream.height
          ? `${stream.height}p`
          : stream.name || "Auto";
    if (seen.has(label)) continue;
    seen.add(label);
    choices.push({ id: `${choices.length}`, label, stream, sound });
  }
  if (!choices.length) {
    const stream = bestSound(
      [...details.audio, ...details.streams.filter((s) => s.kind === "audio")],
      null,
    );
    if (stream) choices.push({ id: "0", label: "Sound", stream, sound: null });
  }
  return choices;
}

export function whyNotPlayable(details: SiteDetails): WhyNot {
  const all = [...details.streams, ...details.audio];
  if (all.some((s) => s.needsBrowser)) return "browser";
  if (all.some((s) => s.kind === "protected")) return "protected";
  return all.length ? "format" : "nothing";
}

/** Two addresses as the one mpv opens, kept in step and seekable. Each length is in bytes, so
 *  nothing inside an address can be read as a command. */
export function joinedAddress(video: string, audio: string): string {
  const part = (url: string) =>
    `!new_stream;!no_clip;!no_chapters;%${new TextEncoder().encode(url).length}%${url}`;
  return `edl://${part(video)};${part(audio)}`;
}
