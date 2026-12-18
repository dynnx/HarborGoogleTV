import { invoke } from "@tauri-apps/api/core";
import type {
  MediaServerRequestArgs,
  MediaServerResponse,
} from "@/lib/generated/media-server-ipc";
import { safeFetchBytes } from "@/lib/safe-fetch";
import { OwnServerError, errorForFailure, errorForStatus } from "./errors";

export type ServerRequest = {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
};

export type ServerReply = { status: number; headers: Record<string, string>; body: string };

const TIMEOUT_MS = 20_000;
const FILE_TIMEOUT_MS = 180_000;
const FILE_LIMIT = 600 * 1024 * 1024;

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function serverUrl(baseUrl: string, path: string): string {
  const url = new URL(path.replace(/^\/+/, ""), `${baseUrl.replace(/\/+$/, "")}/`);
  if (url.origin !== new URL(baseUrl).origin) throw new OwnServerError("bad-address");
  return url.href;
}

/** One request to the person's own server and to nothing else. Any status comes back as it is. */
export async function serverRequest(
  baseUrl: string,
  path: string,
  init: ServerRequest = {},
): Promise<ServerReply> {
  const url = serverUrl(baseUrl, path);
  const timeoutMs = init.timeoutMs ?? TIMEOUT_MS;
  const body = init.body == null ? undefined : JSON.stringify(init.body);
  if (isTauri()) {
    const args: MediaServerRequestArgs = {
      origin: baseUrl,
      url,
      method: init.method,
      headers: { Accept: "application/json", ...init.headers },
      body,
      timeoutMs,
    };
    try {
      return await invoke<MediaServerResponse>("media_server_request", { args });
    } catch (error) {
      throw new OwnServerError(/redirect/i.test(String(error)) ? "moved" : "unreachable");
    }
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: init.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      body,
      redirect: "manual",
      signal: abort.signal,
    });
    if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400))
      throw new OwnServerError("moved");
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    };
  } catch (error) {
    if (error instanceof OwnServerError) throw error;
    throw errorForFailure(url, error);
  } finally {
    clearTimeout(timer);
  }
}

export function readReply<T>(reply: ServerReply): T {
  if (reply.status < 200 || reply.status >= 300) throw errorForStatus(reply.status);
  if (!reply.body.trim()) return null as T;
  try {
    return JSON.parse(reply.body) as T;
  } catch {
    // A page instead of data means some other program answered.
    throw new OwnServerError("wrong-server", reply.status);
  }
}

/**
 * A feed or a file. Feeds often move from http to https or add a slash, so redirects are followed
 * here. Addresses at home are only reachable when they belong to the server the person added.
 */
export async function serverFile(
  ownOrigin: string,
  url: string,
  headers: Record<string, string>,
  options: { signal?: AbortSignal; timeoutMs?: number; limit?: number } = {},
): Promise<Response> {
  const own = new URL(url).origin === ownOrigin;
  let response: Response;
  try {
    response = await safeFetchBytes(
      url,
      { headers: own ? headers : {}, signal: options.signal },
      options.timeoutMs ?? FILE_TIMEOUT_MS,
      options.limit ?? FILE_LIMIT,
      own,
    );
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw errorForFailure(url, error);
  }
  if (!response.ok) throw errorForStatus(response.status);
  return response;
}
