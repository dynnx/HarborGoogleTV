import type { CastDevice } from "./devices";
import { dlnaMime, isAudio, type CastMedia } from "./media";
import { readState, type CastPlayer, type CastTools } from "./player";
import { CastProblem, unreachable } from "./problem";
import { escapeXml, readUpnpClock, upnpClock, xmlTag } from "./text";

const INSTANCE = "<InstanceID>0</InstanceID>";
const VOLUME_STEP = 5;

class UpnpRefusal extends CastProblem {
  readonly code: string;
  constructor(text: string, vars: Record<string, string>) {
    super(text, vars);
    this.code = vars.code;
  }
}

// The UPnP answers a viewer can do something about.
const REFUSALS: Record<string, string> = {
  "701": "{name} can't do that right now.",
  "704": "{name} is busy with another app.",
  "705": "{name} is busy with another app.",
  "710": "{name} can't jump around in this stream.",
  "711": "{name} can't jump around in this stream.",
  "714": "{name} can't play this kind of file. Try another source.",
  "716": "{name} couldn't fetch this stream. Try another source.",
};

/** What the TV is told about the film. Some play nothing without the name of a profile. */
export function didl(media: CastMedia, mime: string, vendor: CastDevice["vendor"]): string {
  const { live, title, url } = media;
  let kind = live ? "object.item.videoItem.videoBroadcast" : "object.item.videoItem";
  if (isAudio(mime)) kind = "object.item.audioItem.musicTrack";
  let profile = "";
  if (live && mime === "video/mpeg") {
    profile = "MPEG_TS";
    if (vendor === "sony") profile = "AVC_TS_HD_60_AC3_ISO";
    if (vendor === "panasonic") profile = "MPEG_TS_SD_NA";
  } else if (!live && mime === "video/mp4" && vendor === "sony") {
    profile = "AVC_MP4_MP_HD_AC3";
  }
  const extra = `${profile && `DLNA.ORG_PN=${profile};`}DLNA.ORG_OP=${live ? "00" : "01"};DLNA.ORG_CI=0;DLNA.ORG_FLAGS=01700000000000000000000000000000`;
  return (
    '<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:sec="http://www.sec.co.kr/">' +
    '<item id="0" parentID="-1" restricted="1">' +
    `<dc:title>${escapeXml(title)}</dc:title><upnp:class>${kind}</upnp:class>` +
    `<res protocolInfo="http-get:*:${escapeXml(mime)}:${extra}">${escapeXml(url)}</res>` +
    "</item></DIDL-Lite>"
  );
}

export async function startDlna(
  { wire, wait }: CastTools,
  device: CastDevice,
  media: CastMedia,
  served: string,
): Promise<CastPlayer> {
  const { name, vendor } = device;
  const order = async (service: string, url: string, action: string, body = INSTANCE) => {
    const type = `urn:schemas-upnp-org:service:${service}:1`;
    const reply = await wire.http({
      method: "POST",
      url,
      ms: 6000,
      headers: {
        "Content-Type": 'text/xml; charset="utf-8"',
        SOAPAction: `"${type}#${action}"`,
      },
      body:
        '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
        `<s:Body><u:${action} xmlns:u="${type}">${body}</u:${action}></s:Body></s:Envelope>`,
    });
    if (reply.status === 0) throw unreachable(reply.body, name);
    if (reply.status >= 300) {
      const code = xmlTag(reply.body, "errorCode") ?? String(reply.status);
      throw new UpnpRefusal(REFUSALS[code] ?? "{name} refused this (answer {code}).", {
        name,
        code,
      });
    }
    return reply.body;
  };
  const tell = (action: string, body?: string) =>
    order("AVTransport", device.control, action, body);
  const seek = async (seconds: number): Promise<void> => {
    await tell("Seek", `${INSTANCE}<Unit>REL_TIME</Unit><Target>${upnpClock(seconds)}</Target>`);
  };
  const play = async (): Promise<void> => {
    await tell("Play", `${INSTANCE}<Speed>1</Speed>`);
  };
  const status: CastPlayer["status"] = async () => {
    const where = await tell("GetPositionInfo").catch(() => "");
    const what = await tell("GetTransportInfo");
    return {
      state: readState(xmlTag(what, "CurrentTransportState")),
      failed: xmlTag(what, "CurrentTransportStatus")?.toUpperCase() === "ERROR_OCCURRED",
      position: readUpnpClock(xmlTag(where, "RelTime")) ?? undefined,
      duration: readUpnpClock(xmlTag(where, "TrackDuration")) || undefined,
    };
  };

  if (vendor === "sony") {
    await tell("Stop").catch(() => {});
    await wait(200);
  }
  const about = didl(media, dlnaMime(media.url, served, media.live), vendor);
  await tell(
    "SetAVTransportURI",
    `${INSTANCE}<CurrentURI>${escapeXml(media.url)}</CurrentURI><CurrentURIMetaData>${escapeXml(about)}</CurrentURIMetaData>`,
  );
  if (vendor === "sony" || vendor === "panasonic") await wait(400);
  try {
    await play();
  } catch (error) {
    // Some start a new film by themselves, and then refuse to be told to.
    const busy = error instanceof UpnpRefusal && error.code === "701";
    const state = busy ? (await status().catch(() => null))?.state : null;
    if (state !== "playing" && state !== "buffering") throw error;
  }
  if (!media.live && media.position > 1) {
    await wait(1200);
    await seek(media.position).catch(async () => {
      await wait(700);
      await seek(media.position).catch(() => {});
    });
  }

  const { volume } = device;
  const channel = `${INSTANCE}<Channel>Master</Channel>`;
  return {
    play,
    pause: async () => void (await tell("Pause")),
    seek,
    status,
    stop: async () => void (await tell("Stop")),
    volume: volume
      ? async (step) => {
          const now = await order("RenderingControl", volume, "GetVolume", channel);
          const level = Number(xmlTag(now, "CurrentVolume") ?? 0) + step * VOLUME_STEP;
          const next = Math.min(100, Math.max(0, level));
          await order(
            "RenderingControl",
            volume,
            "SetVolume",
            `${channel}<DesiredVolume>${next}</DesiredVolume>`,
          );
        }
      : undefined,
  };
}
