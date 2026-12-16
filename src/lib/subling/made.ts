import { baseLanguage } from "./player-tracks";
import type { MediaSource } from "./native";

/**
 * Subtitles made from the sound, for a video without any (src-tauri/src/subling_made.rs listens,
 * public/subling/content/made.js makes lines of the words). The same stream is read a second time:
 * a film well ahead of the picture, so its lines are ready when they are said; live TV as it comes.
 *
 * The picture always comes first: reading waits while it is short of data, and stops for good
 * when it breaks off right after the second connection was made.
 */

export type Word = [text: string, start: number, end: number];

export type EarsEvent =
  | { type: "loading"; progress?: number }
  | { type: "ready" }
  | { type: "opened"; at: number }
  | { type: "read"; seconds: number; until: number }
  | { type: "words"; final: boolean; from: number; to: number; words: Word[] }
  | { type: "done" }
  | { type: "failed"; message: string };

export type EarsStart = {
  id: number;
  media: MediaSource;
  audioIndex: number;
  language: string;
  live: boolean;
  start: number;
  allow: number;
};

/** What this Mac can do for a language. `why`: "macos" (too old), "language" or "platform". */
export type EarsCheck = { ok?: boolean; installed?: boolean; why?: string };

export type Ears = {
  check(language: string): Promise<EarsCheck>;
  start(job: EarsStart, tell: (event: EarsEvent) => void): Promise<void>;
  allow(id: number, seconds: number): void;
  stop(id: number): void;
};

export type MadePicture = {
  live: boolean;
  position: number;
  duration: number;
  /** Seconds loaded past the position. */
  buffered: number;
  paused: boolean;
  /** Stands still for lack of data. */
  waiting: boolean;
  broken: boolean;
};

export type MadePlayer = {
  picture(): MadePicture;
  media(): MediaSource;
  /** The audio track being heard. */
  audio(): { index: number; lang?: string };
  /** Where the stream's own clock begins: the picture is counted from there. */
  startTime(): Promise<number>;
  /** Connections the channel's account allows, when that is known. */
  connections(): Promise<number | null>;
  /** May Apple's speech files for this language be downloaded? */
  mayDownload(language: string): Promise<boolean>;
};

export type MadeTexts = Record<
  "macos" | "language" | "otherSound" | "oneConnection" | "slow" | "noSound" | "stopped",
  (language: string) => string
>;

const TICK_MS = 100;
const AHEAD_SEC = 75;
/** Less than this read ahead, and the next part is fetched from where the last one ended. */
const SHORT_SEC = 20;
const FRESH_MS = 20_000;
const DRAFT_PAUSE_MS = 60;

type Range = { from: number; until: number };
type Heard = { words: Word[]; final: boolean; heard: number };

/**
 * Apple's drafts have no times inside and change as they grow: words that were there before keep
 * their place, new ones share the time since (Subling's offscreen/ears.js).
 */
export class DraftTimes {
  private words: Word[] = [];
  private dense: boolean;

  constructor(language: string) {
    this.dense = /^(ja|zh|yue|th)$/.test(baseLanguage(language));
  }

  of(text: string, now: number, from: number): Word[] {
    const parts = this.dense ? [...text] : (text.match(/\s*\S+/g) ?? []);
    const out = parts
      .slice(0, this.words.length)
      .map((part, i): Word => [part, this.words[i][1], this.words[i][2]]);
    const fresh = parts.slice(this.words.length);
    const each = this.dense ? 0.15 : 0.4;
    const start = Math.max(out.at(-1)?.[2] ?? from, now - fresh.length * each, 0);
    const step = Math.max(0.02, (now - start) / (fresh.length || 1));
    fresh.forEach((part, i) => out.push([part, start + i * step, start + (i + 1) * step]));
    this.words = out;
    return out;
  }

  clear(): void {
    this.words = [];
  }
}

/** How far the sound has been read without a hole, from a moment on. */
export function readUntil(ranges: Range[], from: number): number {
  let end = from;
  for (let found = true; found;) {
    found = false;
    for (const range of ranges) {
      if (range.from <= end + 0.5 && range.until > end + 0.01) {
        end = range.until;
        found = true;
      }
    }
  }
  return end;
}

let lastId = Date.now();

export class MadeSession {
  private id = 0;
  private closed = false;
  private language = "";
  private timer: ReturnType<typeof setInterval> | null = null;
  private draft: ReturnType<typeof setTimeout> | null = null;
  private drafts = new DraftTimes("");
  private base = 0;
  private shift = 0;
  private ranges: Range[] = [];
  private queue: Heard[] = [];
  private job = 0;
  private from = 0;
  private seconds = 0;
  private allowed = 0;
  private ended = false;
  private openedAt = 0;
  private startedAt = 0;
  private lostSince = 0;
  private hungrySince = 0;
  private hungryTimes = 0;

  private ears: Ears;
  private player: MadePlayer;
  private texts: MadeTexts;
  private tell: (message: object) => void;

  constructor(ears: Ears, player: MadePlayer, texts: MadeTexts, tell: (message: object) => void) {
    this.ears = ears;
    this.player = player;
    this.texts = texts;
    this.tell = tell;
  }

  /** `asked`: the person pressed the button, rather than having it on for every video. */
  async start(language: string, asked: boolean): Promise<void> {
    this.language = language;
    this.drafts = new DraftTimes(language);
    const check = await this.ears.check(language);
    if (this.closed) return;
    if (!check.ok) return this.fail(check.why === "language" ? "language" : "macos");
    const spoken = baseLanguage(this.player.audio().lang);
    if (spoken && spoken !== "und" && spoken !== baseLanguage(language)) {
      return asked ? this.fail("otherSound") : this.giveUp();
    }
    if (!check.installed && !(await this.player.mayDownload(language))) return this.giveUp();
    const { live } = this.player.picture();
    if (live && (await this.player.connections()) === 1) return this.fail("oneConnection");
    this.base = await this.player.startTime();
    if (this.closed) return;
    this.state("starting");
    this.listen(live ? 0 : this.player.picture().position);
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    if (this.draft) clearTimeout(this.draft);
    this.hush();
  }

  private hush(): void {
    if (this.id) this.ears.stop(this.id);
    this.id = 0;
  }

  private fail(why: keyof MadeTexts): void {
    this.stop();
    this.tell({ type: "error", message: this.texts[why](this.language) });
  }

  /** Nothing to say: the person said no, or this video is not one to write. */
  private giveUp(): void {
    this.stop();
    this.tell({ type: "off" });
  }

  private state(phase: string, more: object = {}): void {
    const { live } = this.player.picture();
    this.tell({
      type: "state",
      phase,
      engine: "mac",
      // A live line counts as finished once nothing changed in it for this long.
      settle: live ? 1.2 : 0,
      ...(phase === "listening" || phase === "done" ? { ahead: !live } : {}),
      ...more,
    });
  }

  private listen(from: number): void {
    this.hush();
    const { live } = this.player.picture();
    const id = (this.id = ++lastId);
    this.job++;
    this.drafts.clear();
    this.seconds = 0;
    this.allowed = AHEAD_SEC / 2;
    this.ended = false;
    this.startedAt = Date.now();
    this.openedAt = 0;
    this.from = from;
    const job = {
      id,
      media: this.player.media(),
      audioIndex: this.player.audio().index,
      language: this.language,
      live,
      start: from,
      allow: this.allowed,
    };
    const tell = (event: EarsEvent) => {
      if (this.id === id && !this.closed) this.on(event);
    };
    this.ears.start(job, tell).catch((error) => tell({ type: "failed", message: String(error) }));
  }

  /** The picture's time of a moment on the stream's own clock. */
  private place(stream: number): number {
    return stream - this.base + this.shift;
  }

  private on(event: EarsEvent): void {
    const { live } = this.player.picture();
    switch (event.type) {
      case "loading":
        return this.state("loading", { progress: event.progress });
      case "ready":
        return;
      case "opened": {
        this.openedAt = Date.now();
        const at = this.place(event.at);
        // A film may be silent at first: that part counts as read.
        this.ranges.push({ from: live ? at : Math.min(at, this.from), until: at });
        return this.state("listening");
      }
      case "read": {
        const until = this.place(event.until);
        const range = this.ranges.at(-1);
        const expected = (range?.until ?? until) + event.seconds - this.seconds;
        this.seconds = event.seconds;
        // An advert, or a channel that starts its clock again: a new stretch.
        if (!range || (live && Math.abs(until - expected) > 5))
          this.ranges.push({ from: until - 1, until });
        else range.until = Math.max(range.until, until);
        if (live) this.tell({ type: "heard", until });
        return;
      }
      case "words":
        return this.heard(event);
      case "done":
        this.ended = true;
        this.flush(Infinity);
        return this.state("done");
      case "failed": {
        // A channel can break off at any time; after a while of listening it is worth another try.
        const listened = this.openedAt && Date.now() - this.openedAt > 30_000;
        if (live && listened) return this.listen(0);
        return this.fail(this.openedAt ? "stopped" : "noSound");
      }
    }
  }

  private heard(event: Extract<EarsEvent, { type: "words" }>): void {
    if (this.draft) clearTimeout(this.draft);
    const words = event.words.map(([text, a, b]): Word => [text, this.place(a), this.place(b)]);
    const [from, to] = [this.place(event.from), this.place(event.to)];
    if (event.final) {
      this.drafts.clear();
      this.queue = this.queue.filter((item) => item.final);
      this.queue.push({ words, final: true, heard: to });
      return this.flush();
    }
    // They come a word at a time in a burst: the last of it is used.
    this.draft = setTimeout(() => {
      const timed = this.drafts.of(words.map(([text]) => text).join(""), to, from);
      this.queue = this.queue.filter((item) => item.final);
      this.queue.push({ words: timed, final: false, heard: to });
      this.flush();
    }, DRAFT_PAUSE_MS);
  }

  /** A film's words go out at once. Live ones wait until the picture is there: it runs a bit behind. */
  private flush(until?: number): void {
    const { live, position } = this.player.picture();
    const due = until ?? (live ? position + 0.3 : Infinity);
    while (this.queue.length && this.queue[0].heard <= due) {
      const { words, final, heard } = this.queue.shift()!;
      this.tell({ type: "text", words, final, heard, job: this.job, loose: live });
    }
  }

  private allow(seconds: number): void {
    if (seconds === this.allowed || (seconds > 0 && Math.abs(seconds - this.allowed) < 1)) return;
    this.allowed = seconds;
    this.ears.allow(this.id, seconds);
  }

  private tick(): void {
    const picture = this.player.picture();
    if (this.guard(picture)) return;
    if (!this.openedAt) return;
    if (picture.live) this.followLive(picture);
    else if (!this.hungrySince) this.followFilm(picture);
    this.flush();
  }

  private followLive({ position, buffered }: MadePicture): void {
    const range = this.ranges.at(-1);
    if (!range) return;
    const known = position > range.from - 8 && position < range.until + 30;
    this.allow(this.seconds + Math.max(0, AHEAD_SEC - (known ? range.until - position : 0)));
    if (known) {
      this.lostSince = 0;
      return;
    }
    // The two clocks simply differ: both connections are at the live edge, so the picture is as
    // far behind the end of the sound as it has data waiting.
    this.lostSince ||= Date.now();
    if (Date.now() - this.lostSince < 6000) return;
    const by = position + buffered - range.until;
    this.shift += by;
    this.lostSince = 0;
    this.ranges = [{ from: range.from + by, until: range.until + by }];
    for (const item of this.queue) {
      item.heard += by;
      item.words = item.words.map(([text, a, b]) => [text, a + by, b + by]);
    }
  }

  private followFilm({ position, duration }: MadePicture): void {
    const until = readUntil(this.ranges, position);
    const reading = this.ranges.at(-1);
    if (reading && Math.abs(until - reading.until) < 1) {
      if (!this.ended) this.allow(this.seconds + Math.max(0, AHEAD_SEC - (until - position)));
      // The sound broke off long before the end.
      if (!this.ended || this.seconds < 5) return;
    }
    const wanted = until - position < SHORT_SEC && (!(duration > 0) || until < duration - 3);
    // A place that was not read yet, or the end of a part that was. One try at a time.
    if (wanted && (this.seconds > 0 || Date.now() - this.startedAt > FRESH_MS)) this.listen(until);
  }

  /** True when the sound gave way to the picture. */
  private guard({ live, waiting, paused, broken, buffered }: MadePicture): boolean {
    const fresh = this.openedAt > 0 && Date.now() - this.openedAt < FRESH_MS;
    if (broken) {
      if (live && fresh) this.fail("oneConnection");
      else if (!live) this.giveUp();
      return true;
    }
    if (!waiting || paused) {
      if (live || buffered > 8) this.hungrySince = 0;
      return false;
    }
    if (!this.hungrySince) {
      this.hungrySince = Date.now();
      this.hungryTimes++;
      if (!live && this.openedAt) this.allow(0);
    }
    // Every jump waits for a moment.
    if (Date.now() - this.hungrySince < 2500) return false;
    if (live ? !fresh : this.hungryTimes <= 3) return false;
    this.fail(live ? "oneConnection" : "slow");
    return true;
  }
}
