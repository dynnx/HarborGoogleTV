import type { TrackInfo } from "@/lib/player/bridge";
import type { RemotePlaybackBinding } from "@/lib/remote/session";
import type { SkipSegment } from "@/lib/skip-intro/types";
import type { LinkTyping } from "./control";
import { answer, refuse, type LinkAnswer } from "./types";

type Track = { id: string; label: string; selected: boolean };

/** Everything a phone shows about the player but the clock. */
type Facts = {
  sessionId: string;
  metaId: string;
  type: string;
  videoId: string | null;
  title: string;
  subtitle: string | null;
  artwork: string | null;
  isLive: boolean;
  paused: boolean;
  buffering: boolean;
  duration: number;
  rate: number;
  hasNext: boolean;
  skipLabel: string | null;
  error: string | null;
  audio: Track[];
  subtitles: Track[];
  subling: { available: boolean; enabled: boolean };
};

export type Opening = { title: string; poster: string | null };

const SKIP_LABEL: Record<string, string> = {
  intro: "Skip Intro",
  recap: "Skip Recap",
  ad: "Skip Ad",
};

const IMAGE_HOSTS = new Set([
  "image.tmdb.org",
  "images.metahub.space",
  "episodes.metahub.space",
  "live.metahub.space",
  "cdn.myanimelist.net",
  "s4.anilist.co",
  "media.kitsu.app",
  "media.kitsu.io",
  "artworks.thetvdb.com",
  "assets.fanart.tv",
  "i.ytimg.com",
]);

/**
 * The address without its query, if it is on a well-known public image host. Rated
 * posters and media servers put a key in the address, so nothing else passes.
 */
export function publicArtwork(address: unknown): string | null {
  if (typeof address !== "string") return null;
  try {
    const url = new URL(address);
    if (url.username || url.password || url.port || !IMAGE_HOSTS.has(url.hostname)) return null;
    return `https://${url.hostname}${url.pathname}`;
  } catch {
    return null;
  }
}

function artworkOf(binding: RemotePlaybackBinding): string | null {
  const src = binding.src!;
  const imdb = src.imdbId ?? (/^tt\d+$/.test(src.meta.id) ? src.meta.id : null);
  return (
    publicArtwork(src.meta.poster) ??
    publicArtwork(src.meta.background) ??
    (imdb ? `https://images.metahub.space/poster/medium/${imdb}/img` : null)
  );
}

/** Track titles come from files and addons. One that carries an address is cut off there. */
function tracks(list: TrackInfo[]): Track[] {
  return list.slice(0, 60).map((track) => {
    const label = track.label || track.title || track.lang || "Track";
    return {
      id: track.id,
      label: label.split("://")[0].slice(0, 120),
      selected: track.selected,
    };
  });
}

type MonitorDeps = {
  binding: () => RemotePlaybackBinding | null;
  position: () => number;
  skip: () => SkipSegment | null;
  stop: () => void;
  typing?: () => LinkTyping | null;
  /** What the phone shows this as. */
  kind?: string;
  now?: () => number;
};

/**
 * What is playing, with a number that moves on every change a remote should hear
 * about (play, pause, a jump, tracks, the title) but not on each tick of the clock.
 */
export class LinkMonitor {
  // Starts from the clock, so a phone that followed before a relaunch never
  // mistakes old for current.
  private rev = Math.floor(Date.now() / 1000) % 1_000_000_000;
  private facts = "";
  private typing: LinkTyping | null = null;
  private typingFacts = "";
  private shown: Facts | null = null;
  private anchor: { position: number; at: number } | null = null;
  private opening: Opening | null = null;
  private openError: string | null = null;
  private session = { key: "", count: 0 };

  private readonly deps: MonitorDeps;

  constructor(deps: MonitorDeps) {
    this.deps = deps;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  setOpening(opening: Opening): void {
    this.opening = opening;
    this.openError = null;
    this.rev += 1;
  }

  finishOpening(error: string | null): void {
    if (!this.opening && !error) return;
    this.opening = null;
    this.openError = error;
    this.rev += 1;
  }

  isOpening(): boolean {
    return this.opening !== null;
  }

  revision(): number {
    this.sample();
    return this.rev;
  }

  /** The title playing now, whatever it is. */
  playing(): RemotePlaybackBinding | null {
    const binding = this.deps.binding();
    return binding?.src ? binding : null;
  }

  private read(): Facts | null {
    const binding = this.playing();
    const src = binding?.src;
    if (!binding || !src) return null;
    const { snap } = binding;
    const casting = binding.castDevice !== null;
    const isLive = src.meta.id.startsWith("iptv:");
    const key = `${src.meta.id}|${src.episode?.season}|${src.episode?.episode}|${src.url}`;
    if (key !== this.session.key) this.session = { key, count: this.session.count + 1 };
    const episode = src.episode;
    const skip = this.deps.skip();
    return {
      sessionId: `tv-${this.session.count}`,
      metaId: src.meta.id,
      type: isLive ? "tv" : src.meta.type,
      videoId: episode
        ? (episode.videoId ?? `${src.meta.id}:${episode.season}:${episode.episode}`)
        : src.meta.id,
      title: src.meta.name || src.title,
      subtitle: episode
        ? [`S${episode.season} E${episode.episode}`, episode.name].filter(Boolean).join(" · ")
        : null,
      artwork: artworkOf(binding),
      isLive,
      paused: casting ? !binding.castPlaying : snap.status === "paused",
      buffering: !casting && (snap.status === "loading" || snap.buffering),
      duration: isLive ? 0 : Math.round(snap.durationSec * 10) / 10,
      rate: snap.rate || 1,
      hasNext: Boolean(binding.hasNextEpisode),
      skipLabel: skip ? (SKIP_LABEL[skip.kind] ?? "Skip Credits") : null,
      error: snap.status === "error" ? "Playback stopped on the TV." : null,
      audio: tracks(snap.audioTracks),
      subtitles: tracks(snap.subtitleTracks),
      subling: { available: false, enabled: false },
    };
  }

  /** Reads the player and moves the number when something changed. */
  sample(): void {
    this.typing = this.deps.typing?.() ?? null;
    const typed = this.typing ? JSON.stringify(this.typing) : "";
    if (typed !== this.typingFacts) {
      this.typingFacts = typed;
      this.rev += 1;
    }
    const next = this.read();
    const now = this.now();
    const position = next ? this.deps.position() : 0;
    const json = next ? JSON.stringify(next) : "";
    const held = this.shown;
    let jumped = false;
    if (next && held && this.anchor) {
      const moving = !held.paused && !held.buffering;
      const expected =
        this.anchor.position + (moving ? ((now - this.anchor.at) / 1000) * held.rate : 0);
      jumped = Math.abs(position - expected) > 1.5;
    }
    if (json === this.facts && !jumped) return;
    this.facts = json;
    this.shown = next;
    this.anchor = next ? { position, at: now } : null;
    this.rev += 1;
  }

  state(): Record<string, unknown> {
    this.sample();
    const out: Record<string, unknown> = {
      rev: this.rev,
      player: null,
      // Tells the phone to draw a whole remote; Harbor on an Apple TV has no such keys.
      keys: true,
      kind: this.deps.kind ?? "googletv",
    };
    if (this.typing) out.typing = this.typing;
    if (this.opening) out.opening = this.opening;
    if (this.openError) out.openError = this.openError;
    if (this.shown)
      out.player = {
        ...this.shown,
        position: Math.round(this.deps.position() * 1000) / 1000,
        at: this.now(),
      };
    return out;
  }

  /** Null when done, else why not. */
  async perform(
    command: string,
    value: number | null,
    id: string | null,
  ): Promise<LinkAnswer | null> {
    const invalid = (message: string) => refuse(400, "invalid", message);
    const binding = this.playing();
    const facts = this.read();
    if (!binding || !facts) return refuse(409, "nothing-playing");
    const { bridge } = binding;
    const casting = binding.castDevice !== null;
    const pause = async (on: boolean) => {
      if (casting) await (on ? binding.pauseCast() : binding.playCast());
      else if (binding.room) {
        if (on !== facts.paused) binding.room.playPause();
      } else if (on) bridge?.pause();
      else await bridge?.play().catch(() => {});
    };
    const seek = async (to: number) => {
      const end = facts.duration > 0 ? facts.duration : to;
      const at = Math.max(0, Math.min(end, to));
      if (casting) await binding.seekCast(at);
      else if (binding.room) binding.room.seekTo(at);
      else bridge?.seek(at);
    };
    switch (command) {
      case "play":
        await pause(false);
        return null;
      case "pause":
        await pause(true);
        return null;
      case "toggle":
        await pause(!facts.paused);
        return null;
      case "stop":
        this.deps.stop();
        return null;
      case "next":
        if (!facts.hasNext) return invalid("There is no next episode.");
        binding.onNextEpisode?.();
        return null;
      case "skipSegment": {
        const segment = this.deps.skip();
        if (!segment) return invalid("There is nothing to skip right now.");
        await seek(segment.endSec);
        return null;
      }
      case "seek":
      case "skip":
        if (value === null) return invalid("A value is needed.");
        if (facts.isLive) return invalid("This cannot be moved.");
        await seek(command === "seek" ? value : this.deps.position() + value);
        return null;
      case "rate":
        if (value === null || value < 0.25 || value > 4)
          return invalid("A rate from 0.25 to 4 is needed.");
        if (facts.isLive) return invalid("Live TV plays at normal speed.");
        bridge?.setRate(value);
        return null;
      case "audio":
        if (!facts.audio.some((t) => t.id === id)) return invalid("Unknown audio track.");
        bridge?.setAudioTrack(id!);
        return null;
      case "subtitle":
        if (id && !facts.subtitles.some((t) => t.id === id))
          return invalid("Unknown subtitle track.");
        bridge?.setSubtitleTrack(id || null);
        return null;
      case "subling":
        return invalid("Subling is not available here.");
      default:
        return invalid("Unknown command.");
    }
  }
}

export function stateAnswer(monitor: LinkMonitor): LinkAnswer {
  return answer(monitor.state());
}
