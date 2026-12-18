import type { MetaType } from "@/lib/cinemeta";
import type { AddonField } from "@/lib/addon-formats/shared/text";

export type ForeignFormat = "seanime-stream" | "seanime-torrent" | "sora";
export type StreamPluginFormat =
  | "harbor"
  | "provider-script"
  | "android-extension"
  | ForeignFormat;
/** A repository may also list manga extensions, which install into the manga sources. */
export type StreamEntryFormat = StreamPluginFormat | "seanime-manga";

/** What an add-on made for another app needs kept beside its code. */
export type ForeignAddon = {
  manifestUrl: string;
  animeOnly: boolean;
  requiresConfig?: boolean;
  fields: AddonField[];
  module?: Record<string, unknown>;
};

/** One browsable row a plugin offers of its own, named the way the plugin names it. */
export type PluginCatalogue = {
  pluginId: string;
  pluginName: string;
  pluginIcon?: string;
  providerId: string;
  /** Present when the row came from a listing, which is the only place it is shown. */
  providerName?: string;
  type: MetaType;
  row: string;
};

export type NativeExtensionRef = {
  extensionId: string;
  providerIds: string[];
  file: string;
};

export type StreamRepoEntry = {
  id: string;
  name: string;
  version: string;
  entry: string;
  sha256?: string;
  icon?: string;
  description?: string;
  author?: string;
  lang: string[];
  types: string[];
  idPrefixes: string[];
  hosts: string[];
  settings: boolean;
  nsfw: boolean;
  enabled: boolean;
  platforms?: string[];
  minHarbor?: string;
  timeoutMs?: number;
  format: StreamEntryFormat;
  note?: string;
  foreign?: ForeignAddon;
};

export type StreamRepoRecord = {
  url: string;
  name: string;
  homepage?: string;
  format: StreamPluginFormat;
  entries: StreamRepoEntry[];
  /** How many it lists that Harbor can't run. */
  skipped?: number;
  checkedAt: number;
  error?: string | null;
};

export type PluginPrevious = {
  version: string;
  code: string;
  hash: string;
  etag?: string;
  foreign?: ForeignAddon;
};

export type InstalledStreamPlugin = {
  id: string;
  entryId: string;
  repoUrl: string;
  repoName: string;
  name: string;
  version: string;
  format: StreamPluginFormat;
  code: string;
  hash: string;
  etag?: string;
  native: NativeExtensionRef | null;
  icon?: string;
  description?: string;
  author?: string;
  lang: string[];
  types: string[];
  idPrefixes: string[];
  hosts: string[];
  learnedHosts: string[];
  limitHosts: boolean;
  settings: boolean;
  nsfw: boolean;
  enabled: boolean;
  repoDisabled: boolean;
  verified: boolean;
  incompatible: string | null;
  installedAt: number;
  updatedAt: number;
  timeoutMs?: number;
  previous: PluginPrevious | null;
  settingsValues: Record<string, string | boolean>;
  secretKeys: string[];
  autoPaused: boolean;
  failures: number;
  listed: boolean;
  filesChanged: boolean;
  updateVersion: string | null;
  foreign?: ForeignAddon;
};

export type StreamPluginSettingsField =
  | { type: "header"; label: string }
  | { type: "info"; label: string }
  | {
      type: "text";
      key: string;
      label: string;
      placeholder?: string;
      description?: string;
      isPassword?: boolean;
      defaultValue?: string;
    }
  | {
      type: "select";
      key: string;
      label: string;
      options: Array<{ label: string; value: string }>;
      defaultValue?: string;
      description?: string;
    }
  | { type: "toggle"; key: string; label: string; defaultValue?: boolean; description?: string };

export type StreamRequestContext = {
  imdbId: string | null;
  title: string;
  year: number | null;
  season: number | null;
  episode: number | null;
  absoluteEpisode: number | null;
};

/** The AniList entry a request is about, as anime add-ons number it: each season is its own. */
export type AnimeIdentity = {
  anilistId: number;
  malId: number;
  kitsuId: number;
  anidbId: number;
  titles: { english: string; romaji: string; native: string };
  synonyms: string[];
  format: string;
  status: string;
  episodeCount: number;
  /** Episodes that aired before this entry, when the show also counts them in one run. */
  absoluteOffset: number;
  startDate: { year: number; month: number; day: number } | null;
  isAdult: boolean;
  /** The episode's number inside this entry. */
  episode: number;
  anidbEpisodeId: number;
};

export type StreamPluginRequest = {
  type: "movie" | "series";
  id: string;
  ids: string[];
  imdbId: string | null;
  tmdb: { id: number; kind: "movie" | "tv" } | null;
  title: string;
  year: number | null;
  season: number | null;
  episode: number | null;
  absoluteEpisode: number | null;
  /** The page the item was listed from, when it named one. Opening it is what the person was
   * looking at; searching for the title instead can land somewhere else entirely. */
  url?: string;
  /** The provider that listed the item, which is the only one that can open [url]. */
  providerId?: string;
  settings: Record<string, string | boolean>;
  /** Only for add-ons made for other apps, and only when the title is known to be anime. */
  anime?: AnimeIdentity | null;
  /** How long those add-ons have, so a slow one can still hand over what it found. */
  budgetMs?: number;
};

export type PluginStream = {
  url?: string;
  infoHash?: string;
  fileIdx?: number;
  sources?: string[];
  externalUrl?: string;
  ytId?: string;
  name?: string;
  title?: string;
  description?: string;
  filename?: string;
  size?: number | string;
  seeders?: number;
  quality?: string;
  language?: string | string[];
  provider?: string;
  headers?: Record<string, string>;
  subtitles?: Array<{ url: string; lang?: string; language?: string; id?: string }>;
  bingeGroup?: string;
  expiresAt?: number;
};

export type PluginHealth = {
  lastAt: number | null;
  lastMs: number | null;
  lastCount: number | null;
  lastError: string | null;
  lastSkip: string | null;
  lastTitle: string | null;
  seenHosts: string[];
};

export type PluginLogLine = { at: number; level: string; text: string };

export type PluginCheckResult = {
  count: number;
  ms: number;
  requests: number;
  error: string | null;
};

export class PluginError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = "PluginError";
    this.code = code;
  }
}

export function pluginErrorCode(e: unknown): string {
  return e instanceof PluginError ? e.code : "";
}
