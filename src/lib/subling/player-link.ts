import { invoke } from "@tauri-apps/api/core";
import type { PlayerBridge, PlayerSnapshot, TrackInfo } from "@/lib/player/bridge";
import { xtreamConnections } from "@/lib/iptv/xtream";
import { getPlaybackBuffered, getPlaybackPosition } from "@/lib/player/playback-clock";
import { embeddedSubIndex, getCuesAnySource, resolveReadableUrl } from "@/lib/subtitles/extract";
import { fetchAndParse, type SubCue } from "@/lib/subtitles/parser";
import { toSrt } from "@/lib/subtitles/serialize";
import type { OverlayStatus, PlayerPort, SublingWindow } from "./host";
import { MadeSession, type MadePlayer } from "./made";
import { madeTexts, mayDownloadSpeech } from "./made-texts";
import { cutAudio, cutFrame, embeddedLines, macEars, type MediaSource } from "./native";
import { pictureRect, trackAddress, tracksForSubling } from "./player-tracks";

/**
 * Harbor's player for Subling's overlay. Speaks the messages of Subling's own mpv bridge
 * (public/subling/mac/mpv-glue.js): the clock, the subtitles, the picture's place, and back:
 * seeks, pauses, speed, and pictures and sound for cards.
 */

export type LinkInput = {
  bridge: PlayerBridge;
  mediaId: string;
  title: string;
  source: MediaSource;
  live: boolean;
  offersMade: boolean;
  seekTo: (sec: number) => void;
  playPauseToggle: () => void;
};

const TICK_MS = 250;
const STATUS_EVERY = 2;
const LOOK_AHEAD_SEC = 480;
const SEEK_SETTLED_SEC = 1.5;
/** A frame this close to now comes from the screen, without opening the stream again. */
const ON_SCREEN_SEC = 0.6;

export class SublingPlayerLink implements PlayerPort {
  private snap: PlayerSnapshot | null = null;
  private timer: ReturnType<typeof setInterval>;
  private unsubscribe: () => void;
  private ready = false;
  private ticks = 0;
  private seekGoal: number | null = null;
  private sentMedia = "";
  private sentTracks = "";
  private sentRect = "";
  private texts = new Map<string, Promise<string>>();
  private aheadUntil = { key: "", sec: 0, busy: false };
  private lastLine = "";
  private languages = { learning: "", native: "" };
  private made: MadeSession | null = null;

  constructor(
    private frame: () => SublingWindow | null,
    private input: () => LinkInput,
    private box: () => { width: number; height: number },
    private onStatus: (status: OverlayStatus) => void,
    /** The picture has another place or size. */
    private onPicture: () => void,
  ) {
    this.unsubscribe = input().bridge.subscribe((snap) => this.onSnapshot(snap));
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  get title(): string {
    return this.input().title;
  }

  offersMade(): boolean {
    return this.input().offersMade;
  }

  close(): void {
    this.made?.stop();
    clearInterval(this.timer);
    this.unsubscribe();
  }

  private send(message: object): unknown {
    return this.frame()?.__slMpv?.recv(message);
  }

  // ---------------------------------------------------------------- Harbor → Subling

  private onSnapshot(snap: PlayerSnapshot): void {
    const before = this.snap;
    this.snap = snap;
    if (!this.ready) return;
    if (before?.status !== snap.status || before?.rate !== snap.rate) this.sendState();
    if (before?.subText !== snap.subText) void this.sendLine();
    if (before?.subtitleTracks !== snap.subtitleTracks) this.sendTracks();
  }

  private tick(): void {
    if (!this.ready || !this.snap) return;
    this.sendMedia();
    this.sendRect();
    this.sendState();
    if (this.ticks++ % STATUS_EVERY === 0) {
      const status = this.frame()?.__slHarbor?.status();
      if (status) {
        this.languages = { learning: status.learning, native: status.native };
        this.onStatus(status);
      }
      this.sendTracks();
      void this.lookAhead();
    }
  }

  private playing(): boolean {
    return this.snap?.status === "playing";
  }

  /** 0 for live TV: its length grows as it plays, and Subling tells live from that. */
  private duration(): number {
    return this.input().live ? 0 : (this.snap?.durationSec ?? 0);
  }

  private sendMedia(): void {
    const snap = this.snap;
    const { mediaId, title } = this.input();
    const duration = this.duration();
    if (!snap || (!duration && !snap.firstFrameReady)) return;
    const key = `${mediaId}|${duration}|${snap.videoWidth}x${snap.videoHeight}`;
    if (key === this.sentMedia) return;
    if (!this.sentMedia.startsWith(`${mediaId}|`)) this.sentTracks = "";
    this.sentMedia = key;
    this.send({
      t: "media",
      id: mediaId,
      title,
      duration,
      w: snap.videoWidth,
      h: snap.videoHeight,
      time: getPlaybackPosition(),
      paused: !this.playing(),
    });
  }

  private sendState(): void {
    const snap = this.snap;
    if (!snap) return;
    const time = getPlaybackPosition();
    const settled =
      this.seekGoal !== null &&
      !snap.buffering &&
      Math.abs(time - this.seekGoal) < SEEK_SETTLED_SEC;
    if (settled) this.seekGoal = null;
    this.send({
      t: "state",
      time,
      // Waiting for data: Subling's clock stands still too.
      paused: !this.playing() || snap.buffering,
      speed: snap.rate,
      duration: this.duration(),
      restart: settled,
      eof: snap.status === "ended",
    });
  }

  private sendRect(): void {
    const rect = this.picturePlace();
    const key = JSON.stringify(rect);
    if (key === this.sentRect) return;
    this.sentRect = key;
    this.send({ t: "rect", ...rect });
    this.onPicture();
  }

  private media(): MediaSource {
    const { bridge, source } = this.input();
    return bridge.getLoadedMediaSource?.() ?? source;
  }

  /** A subtitle inside a stream: only its lines near the playhead are read. */
  private readsAsPlayed(track: TrackInfo): boolean {
    return trackAddress(track) === null && /^https?:/i.test(this.media().url);
  }

  private key(track: TrackInfo): string {
    let hash = 0;
    for (const char of trackAddress(track) ?? track.id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
    return `${track.id}-${(hash >>> 0).toString(36)}`;
  }

  private async text(track: TrackInfo): Promise<string> {
    const { bridge, source } = this.input();
    let cues: SubCue[] = [];
    if (track.selected) {
      const found = await getCuesAnySource(bridge, source.url, source.headers);
      if (found.ok) cues = found.source.cues;
    } else {
      const address = await resolveReadableUrl(trackAddress(track) ?? "");
      if (address) cues = await fetchAndParse(address, { lang: track.lang });
    }
    const delay = track.selected ? (this.snap?.subDelaySec ?? 0) : 0;
    return toSrt(
      delay ? cues.map((c) => ({ ...c, start: c.start + delay, end: c.end + delay })) : cues,
    );
  }

  private sendTracks(): void {
    const snap = this.snap;
    if (!snap || !this.sentMedia) return;
    const { mediaId } = this.input();
    const tracks = tracksForSubling(snap.subtitleTracks, this.languages);
    const live = tracks.find((track) => track.selected && this.readsAsPlayed(track));
    const key = [mediaId, snap.subDelaySec, ...tracks.map((t) => this.key(t))].join("|");
    if (key === this.sentTracks) return;
    this.sentTracks = key;
    this.lastLine = "";
    this.aheadUntil = { key: "", sec: 0, busy: false };
    const describe = (track: TrackInfo, text?: string) => ({
      key: `${this.key(track)}:${snap.subDelaySec}`,
      lang: track.lang ?? "",
      title: track.title ?? track.label,
      text,
    });
    const list = tracks.map((track) => describe(track));
    const liveKey = live ? describe(live).key : null;
    // Harbor's subtitles off: an empty list takes Subling's line away.
    this.send({ t: "tracks", media: mediaId, list, liveKey });
    for (const [index, track] of tracks.entries()) {
      if (track === live) continue;
      const { key: trackKey } = list[index];
      if (!this.texts.has(trackKey)) this.texts.set(trackKey, this.text(track));
      this.texts
        .get(trackKey)!
        .then((text) => {
          if (this.sentTracks !== key) return;
          list[index] = describe(track, text);
          this.send({ t: "tracks", media: mediaId, list, liveKey });
        })
        // Read again the next time the list changes.
        .catch(() => this.texts.delete(trackKey));
    }
    void this.sendLine();
  }

  private liveTrack(): TrackInfo | null {
    const track = this.snap?.subtitleTracks.find((t) => t.selected);
    return track && this.readsAsPlayed(track) ? track : null;
  }

  /** The line on screen, of a subtitle inside the stream. */
  private async sendLine(): Promise<void> {
    const text = this.snap?.subText;
    if (!text || !this.liveTrack()) return;
    const { mediaId } = this.input();
    const times = await this.lineTimes();
    // Another line came meanwhile, with a call of its own.
    if (!times || this.snap?.subText !== text || this.input().mediaId !== mediaId) return;
    const line = `${times.start}|${text}`;
    if (line === this.lastLine) return;
    this.lastLine = line;
    this.send({ t: "sub", media: mediaId, text, ...times });
  }

  /**
   * When the line on screen starts and ends. Asked of the player itself: around a jump its
   * separate events still carry the times of the line before.
   */
  private async lineTimes(): Promise<{ start: number; end?: number } | null> {
    const { bridge } = this.input();
    const { readProp } = bridge;
    if (!readProp) return { start: this.snap?.subStartSec || getPlaybackPosition() };
    const read = (name: string) => readProp(name).catch(() => null);
    for (let attempt = 0; attempt < 4; attempt++) {
      const before = await read("sub-text");
      const [start, end] = [await read("sub-start"), await read("sub-end")].map(Number);
      if (before && before === (await read("sub-text")))
        return start > 0 || end > 0 ? { start, end: end > start ? end : undefined } : null;
      await new Promise((done) => setTimeout(done, 80));
    }
    return null;
  }

  /** The next minutes of that subtitle, so the list, translations and "next line" work. */
  private async lookAhead(): Promise<void> {
    const track = this.liveTrack();
    const snap = this.snap;
    if (!track || !snap || this.input().live) return;
    const key = this.sentTracks;
    const now = getPlaybackPosition();
    const ahead = this.aheadUntil;
    if (ahead.busy) return;
    const covered = ahead.key === key && now > ahead.sec - LOOK_AHEAD_SEC && now < ahead.sec - 60;
    if (covered) return;
    const from = Math.max(0, now - 30);
    this.aheadUntil = { key, sec: from + LOOK_AHEAD_SEC, busy: true };
    const lines = await embeddedLines(
      this.media(),
      embeddedSubIndex(snap.subtitleTracks, track.id),
      from,
      LOOK_AHEAD_SEC,
    ).catch(() => []);
    if (this.sentTracks !== key) return;
    this.aheadUntil = { ...this.aheadUntil, busy: false };
    for (const line of lines) {
      const at = { start: line.start + snap.subDelaySec, end: line.end + snap.subDelaySec };
      this.send({ t: "sub", media: this.input().mediaId, text: line.text, ...at });
    }
  }

  /** Harbor's bars: the top one measured from the picture, the bottom one from the window. */
  chrome(shown: boolean, top: number, bottom: number): void {
    const fromPicture = Math.max(0, top - this.picturePlace().y);
    this.frame()?.__slHarbor?.chrome({ shown, top: fromPicture, bottom });
  }

  private audio(): { index: number; lang?: string } {
    const tracks = this.snap?.audioTracks.filter((track) => !track.external) ?? [];
    const at = tracks.findIndex((track) => track.selected);
    return { index: Math.max(0, at), lang: tracks[at]?.lang };
  }

  private picturePlace() {
    const snap = this.snap;
    return pictureRect(this.box(), {
      width: snap?.videoSourceWidth || snap?.videoWidth || 0,
      height: snap?.videoSourceHeight || snap?.videoHeight || 0,
    });
  }

  /** True when the pointer is over something of Subling's, which then takes the clicks. */
  pointer(x: number, y: number, inside: boolean): boolean {
    return this.ready && this.send({ t: "mouse", x, y, inside }) === true;
  }

  /** One of Subling's few keys that come before Harbor's while it shows subtitles. */
  wantsKey({ key, code, shiftKey, altKey }: KeyboardEvent): boolean {
    return this.frame()?.__slHarbor?.wants({ key, code, shiftKey, altKey }) ?? false;
  }

  pressKey({ key, code, shiftKey, altKey }: KeyboardEvent): boolean {
    return this.frame()?.__slHarbor?.key({ key, code, shiftKey, altKey }) ?? false;
  }

  // ---------------------------------------------------------------- Subling → Harbor

  async capture(): Promise<string> {
    return `data:image/jpeg;base64,${await this.picture(getPlaybackPosition(), 1280)}`;
  }

  private async picture(time: number, maxW: number): Promise<string> {
    const native = this.input().bridge.capabilities().engine === "mpv";
    if (native && Math.abs(getPlaybackPosition() - time) < ON_SCREEN_SEC) {
      const url = await invoke<string>("mpv_screenshot_data_url").catch(() => null);
      const small = url && (await shrink(url, maxW));
      if (small) return small;
    }
    return await cutFrame(this.media(), time, maxW);
  }

  /**
   * Subtitles made from the sound, asked for over the video (public/subling/host/overlay.js).
   * Gives back how to stop.
   */
  listen(language: string, asked: boolean, tell: (message: object) => void): () => void {
    this.made?.stop();
    const { bridge } = this.input();
    const player: MadePlayer = {
      picture: () => {
        const snap = this.snap;
        return {
          live: this.input().live,
          position: getPlaybackPosition(),
          duration: snap?.durationSec ?? 0,
          buffered: getPlaybackBuffered(),
          paused: snap?.status === "paused",
          waiting: !!snap?.buffering,
          broken: snap?.status === "error",
        };
      },
      media: () => this.media(),
      audio: () => this.audio(),
      startTime: async () =>
        Number(await bridge.readProp?.("demuxer-start-time").catch(() => null)) || 0,
      connections: () =>
        xtreamConnections(this.media().url, AbortSignal.timeout(4000)).catch(() => null),
      mayDownload: (wanted) => mayDownloadSpeech(wanted, asked),
    };
    const session = new MadeSession(macEars, player, madeTexts, tell);
    this.made = session;
    void session.start(language, asked);
    return () => session.stop();
  }

  async handle(op: string, message: Record<string, unknown>): Promise<unknown> {
    const { bridge, seekTo, playPauseToggle } = this.input();
    switch (op) {
      case "ready":
        this.ready = true;
        this.sentMedia = this.sentTracks = this.sentRect = "";
        this.tick();
        return true;
      case "seek":
        this.seekGoal = Number(message.time);
        seekTo(this.seekGoal);
        return true;
      case "pause":
        if (this.playing() === Boolean(message.on)) playPauseToggle();
        return true;
      case "speed":
        bridge.setRate(Number(message.value));
        return true;
      case "frame":
        return { data: await this.picture(Number(message.time), Number(message.maxW)) };
      case "audio": {
        const { index } = this.audio();
        const { start, end } = message;
        return {
          data: await cutAudio(this.media(), Number(start), Number(end), index),
          ext: "ogg",
        };
      }
      default:
        return null;
    }
  }
}

async function shrink(url: string, maxW: number): Promise<string | null> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(maxW, image.naturalWidth);
  canvas.height = Math.round((image.naturalHeight * canvas.width) / image.naturalWidth);
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1] ?? null;
}
