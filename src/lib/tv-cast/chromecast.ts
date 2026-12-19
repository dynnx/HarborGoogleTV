import type { CastDevice } from "./devices";
import { chromecastMime, isAudio, type CastMedia } from "./media";
import { readState, type CastPlayer, type CastStatus, type CastTools } from "./player";
import type { CastLine } from "./port";
import { CastProblem, unreachable } from "./problem";

// Google's own player, on every Chromecast.
const PLAYER_APP = "CC1AD845";
const CONNECTION = "urn:x-cast:com.google.cast.tp.connection";
const RECEIVER = "urn:x-cast:com.google.cast.receiver";
const MEDIA = "urn:x-cast:com.google.cast.media";
const PLATFORM = "receiver-0";
const VOLUME_STEP = 0.05;

type Json = Record<string, unknown>;
type Waiting = { done: (reply: Json) => void; fail: (error: Error) => void };

const isJson = (value: unknown): value is Json => !!value && typeof value === "object";
const rows = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isJson) : []);
const number = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

export type ChromecastEars = {
  status: (status: CastStatus) => void;
  /** It went away by itself. */
  gone: (problem: CastProblem | null) => void;
};

export async function startChromecast(
  { wire, wait }: CastTools,
  device: CastDevice,
  media: CastMedia,
  served: string,
  ears: ChromecastEars,
): Promise<CastPlayer> {
  const { name } = device;
  const waiting = new Map<number, Waiting>();
  let line: CastLine;
  let asked = 0;
  let apps: Json[] = [];
  let level: number | undefined;
  let app: { transport: string; session: string } | null = null;
  let film: number | null = null;
  let latest: CastStatus = { state: null };
  let leaving = false;
  let over = false;

  const end = (problem: CastProblem | null) => {
    if (over) return;
    over = true;
    for (const { fail } of waiting.values()) fail(problem ?? unreachable("ended", name));
    waiting.clear();
    line?.close();
    if (!leaving) ears.gone(problem);
  };

  const heard = (namespace: string, from: string, payload: string) => {
    let m: Json;
    try {
      m = JSON.parse(payload) as Json;
    } catch {
      return;
    }
    if (namespace === CONNECTION && m.type === "CLOSE") {
      if (from === PLATFORM) end(unreachable("ended", name));
      else if (from === app?.transport) end(null);
      return;
    }
    if (namespace === RECEIVER && m.type === "RECEIVER_STATUS" && isJson(m.status)) {
      apps = rows(m.status.applications);
      level = number(isJson(m.status.volume) ? m.status.volume.level : null) ?? level;
      if (app && !apps.some((one) => one.sessionId === app?.session)) end(null);
    }
    if (namespace === MEDIA && m.type === "MEDIA_STATUS") readFilm(rows(m.status));
    const id = number(m.requestId);
    if (id) {
      waiting.get(id)?.done(m);
      waiting.delete(id);
    }
  };

  const readFilm = (all: Json[]) => {
    const one = all.find((row) => film === null || row.mediaSessionId === film);
    if (!one) {
      if (film !== null) ears.status((latest = { ...latest, state: "idle" }));
      return;
    }
    const why = one.playerState === "IDLE" ? one.idleReason : undefined;
    const about = isJson(one.media) ? number(one.media.duration) : undefined;
    latest = {
      state: readState(String(one.playerState)),
      position: number(one.currentTime),
      duration: about || latest.duration,
      failed: why === "ERROR",
      finished: why === "FINISHED" || why === "CANCELLED" || why === "INTERRUPTED",
    };
    if (film !== null) ears.status(latest);
  };

  const ask = (namespace: string, to: string, body: Json, ms: number): Promise<Json> => {
    if (over) return Promise.reject(unreachable("ended", name));
    const requestId = ++asked;
    return new Promise<Json>((done, fail) => {
      const timer = setTimeout(() => {
        waiting.delete(requestId);
        fail(unreachable("silent", name));
      }, ms);
      const settle =
        <T>(give: (value: T) => void) =>
        (value: T) => {
          clearTimeout(timer);
          give(value);
        };
      waiting.set(requestId, { done: settle(done), fail: settle(fail) });
      line.send(namespace, to, JSON.stringify({ ...body, requestId }));
    });
  };
  const greet = (to: string) =>
    line.send(CONNECTION, to, JSON.stringify({ type: "CONNECT", origin: {}, userAgent: "Pier" }));

  const open = () =>
    wire.open(device.host, device.port, {
      heard,
      closed: (why) => end(unreachable(why, name)),
    });
  // One that sleeps often drops the first try.
  line = await open()
    .catch(async () => {
      await wait(500);
      return open();
    })
    .catch((error: Error) => {
      throw unreachable(error.message, name);
    });

  const stop = async (): Promise<void> => {
    if (over) return;
    leaving = true;
    const sessionId = app?.session;
    if (sessionId) await ask(RECEIVER, PLATFORM, { type: "STOP", sessionId }, 3000).catch(() => {});
    end(null);
  };

  try {
    greet(PLATFORM);
    const launched = await ask(RECEIVER, PLATFORM, { type: "LAUNCH", appId: PLAYER_APP }, 20_000);
    if (launched.type !== "RECEIVER_STATUS") {
      throw new CastProblem("{name} couldn't start its player. It may be busy with another app.", {
        name,
      });
    }
    // The first answer may still name the app that was there before.
    for (let look = 0; ; look++) {
      const mine = apps.find((one) => one.appId === PLAYER_APP && one.transportId && one.sessionId);
      if (mine) {
        app = { transport: String(mine.transportId), session: String(mine.sessionId) };
        break;
      }
      if (look === 40) throw unreachable("silent", name);
      await wait(300);
      await ask(RECEIVER, PLATFORM, { type: "GET_STATUS" }, 3000).catch(() => {});
      if (over) throw unreachable("ended", name);
    }
    greet(app.transport);

    const contentType = chromecastMime(media.url, served);
    const poster = /^https?:/.test(media.poster ?? "") ? { images: [{ url: media.poster }] } : {};
    const loaded = await ask(
      MEDIA,
      app.transport,
      {
        type: "LOAD",
        sessionId: app.session,
        autoplay: true,
        ...(!media.live && media.position > 0.5 ? { currentTime: media.position } : {}),
        media: {
          contentId: media.url,
          contentType,
          streamType: media.live ? "LIVE" : "BUFFERED",
          metadata: { metadataType: isAudio(contentType) ? 3 : 1, title: media.title, ...poster },
        },
      },
      30_000,
    );
    if (loaded.type !== "MEDIA_STATUS") {
      throw new CastProblem(
        loaded.type === "LOAD_CANCELLED"
          ? "{name} stopped loading this. Another app may have taken it over."
          : "{name} can't play this source. MKV, HEVC, AC3 and DTS often fail on a Chromecast; an MP4 or HLS source usually works.",
        { name },
      );
    }
    film = number(rows(loaded.status)[0]?.mediaSessionId) ?? null;
  } catch (error) {
    await stop();
    throw error;
  }

  const order = async (type: string, more: Json = {}): Promise<void> => {
    if (!app || film === null) throw unreachable("ended", name);
    const reply = await ask(MEDIA, app.transport, { type, mediaSessionId: film, ...more }, 8000);
    if (reply.type === "INVALID_REQUEST" || reply.type === "INVALID_PLAYER_STATE") {
      throw new CastProblem("{name} can't do that right now.", { name });
    }
  };
  return {
    play: () => order("PLAY"),
    pause: () => order("PAUSE"),
    seek: (seconds) => order("SEEK", { currentTime: Math.max(0, seconds) }),
    volume: async (step) => {
      if (level === undefined) await ask(RECEIVER, PLATFORM, { type: "GET_STATUS" }, 3000);
      level = Math.min(1, Math.max(0, (level ?? 0.5) + step * VOLUME_STEP));
      await ask(RECEIVER, PLATFORM, { type: "SET_VOLUME", volume: { level } }, 5000);
    },
    status: async () => {
      await order("GET_STATUS");
      return latest;
    },
    stop,
  };
}
