import type { SiteDetails, SiteStream } from "@/lib/addon-formats/grayjay";
import { assertSafeUrl } from "@/lib/manga/plugins/host-http";
import { exoAvailable } from "@/lib/player/exo-video";
import { registerStreamProxy } from "@/lib/stream-proxy";
import { prepareSubtitleBytes } from "@/lib/subtitles/prepare";
import type { PlayerSrc } from "@/lib/view";
import { USER_AGENT } from "./http";
import { askSite } from "./runtime";
import { joinedAddress, type SiteChoice } from "./streams";

const MAX_INSIDE_SUBTITLES = 8;

async function subtitlesOf(
  siteId: string,
  details: SiteDetails,
  signal: AbortSignal,
): Promise<NonNullable<PlayerSrc["subtitles"]>> {
  const name = (lang: string, label: string, index: number) => ({
    lang: lang || label || undefined,
    id: `site-${index}`,
  });
  const out: NonNullable<PlayerSrc["subtitles"]> = [];
  for (const s of details.subtitles) {
    if (!s.inside) {
      if (/^https?:\/\//i.test(s.url)) out.push({ url: s.url, ...name(s.language, s.name, s.index) });
      continue;
    }
    if (out.length >= MAX_INSIDE_SUBTITLES) continue;
    try {
      const text = await askSite<string>(
        siteId,
        "subtitle",
        { session: details.session, index: s.index },
        signal,
      );
      const ready = await prepareSubtitleBytes(
        `subtitle-${s.index}.vtt`,
        new TextEncoder().encode(text),
        { language: s.language || undefined },
      );
      out.push({ url: ready.playableUrl, trustedSource: true, ...name(s.language, s.name, s.index) });
    } catch {
      if (signal.aborted) throw signal.reason;
      // One bad track shouldn't keep the video from playing.
    }
  }
  return out;
}

function headersOf(stream: SiteStream): Record<string, string> {
  const headers: Record<string, string> = { ...stream.headers };
  if (!Object.keys(headers).some((name) => name.toLowerCase() === "user-agent"))
    headers["User-Agent"] = USER_AGENT;
  return headers;
}

/** The TV's player knows a playlist by its address only, so one that hides it gets a note. */
function named(url: string, stream: SiteStream): string {
  return stream.kind === "hls" && exoAvailable() && !/m3u8/i.test(url)
    ? `${url.split("#")[0]}#.m3u8`
    : url;
}

/** The player's address for one video. Picture and sound apart may each need headers of their own,
 *  and mpv sends one set for both, so each goes through Harbor's relay. The relay also asks in
 *  pieces where a site refuses to send the whole file at once. */
async function addressOf({
  stream,
  sound,
}: SiteChoice): Promise<Pick<PlayerSrc, "url" | "headers" | "proxySessionId">> {
  const video = assertSafeUrl(stream.url);
  if (!sound) return { url: named(video, stream), headers: headersOf(stream) };
  const audio = assertSafeUrl(sound.url);
  try {
    const [picture, voice] = await Promise.all([
      registerStreamProxy(video, headersOf(stream)),
      registerStreamProxy(audio, headersOf(sound)),
    ]);
    return { url: joinedAddress(named(picture.url, stream), voice.url), proxySessionId: picture.sessionId };
  } catch {
    return { url: joinedAddress(named(video, stream), audio), headers: headersOf(stream) };
  }
}

/** What the player opens for one video. Its id keeps it out of the library and Continue Watching. */
export async function sitePlayerSrc(
  site: { id: string; name: string },
  details: SiteDetails,
  choice: SiteChoice,
  signal: AbortSignal,
): Promise<PlayerSrc> {
  const picture = details.pictures.at(-1)?.url;
  return {
    meta: {
      id: `vod:site:${site.id}:${details.id || details.url}`,
      type: "tv",
      name: details.name || site.name,
      poster: picture,
      background: picture,
    },
    ...(await addressOf(choice)),
    title: details.name || site.name,
    subtitle: details.author?.name || site.name,
    notWebReady: true,
    isLive: details.live,
    subtitles: await subtitlesOf(site.id, details, signal),
    suppressCloudSync: true,
    startFromZero: true,
  };
}
