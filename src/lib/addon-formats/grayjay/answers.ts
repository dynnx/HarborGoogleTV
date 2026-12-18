/** What the composed provider's methods answer with. The same shapes reach every Harbor app. */
export type SiteProblem = { type: string; message: string; url?: string };
export type SiteAnswer<T> =
  | { ok: true; value: T; state?: string | null }
  | { ok: false; error: SiteProblem };

export type SitePicture = { url: string; quality: number };
export type SitePerson = {
  id: string;
  name: string;
  url: string;
  icon: string;
  subscribers: number | null;
};
export type SiteVideo = {
  type: "video" | "post" | "article" | "playlist" | "web" | "nested" | "locked";
  id: string;
  url: string;
  name: string;
  pictures: SitePicture[];
  author: SitePerson | null;
  /** Seconds since 1970. */
  date: number | null;
  duration: number | null;
  views: number | null;
  live: boolean;
  count: number | null;
  shareUrl: string;
};
export type SiteChannel = {
  type: "channel";
  id: string;
  name: string;
  url: string;
  icon: string;
  banner: string;
  subscribers: number | null;
  description: string;
};
export type SiteItem = SiteVideo | SiteChannel;
export type SiteComment = {
  author: SitePerson | null;
  message: string;
  date: number | null;
  rating: SiteRating | null;
  replies: number | null;
};
export type SiteRating = { likes: number | null; dislikes: number | null; share: number | null };
/** `pager` is empty when there is nothing more. Pass it to `next` for the following page. */
export type SitePage<T = SiteItem> = { items: T[]; more: boolean; pager: string };

export type SiteStream = {
  kind: "hls" | "dash" | "video" | "audio" | "raw" | "protected";
  url: string;
  name: string;
  width: number;
  height: number;
  bitrate: number;
  container: string;
  codec: string;
  duration: number;
  language: string;
  priority: boolean;
  original: boolean;
  headers: Record<string, string>;
  throughPlugin: boolean;
  needsBrowser: boolean;
  live?: boolean;
};
export type SiteSubtitle = {
  index: number;
  name: string;
  url: string;
  format: string;
  language: string;
  /** The text has to be asked for with `subtitle`. */
  inside: boolean;
};
export type SiteDetails = SiteVideo & {
  description: string;
  rating: SiteRating | null;
  streams: SiteStream[];
  audio: SiteStream[];
  subtitles: SiteSubtitle[];
  session: string;
};

export type SiteFilterGroup = {
  id: string;
  name: string;
  many: boolean;
  options: { id: string; name: string; value: unknown }[];
};
export type SiteOptions = { types: string[]; sorts: string[]; filters: SiteFilterGroup[] };
export type SiteAbilities = {
  home: boolean;
  search: boolean;
  suggest: boolean;
  searchChannels: boolean;
  channel: boolean;
  playlist: boolean;
  comments: boolean;
  related: boolean;
  searchOptions: SiteOptions;
  channelOptions: SiteOptions;
};
