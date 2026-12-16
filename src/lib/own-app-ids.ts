/** The viewer's own AniList and MyAnimeList app ids. Empty means Harbor's. */
export type AppIdService = "anilist" | "mal";

const key = (service: AppIdService) => `harbor.own-app-id.${service}`;

export function ownAppId(service: AppIdService): string {
  try {
    return localStorage.getItem(key(service))?.trim() ?? "";
  } catch {
    return "";
  }
}

export function saveOwnAppId(service: AppIdService, id: string): void {
  try {
    if (id.trim()) localStorage.setItem(key(service), id.trim());
    else localStorage.removeItem(key(service));
  } catch {
    /* ignore */
  }
}
