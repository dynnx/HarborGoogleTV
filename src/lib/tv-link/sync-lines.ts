import type { CustomList } from "@/lib/custom-lists";
import type { StoredFavorite } from "@/lib/iptv/favorites";
import type { GroupPrefs } from "@/lib/iptv/group-order";
import type { IptvChannel } from "@/lib/iptv/types";
import type { LocalCwEntry } from "@/lib/local-cw";
import type { MangaReadingPrefs } from "@/lib/manga/reading-prefs";
import type { Settings } from "@/lib/settings";
import { esportsTeamKey, type FollowedEsportsTeam } from "@/lib/sports/esports-followed-teams";
import type { SportsFavourites } from "@/lib/sports/favourites";
import type { TwitchChannel } from "@/lib/sports/live-alerts";
import type { LocalEntry } from "@/lib/watchlist";
import { publicArtwork } from "./monitor";
import { one, type Json, type SyncLine } from "./sync";
import { cleanNumber, cleanText } from "./types";

/** The stores behind the table, so tests can stand in for them. */
export type SyncStores = {
  settings: () => Settings;
  update: (patch: Partial<Settings>) => void;
  sports: () => SportsFavourites;
  saveSports: (next: SportsFavourites) => void;
  /** Leagues this app knows. */
  league: (key: string) => { group: string } | undefined;
  esports: () => FollowedEsportsTeam[];
  toggleEsports: (team: FollowedEsportsTeam) => void;
  twitch: () => TwitchChannel[];
  toggleTwitch: (channel: TwitchChannel) => void;
  manga: () => MangaReadingPrefs;
  saveManga: (patch: Partial<MangaReadingPrefs>) => void;
  /** Keys of the channel lists by their id here; null until worked out. */
  playlists: () => Map<string, string> | null;
  channels: (playlistId: string) => IptvChannel[];
  favorites: () => Iterable<StoredFavorite>;
  toggleFavorite: (channel: IptvChannel) => void;
  groups: () => Record<string, GroupPrefs>;
  saveGroups: (playlistId: string, next: GroupPrefs) => void;
  lists: () => CustomList[];
  putList: (id: string, next: { name: string; items: CustomList["items"] } | null) => void;
  watchlist: () => LocalEntry[];
  setWatchlist: (entry: { id: string; type: string; name: string; poster?: string }, on: boolean) => void;
  watching: () => LocalCwEntry[];
  saveWatching: (entry: LocalCwEntry) => void;
  clearWatching: (id: string) => void;
  /** The title on screen, whose place belongs to this device until it is closed. */
  playing: () => string | null;
};

type Bag = Record<string, Json>;

const bag = (value: Json): Bag =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};
const tail = (key: string): string => key.slice(key.indexOf("|") + 1);

/** A team's badge, as long as its address holds nothing private. */
function badge(value: unknown): string {
  const text = cleanText(value, 400);
  if (!text) return "";
  try {
    const url = new URL(text);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

// The same league under two names. The phone's name is the shared one.
const SHARED_LEAGUE: Record<string, string> = { PREM_RUGBY: "PREMRUGBY" };
const OWN_LEAGUE: Record<string, string> = { PREMRUGBY: "PREM_RUGBY" };
const sharedLeague = (key: string): string => SHARED_LEAGUE[key] ?? key;
const ownLeague = (key: string): string => OWN_LEAGUE[key] ?? key;

// One switch on the phone, a league each here.
const CALENDARS: Record<string, string[]> = {
  skating: ["FIGURE_SKATING", "SPEED_SKATING", "SHORT_TRACK"],
  snow: ["SNOWBOARD", "ALPINE_CALENDAR", "BIATHLON_CALENDAR"],
};
const CALENDAR_LEAGUES = new Set(Object.values(CALENDARS).flat());

/** Shared name of a row, and this app's. */
const ROWS: Record<string, string> = {
  live: "live",
  watch: "watch",
  highlights: "highlights",
  esports: "esports",
  upcoming: "coming",
  christmas: "christmas",
  playoffs: "playoffs",
};

const LANGUAGE_CODES =
  "en ja ko zh es pt fr de it ru pl nl sv no da fi tr ar hi th vi id uk hu cs el he ro ta te ml kn bn mr gu pa ur ms tl fa bg sr hr sk sl lt lv et is ca".split(
    " ",
  );
let names: Map<string, string> | null = null;

/** This app keeps languages by name, the others by code. */
function languageNames(): Map<string, string> {
  if (names) return names;
  names = new Map();
  const english = new Intl.DisplayNames(["en"], { type: "language" });
  for (const code of LANGUAGE_CODES) names.set(code, english.of(code) ?? code);
  return names;
}

export function languageCode(name: string): string | null {
  const wanted = name.trim().toLowerCase();
  for (const [code, label] of languageNames())
    if (label.toLowerCase() === wanted || code === wanted) return code;
  return null;
}

const languageCodes = (list: string[]): Json =>
  list.flatMap((name) => languageCode(name) ?? []).slice(0, 10);

function languageList(value: Json): string[] {
  return (Array.isArray(value) ? value : [])
    .flatMap((code) => (typeof code === "string" ? (languageNames().get(code) ?? []) : []))
    .slice(0, 10);
}

export function channelKey(channel: { id: string; tvgId: string | null; name: string }): string {
  const stream = /::xt::(\d+)$/.exec(channel.id);
  if (stream) return `x:${stream[1]}`;
  return channel.tvgId ? `t:${channel.tvgId}` : `n:${channel.name.trim().toLowerCase()}`;
}

/**
 * Everything kept the same on a paired iPhone, one line each. To add a setting, add a line
 * with `pref`, or with `one` when it needs translating; the iPhone and Apple TV tables
 * (LinkSyncTable.swift) use the same key.
 */
export function syncLines(stores: SyncStores): SyncLine[] {
  const s = stores.settings;

  const pref = <K extends keyof Settings>(key: string, name: K, start: Settings[K] & Json) =>
    one(
      key,
      start,
      () => s()[name] as Json,
      (value) => {
        if (value === null) stores.update({ [name]: start } as Partial<Settings>);
        else if (typeof value === typeof start)
          stores.update({ [name]: value } as Partial<Settings>);
      },
    );

  const languages = (
    key: string,
    name: "preferredAudioLangs" | "preferredSubLangs",
    start: string[],
  ) =>
    one(
      key,
      languageCodes(start),
      () => languageCodes(s()[name]),
      (value) => {
        const next = value === null ? start : languageList(value);
        if (next.length > 0 || (Array.isArray(value) && value.length === 0))
          stores.update({ [name]: next });
      },
    );

  return [
    pref("pref|skipIntro", "autoSkipIntro", false),
    pref("pref|skipRecap", "autoSkipRecap", false),
    pref("pref|skipCredits", "autoSkipOutro", false),
    pref("pref|autoPlayNext", "autoPlayNextEpisode", true),
    pref("pref|hideSpoilers", "hideSpoilers", false),
    pref("pref|subtitlesOff", "subtitlesOffByDefault", false),
    languages("pref|audioLanguages", "preferredAudioLangs", ["English", "Japanese"]),
    languages("pref|subtitleLanguages", "preferredSubLangs", ["English"]),
    pref("sports.only", "sportsOnlyMyTeams", false),
    ...rowLines(stores),
    ...sportsLines(stores),
    ...mangaLines(stores),
    ...liveLines(stores),
    ...titleLines(stores),
  ];
}

function rowLines(stores: SyncStores): SyncLine[] {
  return Object.entries(ROWS).map(([row, own]) =>
    one(
      `sports.hidden|${row}`,
      false,
      () => stores.settings().sportsHiddenRows.includes(own),
      (hidden) => {
        const rest = stores.settings().sportsHiddenRows.filter((id) => id !== own);
        stores.update({ sportsHiddenRows: hidden === true ? [...rest, own] : rest });
      },
    ),
  );
}

function sportsLines(stores: SyncStores): SyncLine[] {
  const leagues = () => stores.settings().sportsLeagues;
  const chose = () => stores.sports().personalized === true || leagues().length > 0;
  const saveLeagues = (next: string[]) => {
    const unique = [...new Set(next)];
    stores.saveSports({ ...stores.sports(), personalized: true, leagues: unique });
    stores.update({ sportsLeagues: unique });
  };
  return [
    one("sports.chosen", false, chose, (value) => {
      if (value === true && !chose())
        stores.saveSports({ ...stores.sports(), personalized: true });
    }),
    {
      key: "team|",
      read: () =>
        Object.fromEntries(
          stores.sports().teams.map(({ id, leagueKey, group, name, abbr, logo }) => {
            const key = sharedLeague(leagueKey);
            return [
              `team|${key}|${id}`,
              { id, leagueKey: key, group, name, abbr, logo: badge(logo) },
            ];
          }),
        ),
      // A badge that moved is not a change of who is followed.
      mark: (value) => [bag(value).leagueKey ?? null, bag(value).id ?? null],
      write: (changes) => {
        const held = stores.sports();
        let teams = held.teams;
        for (const [key, value] of Object.entries(changes)) {
          teams = teams.filter((t) => `team|${sharedLeague(t.leagueKey)}|${t.id}` !== key);
          const row = bag(value);
          const id = cleanText(row.id, 60);
          const leagueKey = ownLeague(cleanText(row.leagueKey, 60) ?? "");
          const name = cleanText(row.name, 120);
          const league = stores.league(leagueKey);
          if (value === null || !id || !name || !league) continue;
          const abbr = cleanText(row.abbr, 20) ?? "";
          const team = { id, leagueKey, group: league.group, name, abbr, logo: badge(row.logo) };
          teams = [...teams, team];
        }
        const home = Object.fromEntries(
          Object.entries(held.home).filter(([, id]) => teams.some((team) => team.id === id)),
        );
        stores.saveSports({ ...held, teams, home });
      },
    },
    {
      key: "league|",
      // The starter leagues are not a choice, so they are not sent as one.
      read: () =>
        Object.fromEntries(
          (chose() ? leagues() : [])
            .filter((key) => !CALENDAR_LEAGUES.has(key))
            .map((key, n) => [`league|${sharedLeague(key)}`, { n }]),
        ),
      // Dropping one league moves all others up, which nobody asked for.
      mark: () => 1,
      write: (changes) => {
        let next = [...leagues()];
        const added = Object.entries(changes)
          .filter(([, value]) => value !== null)
          .sort(([, a], [, b]) => (cleanNumber(bag(a).n) ?? 0) - (cleanNumber(bag(b).n) ?? 0));
        for (const key of Object.keys(changes))
          next = next.filter((held) => sharedLeague(held) !== tail(key));
        for (const [key] of added) {
          const own = ownLeague(tail(key));
          if (stores.league(own)) next.push(own);
        }
        if (next.length !== leagues().length || next.some((key) => !leagues().includes(key)))
          saveLeagues(next);
      },
    },
    ...Object.entries(CALENDARS).map(([sport, own]) =>
      one(
        `sports.calendar|${sport}`,
        false,
        () => leagues().some((key) => own.includes(key)),
        (value) => {
          const on = leagues().some((key) => own.includes(key));
          if ((value === true) === on) return;
          const rest = leagues().filter((key) => !own.includes(key));
          saveLeagues(value === true ? [...rest, ...own] : rest);
        },
      ),
    ),
    {
      key: "esports|",
      read: () =>
        Object.fromEntries(
          stores.esports().map(({ game, id, name, logo }) => [
            `esports|${game}|${esportsTeamKey(name)}`,
            { game, id, name, logo: badge(logo) },
          ]),
        ),
      mark: () => 1,
      write: (changes) => {
        for (const [key, value] of Object.entries(changes)) {
          const held = stores
            .esports()
            .find((team) => `esports|${team.game}|${esportsTeamKey(team.name)}` === key);
          if (value === null) {
            if (held) stores.toggleEsports(held);
            continue;
          }
          const row = bag(value);
          const name = cleanText(row.name, 120);
          if (held || !name) continue;
          stores.toggleEsports({
            game: key.split("|")[1] as FollowedEsportsTeam["game"],
            id: cleanText(row.id, 80) ?? "",
            name,
            logo: badge(row.logo),
          });
        }
      },
    },
    {
      key: "twitch|",
      read: () =>
        Object.fromEntries(stores.twitch().map(({ login, name }) => [`twitch|${login}`, { name }])),
      mark: () => 1,
      write: (changes) => {
        for (const [key, value] of Object.entries(changes)) {
          const login = tail(key);
          const followed = stores.twitch().some((channel) => channel.login === login);
          if (!/^[a-z0-9_]{3,25}$/.test(login) || followed === (value !== null)) continue;
          stores.toggleTwitch({ login, name: cleanText(bag(value).name, 60) ?? login });
        }
      },
    },
  ];
}

const MODES = ["paged", "double", "strip"] as const;

function mangaLines(stores: SyncStores): SyncLine[] {
  return [
    one(
      "manga.pref|language",
      "",
      () => stores.manga().language,
      (value) => {
        const language = value === null ? "" : cleanText(value, 12);
        if (language !== null) stores.saveManga({ language });
      },
    ),
    one(
      "manga.pref|autoNext",
      true,
      () => stores.manga().autoNext,
      (value) => stores.saveManga({ autoNext: value !== false }),
    ),
    {
      key: "manga.layout|",
      read: () => {
        const { modes, directions } = stores.manga();
        const out: Bag = {};
        for (const key of new Set([...Object.keys(modes), ...Object.keys(directions)])) {
          if (!key.startsWith("a:")) continue;
          const row: Bag = {};
          if (modes[key]) row.mode = modes[key];
          if (directions[key]) row.dir = directions[key];
          out[`manga.layout|${key}`] = row;
        }
        return out;
      },
      write: (changes) => {
        const modes = { ...stores.manga().modes };
        const directions = { ...stores.manga().directions };
        for (const [key, value] of Object.entries(changes)) {
          const series = tail(key);
          if (!/^a:\d+$/.test(series)) continue;
          const { mode, dir } = bag(value);
          const wanted = MODES.find((known) => known === mode);
          if (wanted) modes[series] = wanted;
          else delete modes[series];
          if (dir === "rtl" || dir === "ltr") directions[series] = dir;
          else if (value === null) delete directions[series];
        }
        stores.saveManga({ modes, directions });
      },
    },
  ];
}

function liveLines(stores: SyncStores): SyncLine[] {
  const ids = (key: string): string[] =>
    [...(stores.playlists() ?? [])].flatMap(([id, own]) => (own === key ? [id] : []));
  const parts = (key: string): [string, string] => {
    const rest = tail(key);
    const at = rest.indexOf("|");
    return [rest.slice(0, at), rest.slice(at + 1)];
  };
  return [
    {
      key: "live.fav|",
      retry: true,
      away: (key) => ids(parts(key)[0]).length === 0,
      read: () => {
        const keys = stores.playlists();
        if (!keys) return null;
        const out: Bag = {};
        let n = 0;
        for (const favorite of stores.favorites()) {
          const list = keys.get(favorite.sourceId);
          if (list && favorite.name)
            out[`live.fav|${list}|${channelKey(favorite)}`] = { name: favorite.name, n: n++ };
        }
        return out;
      },
      mark: () => 1,
      write: (changes) => {
        for (const [key, value] of Object.entries(changes)) {
          const [list, channel] = parts(key);
          const sources = ids(list);
          const held = [...stores.favorites()].filter(
            (favorite) => sources.includes(favorite.sourceId) && channelKey(favorite) === channel,
          );
          if (value === null) {
            for (const favorite of held) stores.toggleFavorite(asChannel(favorite));
            continue;
          }
          if (held.length > 0) continue;
          const name = cleanText(bag(value).name, 200) ?? "";
          for (const source of sources) {
            const all = stores.channels(source);
            const same = all.filter((item) => channelKey(item) === channel);
            const found =
              same.find((item) => item.name === name) ??
              same[0] ??
              (name ? all.find((item) => item.name === name) : undefined);
            if (found) {
              stores.toggleFavorite(found);
              break;
            }
          }
        }
      },
    },
    {
      key: "live.group|",
      retry: true,
      away: (key) => ids(parts(key)[0]).length === 0,
      read: () => {
        const keys = stores.playlists();
        if (!keys) return null;
        const out: Bag = {};
        for (const [source, prefs] of Object.entries(stores.groups())) {
          const list = keys.get(source);
          if (!list) continue;
          for (const group of new Set([...prefs.hidden, ...prefs.pinned]))
            out[`live.group|${list}|${group}`] = {
              hidden: prefs.hidden.includes(group),
              pinned: prefs.pinned.includes(group),
            };
        }
        return out;
      },
      write: (changes) => {
        for (const [key, value] of Object.entries(changes)) {
          const [list, group] = parts(key);
          if (!group) continue;
          for (const source of ids(list)) {
            const held = stores.groups()[source] ?? { pinned: [], hidden: [] };
            const { hidden, pinned } = bag(value);
            const without = (names: string[]) => names.filter((name) => name !== group);
            stores.saveGroups(source, {
              pinned: pinned === true ? [...without(held.pinned), group] : without(held.pinned),
              hidden: hidden === true ? [...without(held.hidden), group] : without(held.hidden),
            });
          }
        }
      },
    },
  ];
}

const asChannel = (favorite: StoredFavorite): IptvChannel => ({
  id: favorite.id,
  tvgId: favorite.tvgId,
  name: favorite.name,
  logo: favorite.logo,
  group: favorite.group,
  url: favorite.url,
  catchupSource: null,
  durationSec: null,
  attrs: {},
});

const isTitle = (id: string | null): id is string => !!id && !/[\s|]/.test(id);

function titleLines(stores: SyncStores): SyncLine[] {
  return [
    {
      key: "list|",
      read: () =>
        Object.fromEntries(
          stores.lists().map(({ id, name, items }) => [
            `list|${id.toLowerCase()}`,
            {
              name,
              items: items.flatMap((item) =>
                item.type === "manga"
                  ? []
                  : [
                      {
                        id: item.id,
                        type: item.type,
                        name: item.name,
                        poster: publicArtwork(item.poster) ?? "",
                      },
                    ],
              ),
            },
          ]),
        ),
      write: (changes) => {
        for (const [key, value] of Object.entries(changes)) {
          const held = stores.lists().find((list) => list.id.toLowerCase() === tail(key));
          if (value === null) {
            if (held) stores.putList(held.id, null);
            continue;
          }
          const row = bag(value);
          const name = cleanText(row.name, 120);
          if (!name || !Array.isArray(row.items)) continue;
          const known = new Map(held?.items.map((item) => [item.id, item]));
          const items = row.items.slice(0, 500).flatMap((raw): CustomList["items"] => {
            const item = bag(raw);
            const id = cleanText(item.id, 200);
            if (!isTitle(id)) return [];
            return [
              known.get(id) ?? {
                id,
                type: item.type === "series" ? "series" : "movie",
                name: cleanText(item.name, 200) ?? "",
                poster: publicArtwork(item.poster) ?? undefined,
                addedAt: Date.now(),
              },
            ];
          });
          // Manga on a list here has no place in the phone's, so it never comes back.
          const manga = held?.items.filter((item) => item.type === "manga") ?? [];
          stores.putList(held?.id ?? tail(key), { name, items: [...items, ...manga] });
        }
      },
    },
    {
      key: "watchlist|",
      when: (key) => stores.watchlist().find((entry) => entry.id === tail(key))?.addedAt,
      read: () =>
        Object.fromEntries(
          stores
            .watchlist()
            .filter((entry) => isTitle(entry.id))
            .map(({ id, type, name, poster }) => [
              `watchlist|${id}`,
              { type, name, poster: publicArtwork(poster) ?? "" },
            ]),
        ),
      mark: () => 1,
      write: (changes) => {
        for (const [key, value] of Object.entries(changes)) {
          const row = bag(value);
          const name = cleanText(row.name, 200);
          if (value !== null && !name) continue;
          stores.setWatchlist(
            {
              id: tail(key),
              type: row.type === "series" ? "series" : "movie",
              name: name ?? "",
              poster: publicArtwork(row.poster) ?? undefined,
            },
            value !== null,
          );
        }
      },
    },
    {
      key: "watch|",
      when: (key) =>
        stores.watching().find((entry) => key.startsWith(`watch|${entry.id}|`))?.t,
      read: () =>
        Object.fromEntries(
          stores
            .watching()
            .filter((entry) => isTitle(entry.id) && entry.durationMs > 0)
            .slice(0, 100)
            .map((entry) => [
              `watch|${entry.id}|${videoOf(entry)}`,
              {
                type: entry.type,
                name: entry.name,
                poster: publicArtwork(entry.poster) ?? "",
                position: Math.round(entry.positionMs / 1000),
                duration: Math.round(entry.durationMs / 1000),
              },
            ]),
        ),
      mark: (value) => Math.floor((cleanNumber(bag(value).position) ?? 0) / 15),
      write: (changes) => {
        // The next episode comes with the one before it taken off; that goes first.
        const order = Object.entries(changes).sort(
          ([, a], [, b]) => Number(a !== null) - Number(b !== null),
        );
        for (const [key, value] of order) {
          const at = key.lastIndexOf("|");
          const id = key.slice("watch|".length, at);
          const video = key.slice(at + 1);
          if (!isTitle(id) || stores.playing() === id) continue;
          if (value === null) {
            const held = stores.watching().find((entry) => entry.id === id);
            if (held && videoOf(held) === video) stores.clearWatching(id);
            continue;
          }
          const row = bag(value);
          const name = cleanText(row.name, 200);
          const position = cleanNumber(row.position) ?? -1;
          const duration = cleanNumber(row.duration) ?? 0;
          if (!name || position < 0 || duration <= 0 || position > duration) continue;
          const episode = /:(\d{1,5}):(\d{1,5})$/.exec(video);
          const flat = /^(?:kitsu|mal|anilist|anidb):\d+:(\d{1,5})$/.exec(video);
          stores.saveWatching({
            id,
            type: row.type === "series" ? "series" : "movie",
            name,
            poster: publicArtwork(row.poster) ?? undefined,
            ...(flat
              ? { season: 1, episode: Number(flat[1]) }
              : episode
                ? { season: Number(episode[1]), episode: Number(episode[2]) }
                : {}),
            ...(video ? { videoId: video } : {}),
            positionMs: position * 1000,
            durationMs: duration * 1000,
            t: Date.now(),
          });
        }
      },
    },
  ];
}

function videoOf(entry: LocalCwEntry): string {
  if (entry.videoId) return entry.videoId;
  if (entry.season === undefined || entry.episode === undefined) return entry.id;
  return /^(?:kitsu|mal|anilist|anidb):/.test(entry.id)
    ? `${entry.id}:${entry.episode}`
    : `${entry.id}:${entry.season}:${entry.episode}`;
}
