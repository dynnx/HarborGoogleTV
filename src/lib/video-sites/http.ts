import { addressAllowed } from "@/lib/addon-formats/grayjay/config";
import type { PluginHttpOpts, PluginHttpResult } from "@/lib/manga/plugins/types";

/** One request, no redirects followed. `body` is base64 both ways so bytes survive. */
export type SiteFetch = (request: {
  url: string;
  method: string;
  headers: Record<string, string>;
  bodyBase64?: string;
  body?: string;
  timeoutMs: number;
  maxBytes: number;
}) => Promise<{ status: number; headers: Record<string, string>; bodyBase64: string }>;

export const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MAX_HOPS = 6;
const MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_TIMEOUT = 20_000;
const MAX_TIMEOUT = 45_000;
/** Marks a request body the plugin built from bytes. It tells the host to decode, and is never sent. */
export const BODY_ENCODING_HEADER = "x-harbor-body-encoding";

export function bytesOf(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function textOf(bytes: Uint8Array, contentType: string | undefined): string {
  const label = /charset\s*=\s*"?([\w-]+)/i.exec(contentType ?? "")?.[1] ?? "utf-8";
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** The only way out for a plugin. Every address it reaches, redirects included, must be one it
 *  listed when it was added. */
export function siteHttp(
  allowUrls: readonly string[],
  fetchOnce: SiteFetch,
): (url: string, opts: PluginHttpOpts) => Promise<PluginHttpResult> {
  return async (url, opts) => {
    const headers: Record<string, string> = {};
    let bytesBody = false;
    for (const [name, value] of Object.entries(opts.headers ?? {})) {
      const low = name.toLowerCase();
      if (low === BODY_ENCODING_HEADER) bytesBody = value === "base64";
      else if (low.startsWith("x-harbor") || /[\r\n]/.test(name + value)) continue;
      else if (!["host", "content-length", "connection", "accept-encoding"].includes(low))
        headers[name] = value;
    }
    if (!Object.keys(headers).some((name) => name.toLowerCase() === "user-agent"))
      headers["User-Agent"] = USER_AGENT;
    let method = (opts.method || "GET").toUpperCase();
    let body = method === "GET" || method === "HEAD" ? undefined : opts.body;
    let current = new URL(url).href;
    let cookies = "";
    for (let hop = 0; ; hop++) {
      if (!addressAllowed(current, allowUrls))
        throw new Error(`not-allowed: ${hostOf(current)} is not on this plugin's list`);
      const answer = await fetchOnce({
        url: current,
        method,
        headers,
        ...(body === undefined ? {} : bytesBody ? { bodyBase64: body } : { body }),
        timeoutMs: Math.min(Math.max(opts.timeoutMs || DEFAULT_TIMEOUT, 1_000), MAX_TIMEOUT),
        maxBytes: MAX_BYTES,
      });
      const got: Record<string, string> = {};
      for (const [name, value] of Object.entries(answer.headers)) got[name.toLowerCase()] = value;
      if (got["set-cookie"]) cookies = cookies ? `${cookies}\n${got["set-cookie"]}` : got["set-cookie"];
      if ([301, 302, 303, 307, 308].includes(answer.status) && got.location) {
        if (hop >= MAX_HOPS) throw new Error("too many redirects");
        const next = new URL(got.location, current);
        if (next.origin !== new URL(current).origin) {
          for (const name of Object.keys(headers))
            if (["cookie", "authorization"].includes(name.toLowerCase())) delete headers[name];
        }
        if (answer.status === 303 || (answer.status < 303 && method === "POST")) {
          method = method === "HEAD" ? "HEAD" : "GET";
          body = undefined;
        }
        current = next.href;
        continue;
      }
      if (cookies) got["set-cookie"] = cookies;
      return {
        status: answer.status,
        ok: answer.status >= 200 && answer.status < 300,
        headers: got,
        body:
          opts.responseType === "base64"
            ? answer.bodyBase64
            : textOf(bytesOf(answer.bodyBase64), got["content-type"]),
        url: current,
      };
    }
  };
}
