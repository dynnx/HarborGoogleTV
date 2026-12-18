export const unanswered = (why: string) =>
  new Error(`The source's website did not give an answer (${why})`);

export function siteOf(url: string): string {
  return /^https?:\/\/([^/?#]+)/i.exec(url)?.[1] ?? "website";
}

/** Why an answer isn't one, in plain words. Empty when it is fine, or only a missing page. */
export function refused(status: number, headers: Record<string, string>): string {
  if (status < 400 || status === 404) return "";
  const guard = Object.entries(headers).some(
    ([k, v]) => k.toLowerCase() === "server" && /cloudflare|ddos/i.test(v),
  );
  if (guard && (status === 403 || status === 503)) return "it blocks apps like Harbor";
  return `error ${status}`;
}
