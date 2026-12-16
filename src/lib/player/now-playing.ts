import type { PlayerSrc } from "@/lib/view";

export type NowPlaying = { title: string; subtitle: string; artUrl: string | null };

/** What the system shows for what plays: Control Center, the lock screen, the media keys' popup. */
export function nowPlayingOf(
  src: Pick<PlayerSrc, "meta" | "episode" | "liveProgram">,
  live: boolean,
): NowPlaying {
  const { meta, episode, liveProgram } = src;
  if (live) {
    // The programme leads, as in the guide; without one, the channel.
    return {
      title: liveProgram || meta.name,
      subtitle: liveProgram ? meta.name : "",
      artUrl: meta.poster || meta.background || null,
    };
  }
  return {
    title: meta.name,
    subtitle: episode
      ? `S${episode.season} E${episode.episode}${episode.name ? ` · ${episode.name}` : ""}`
      : "",
    artUrl: episode?.still || meta.background || meta.poster || null,
  };
}
