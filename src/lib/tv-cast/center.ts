import { startChromecast } from "./chromecast";
import { readFound, type CastDevice } from "./devices";
import { startDlna } from "./dlna";
import { castRefusal, neededHeaders, type CastMedia } from "./media";
import type { CastPlayer, CastState, CastStatus, CastTools } from "./player";
import type { CastWire } from "./port";
import { CastProblem, castSaid, type CastSaid } from "./problem";
import { startRoku } from "./roku";

export type CastView = {
  devices: CastDevice[];
  looking: boolean;
  /** The TV a film is being sent to. */
  connecting: string | null;
  problem: CastSaid | null;
  /** The TV that plays now. */
  device: CastDevice | null;
  media: CastMedia | null;
  state: CastState;
  position: number;
  duration: number;
  canSeek: boolean;
  canVolume: boolean;
};

const NOTHING = {
  device: null,
  media: null,
  state: "idle",
  position: 0,
  duration: 0,
  canSeek: false,
  canVolume: false,
} as const;

/** TVs answer a call unreliably, so one that misses a few stays listed. */
const KEEP_MS = 45_000;
const REST_MS = 6000;
/** A TV that took the film but hasn't started it by now won't. */
const START_MS = 45_000;
const LOST_AFTER = 8;
/** After a jump a TV still tells the old moment for a while. */
const SETTLE_MS = 2500;

type Options = { now?: () => number; wait?: CastTools["wait"]; pollMs?: number };

/** Finds the TVs on the Wi-Fi and plays one film on one of them. */
export class CastCenter {
  private view: CastView = {
    devices: [],
    looking: false,
    connecting: null,
    problem: null,
    ...NOTHING,
  };
  private readonly listeners = new Set<() => void>();
  private readonly tools: CastTools;
  private readonly now: () => number;
  private readonly pollMs: number;
  private readonly seen = new Map<string, { device: CastDevice; at: number }>();
  private watchers = 0;
  private round = 0;
  private player: CastPlayer | null = null;
  private onEnded: ((position: number) => void) | null = null;
  /** Goes up with every film and every end, so what comes late from an old one is dropped. */
  private turn = 0;
  private started = 0;
  private hasPlayed = false;
  private idle = 0;
  private last = 0;
  private settled = 0;

  constructor(wire: CastWire, { now = Date.now, wait, pollMs = 1000 }: Options = {}) {
    this.now = now;
    this.pollMs = pollMs;
    this.tools = { wire, wait: wait ?? ((ms) => new Promise((done) => setTimeout(done, ms))) };
  }

  readonly read = (): CastView => this.view;

  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  private set(change: Partial<CastView>): void {
    this.view = { ...this.view, ...change };
    for (const fn of this.listeners) fn();
  }

  /** Keeps looking for TVs until the returned function is called. */
  watch(): () => void {
    this.watchers++;
    if (this.watchers === 1) void this.search();
    let on = true;
    return () => {
      if (!on) return;
      on = false;
      this.watchers--;
    };
  }

  /** Looks again now, because someone asked. */
  look(): void {
    this.set({ problem: null });
    void this.search();
  }

  private async search(): Promise<void> {
    const mine = ++this.round;
    while (mine === this.round && this.watchers > 0) {
      this.set({ looking: true });
      await this.find().catch(() => {});
      if (mine !== this.round) return;
      this.set({ looking: false });
      await this.tools.wait(REST_MS);
    }
  }

  private async find(): Promise<void> {
    const { wire } = this.tools;
    const found = await readFound(wire, await wire.find());
    const at = this.now();
    for (const device of found) this.seen.set(device.id, { device, at });
    for (const [id, one] of this.seen) {
      // The same TV under a better name or protocol replaces what was known at its address.
      const replaced = found.some(({ host }) => host === one.device.host) && one.at !== at;
      if (replaced || at - one.at > KEEP_MS) this.seen.delete(id);
    }
    const devices = [...this.seen.values()].map(({ device }) => device);
    this.set({ devices: devices.sort((a, b) => a.name.localeCompare(b.name)) });
  }

  /** Resolves true once the TV took the film; otherwise `problem` says why not. */
  async cast(
    media: CastMedia,
    device: CastDevice,
    onEnded: (position: number) => void,
  ): Promise<boolean> {
    if (this.view.connecting) return false;
    const refusal = castRefusal(media.url);
    if (refusal) {
      this.set({ problem: refusal });
      return false;
    }
    this.set({ connecting: device.id, problem: null });
    if (this.view.device) await this.stop();
    const mine = ++this.turn;
    try {
      const served = await this.askSource(media);
      const [player, on] = await this.start(device, media, served, mine);
      if (mine !== this.turn) {
        void player.stop().catch(() => {});
        this.set({ connecting: null });
        return false;
      }
      this.player = player;
      this.onEnded = onEnded;
      this.hasPlayed = false;
      this.idle = 0;
      this.started = this.now();
      this.settled = 0;
      this.last = media.live ? 0 : media.position;
      this.set({
        connecting: null,
        device: on,
        media,
        state: "buffering",
        position: this.last,
        duration: 0,
        canSeek: false,
        canVolume: !!player.volume,
      });
      void this.poll(mine);
      return true;
    } catch (error) {
      this.set({
        connecting: null,
        ...(mine === this.turn && { problem: castSaid(error, device.name) }),
      });
      return false;
    }
  }

  /** The type the source gives its stream, asked the way the TV will. */
  private async askSource(media: CastMedia): Promise<string> {
    const { status, type } = await this.tools.wire
      .probe(media.url)
      .catch(() => ({ status: 0, type: "" }));
    if (status === 401 || status === 403) {
      throw new CastProblem(
        neededHeaders(media.headers).length > 0
          ? "This source wants a sign-in that another TV can't send. Pick another source."
          : "This source doesn't let another TV open it. The link may have run out. Pick another source.",
      );
    }
    return type;
  }

  private async start(
    device: CastDevice,
    media: CastMedia,
    served: string,
    mine: number,
  ): Promise<[CastPlayer, CastDevice]> {
    if (device.kind === "roku") {
      return [await startRoku(this.tools, device, media, served), device];
    }
    if (device.kind === "dlna") {
      try {
        return [await startDlna(this.tools, device, media, served), device];
      } catch (error) {
        // It answered, so it is still where it was.
        if (error instanceof CastProblem && error.said.vars?.code) throw error;
        // Some move to another port after every film; look where this one is now.
        await this.find().catch(() => {});
        const fresh = this.seen.get(device.id)?.device;
        if (!fresh || fresh.control === device.control) throw error;
        return [await startDlna(this.tools, fresh, media, served), fresh];
      }
    }
    const player = await startChromecast(this.tools, device, media, served, {
      status: (status) => {
        if (mine === this.turn) this.take(status);
      },
      gone: (problem) => {
        if (mine === this.turn && this.view.device) this.end(problem?.said ?? null);
      },
    });
    return [player, device];
  }

  private async poll(mine: number): Promise<void> {
    let missed = 0;
    while (true) {
      await this.tools.wait(this.pollMs);
      if (mine !== this.turn || !this.player || !this.view.device) return;
      const { name, kind } = this.view.device;
      try {
        const status = await this.player.status();
        missed = 0;
        // A Chromecast already told it by itself.
        if (mine === this.turn && kind !== "chromecast") this.take(status);
      } catch {
        missed++;
      }
      if (mine !== this.turn) return;
      if (missed >= LOST_AFTER) {
        this.end({
          text: "Lost contact with {name}. It may be off or not on the Wi-Fi.",
          vars: { name },
        });
      } else if (!this.hasPlayed && this.now() - this.started > START_MS) {
        this.giveUp({
          text: "{name} took the stream but never started it. Try another source.",
          vars: { name },
        });
      }
    }
  }

  private take(status: CastStatus): void {
    const { device, media } = this.view;
    if (!device || !media) return;
    const { state, position, duration, failed, finished } = status;
    if (failed) {
      this.giveUp({
        text: "{name} couldn't play this source. Try another one.",
        vars: { name: device.name },
      });
      return;
    }
    if (state === "playing" || state === "paused") this.hasPlayed = true;
    this.idle = state === "idle" && this.hasPlayed ? this.idle + 1 : 0;
    // A TV may say it stopped for a moment while it jumps. Twice means it did.
    if (finished || this.idle >= 2) {
      this.end(null);
      return;
    }
    const change: Partial<CastView> = {};
    if (duration) change.duration = duration;
    if (position !== undefined && this.now() >= this.settled && state !== "idle") {
      change.position = position;
      if (position > 0) this.last = position;
    }
    if (state && state !== "idle") change.state = state;
    const length = change.duration ?? this.view.duration;
    change.canSeek = !!this.player?.seek && !media.live && length > 0;
    this.set(change);
  }

  private order(work: (player: CastPlayer) => Promise<void>): void {
    const { player, turn } = this;
    const name = this.view.device?.name ?? "";
    if (!player) return;
    this.set({ problem: null });
    work(player).catch((error) => {
      if (turn === this.turn) this.set({ problem: castSaid(error, name) });
    });
  }

  toggle(): void {
    if (this.view.state === "paused") this.play();
    else this.pause();
  }

  play(): void {
    if (!this.player) return;
    if (this.view.state === "paused") this.set({ state: "playing" });
    this.order((player) => player.play());
  }

  pause(): void {
    if (!this.player) return;
    this.set({ state: "paused" });
    this.order((player) => player.pause());
  }

  skip(seconds: number): void {
    this.seek(this.view.position + seconds);
  }

  seek(seconds: number): void {
    const { canSeek, duration } = this.view;
    if (!canSeek) return;
    const to = Math.min(Math.max(0, seconds), Math.max(0, duration - 1));
    this.last = to;
    this.settled = this.now() + SETTLE_MS;
    this.set({ position: to });
    this.order(async (player) => player.seek?.(to));
  }

  volume(step: 1 | -1): void {
    this.order(async (player) => player.volume?.(step));
  }

  /** Stops the film over there. Resolves at once with where it was. */
  async stop(): Promise<number> {
    const { player } = this;
    const at = this.last;
    this.end(null);
    await player?.stop().catch(() => {});
    return at;
  }

  private giveUp(problem: CastSaid): void {
    const { player } = this;
    this.end(problem);
    void player?.stop().catch(() => {});
  }

  private end(problem: CastSaid | null): void {
    if (!this.view.device) return;
    this.turn++;
    const { onEnded, last } = this;
    this.player = null;
    this.onEnded = null;
    this.set({ ...NOTHING, problem });
    onEnded?.(last);
  }
}
