/** Audiobooks from an own server and videos from a site plugin come from one place only, so no other source can stand in. */
export function hasOneSource(metaId: string | undefined): boolean {
  return /^(local:own|vod:site):/.test(metaId ?? "");
}
