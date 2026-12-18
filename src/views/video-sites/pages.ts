/** Where the person is inside one site. The whole path is kept, so going back is instant. */
export type SitePageRef =
  | { kind: "home" }
  | { kind: "search"; query: string }
  | { kind: "channel" | "playlist" | "video"; url: string; name: string };

/** Pages behind the open one stay loaded, so a long walk drops the oldest of them. */
const MAX_PAGES = 12;

export function pushPage(path: SitePageRef[], page: SitePageRef): SitePageRef[] {
  const next = [...path, page];
  return next.length > MAX_PAGES ? [next[0], ...next.slice(next.length - MAX_PAGES + 1)] : next;
}
