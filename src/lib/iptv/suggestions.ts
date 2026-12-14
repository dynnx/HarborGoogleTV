import { materializePlaylistEntry, newPlaylistId, type StoredPlaylist } from "./playlist-entry";

/**
 * Free channel lists Harbor can suggest. Nothing is added until the viewer says
 * yes to one. The first three are the free, ad-supported services' own streams,
 * listed by a community project with a matching guide. iptv-org is the open
 * directory sites like iptv-web.app are built on: bigger, kept by volunteers,
 * and some of its links are always down.
 */
export type LiveSuggestion = {
  id: string;
  name: string;
  pitch: string;
  /** Said before adding: where the channels come from. */
  source: string;
  sourceVars?: Record<string, string>;
  nameVars?: Record<string, string>;
  url: string;
};

const SERVICES =
  "https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/main/playlists/";
const DIRECTORY = "https://iptv-org.github.io/iptv/";

const FROM_SERVICE =
  "The channels stream from {name}, with its ads. The list is kept up to date by a community project, not by {name} or Harbor.";
const FROM_VOLUNTEERS =
  "These are public streams listed by volunteers at iptv-org. Harbor doesn't check them: some won't play, some may not be licensed where you live, and some connections aren't encrypted.";

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** `region` is a two-letter country code: the viewer's own country gets its list. */
export function liveSuggestions(region: string): LiveSuggestion[] {
  const service = (id: string, name: string, pitch: string, file: string): LiveSuggestion => ({
    id,
    name,
    pitch,
    source: FROM_SERVICE,
    sourceVars: { name },
    url: SERVICES + file,
  });
  const list = [
    service(
      "pluto",
      "Pluto TV",
      "Over 400 US channels with a full guide: movies, shows, news, anime and some sports.",
      "plutotv_us.m3u",
    ),
    service(
      "samsung",
      "Samsung TV Plus",
      "Over 500 US channels with a full guide. You don't need a Samsung TV.",
      "samsungtvplus_us.m3u",
    ),
    service(
      "roku",
      "The Roku Channel",
      "Over 200 US channels. The guide is sometimes empty. You don't need a Roku.",
      "roku_all.m3u",
    ),
  ];
  if (/^[a-z]{2}$/i.test(region)) {
    const code = region.toLowerCase();
    list.push({
      id: "iptv-org-country",
      name: "{country} channels",
      nameVars: { country: countryName(region.toUpperCase()) },
      pitch: "Local, news and public channels from iptv-org, the open list. Some won't play.",
      source: FROM_VOLUNTEERS,
      // The directory files the United Kingdom under "uk".
      url: `${DIRECTORY}countries/${code === "gb" ? "uk" : code}.m3u`,
    });
  }
  list.push(
    {
      id: "iptv-org-sports",
      name: "Sports channels",
      pitch:
        "Free sports channels from around the world, from iptv-org. About half played when tried.",
      source: FROM_VOLUNTEERS,
      url: `${DIRECTORY}categories/sports.m3u`,
    },
    {
      id: "iptv-org-news",
      name: "World news channels",
      pitch: "Over 1,000 news channels from around the world, from iptv-org. Some won't play.",
      source: FROM_VOLUNTEERS,
      url: `${DIRECTORY}categories/news.m3u`,
    },
  );
  return list;
}

/** None for a kid: Harbor can't tell what the channels show. */
export function offeredSuggestions(
  region: string,
  held: readonly { url: string }[],
  kid: boolean,
): LiveSuggestion[] {
  if (kid) return [];
  const urls = new Set(held.map((p) => p.url));
  return liveSuggestions(region).filter((s) => !urls.has(s.url));
}

export function suggestionPlaylist(suggestion: LiveSuggestion, name: string): StoredPlaylist {
  return materializePlaylistEntry(newPlaylistId(), {
    name,
    kind: "m3u",
    url: suggestion.url,
    epgUrl: "",
    xtream: { server: "", username: "", password: "" },
  });
}
