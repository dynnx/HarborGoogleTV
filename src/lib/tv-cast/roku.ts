import type { CastDevice } from "./devices";
import { rokuFormat, type CastMedia } from "./media";
import { readState, type CastPlayer, type CastTools } from "./player";
import type { CastHttp, CastHttpReply } from "./port";
import { CastProblem, unreachable } from "./problem";
import { xmlAttribute, xmlTag } from "./text";

// Roku's own player takes no streams from other apps any more; this free channel does.
const MEDIA_ASSISTANT = "782875";

const escape = (text: string): string =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

export async function startRoku(
  { wire }: CastTools,
  device: CastDevice,
  media: CastMedia,
  served: string,
): Promise<CastPlayer> {
  const { control, name } = device;
  const ask = async (method: CastHttp["method"], path: string): Promise<CastHttpReply> => {
    const reply = await wire.http({ method, url: control + path, ms: 6000 });
    if (reply.status === 0) throw unreachable(reply.body, name);
    return reply;
  };
  const press = async (key: string): Promise<void> => {
    const { status } = await ask("POST", `keypress/${key}`);
    if (status >= 300) throw refused(status);
  };
  const refused = (status: number) =>
    new CastProblem(
      status === 401 || status === 403
        ? "{name} takes no orders from other apps. On the Roku, open Settings, System, Advanced system settings, Control by mobile apps, and set Network access to Default."
        : "{name} refused this (answer {code}).",
      { name, code: String(status) },
    );

  const channel = await (async () => {
    const { status, body } = await ask("GET", "query/apps");
    if (status >= 300) throw refused(status);
    for (const [, id, title] of body.matchAll(/<app [^>]*?id="([^"]+)"[^>]*>([^<]*)<\/app>/g)) {
      if (id === MEDIA_ASSISTANT || /media assistant/i.test(title)) return id;
    }
    throw new CastProblem(
      "{name} needs the free Media Assistant channel for this. Add it from the Roku Channel Store, then try again.",
      { name },
    );
  })();

  const format = rokuFormat(media.url, served);
  const start =
    !media.live && media.position > 1 ? `&startMS=${Math.floor(media.position * 1000)}` : "";
  const launched = await ask(
    "POST",
    `launch/${channel}?u=${escape(media.url)}&t=v&k=(null)&videoName=${escape(media.title)}&videoFormat=${format}&streamformat=${format}${start}`,
  );
  if (launched.status >= 300) throw refused(launched.status);

  const status: CastPlayer["status"] = async () => {
    const { body } = await ask("GET", "query/media-player");
    const ms = (tag: string) => {
      const value = parseFloat(xmlTag(body, tag) ?? "");
      return Number.isFinite(value) ? value / 1000 : undefined;
    };
    return {
      state: readState(xmlAttribute(body, "player", "state")),
      failed: xmlAttribute(body, "player", "error")?.toLowerCase() === "true",
      position: ms("position"),
      duration: ms("duration") || undefined,
    };
  };
  // Its one key flips between the two, so look first or it does the opposite.
  const flip = async (to: "playing" | "paused"): Promise<void> => {
    if ((await status()).state !== to) await press("Play");
  };
  return {
    play: () => flip("playing"),
    pause: () => flip("paused"),
    volume: (step) => press(step > 0 ? "VolumeUp" : "VolumeDown"),
    status,
    stop: () => press("Home"),
  };
}
