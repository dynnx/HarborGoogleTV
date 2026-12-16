import { userAgentForChannel } from "./playlists-store";
import type { IptvChannel } from "./types";

export function headersFromChannel(ch: IptvChannel): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  // The channel's own wins; the one set for its playlist covers the rest.
  const ua =
    ch.attrs["vlcopt-user-agent"] || ch.attrs["http-user-agent"] || userAgentForChannel(ch.id);
  const ref = ch.attrs["vlcopt-referrer"] || ch.attrs["http-referrer"];
  const cookie = ch.attrs["vlcopt-cookie"];
  if (ua) out["User-Agent"] = ua;
  if (ref) out["Referer"] = ref;
  if (cookie) out["Cookie"] = cookie;
  return Object.keys(out).length > 0 ? out : undefined;
}
