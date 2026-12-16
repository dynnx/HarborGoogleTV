import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import type { Ears, EarsCheck, EarsEvent } from "./made";

/** What Subling asks of the Mac (src-tauri/src/subling.rs). In a plain browser, for development,
 * its data sits in localStorage and there are no pictures or sound. */

export type FetchRequest = {
  id: string;
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string | null;
  redirect?: string;
};

export type FetchReply = {
  status: number;
  statusText: string;
  headers: [string, string][];
  url: string;
  redirected: boolean;
  body: string;
};

export type MediaSource = { url: string; headers?: Record<string, string> };

const DEV_KEY = "harbor.subling.storage";

export async function loadStorage(): Promise<string | null> {
  if (!isTauri()) return localStorage.getItem(DEV_KEY);
  return await invoke<string | null>("subling_storage_load");
}

export async function saveStorage(content: string): Promise<void> {
  if (!isTauri()) {
    localStorage.setItem(DEV_KEY, content);
    return;
  }
  await invoke("subling_storage_save", { content });
}

export async function sublingFetch(request: FetchRequest): Promise<FetchReply> {
  if (!isTauri()) throw new Error("Only in the app");
  const { id, url, method, headers, body, redirect } = request;
  return await invoke<FetchReply>("subling_fetch", {
    args: { id, url, method, headers, body, redirect, userAgent: navigator.userAgent },
  });
}

export function abortFetch(id: string): void {
  if (isTauri()) void invoke("subling_fetch_abort", { id }).catch(() => {});
}

export async function detectLanguage(text: string): Promise<unknown> {
  if (!isTauri()) return { isReliable: false, languages: [] };
  return await invoke("subling_detect_language", { text });
}

export async function cutFrame(media: MediaSource, time: number, maxW: number): Promise<string> {
  return await invoke<string>("subling_frame", {
    source: media.url,
    headers: media.headers ?? null,
    time,
    maxW,
  });
}

export async function cutAudio(
  media: MediaSource,
  start: number,
  end: number,
  audioIndex: number,
): Promise<string> {
  return await invoke<string>("subling_audio", {
    source: media.url,
    headers: media.headers ?? null,
    start,
    end,
    audioIndex,
  });
}

export type EmbeddedCue = { start: number; end: number; text: string };

/** Lines of a subtitle inside a remote MKV, read through its index without loading the video. */
export async function embeddedLines(
  media: MediaSource,
  streamIndex: number,
  from: number,
  length: number,
): Promise<EmbeddedCue[]> {
  return await invoke<EmbeddedCue[]>("subling_embedded_lines", {
    source: media.url,
    headers: media.headers ?? null,
    streamIndex,
    from,
    length,
  });
}

/** This Mac's speech recognition over the sound of what plays (src-tauri/src/subling_made.rs). */
export const macEars: Ears = {
  async check(language) {
    if (!isTauri()) return { why: "platform" };
    return await invoke<EarsCheck>("subling_made_check", { language }).catch(() => ({
      why: "platform",
    }));
  },
  async start({ id, media, audioIndex, language, live, start, allow }, tell) {
    const events = new Channel<EarsEvent>();
    events.onmessage = tell;
    const args = {
      id,
      source: media.url,
      headers: media.headers ?? null,
      audioIndex,
      language,
      live,
      start,
      allow,
    };
    await invoke("subling_made_start", { args, events });
  },
  allow(id, seconds) {
    void invoke("subling_made_allow", { id, seconds }).catch(() => {});
  },
  stop(id) {
    void invoke("subling_made_stop", { id }).catch(() => {});
  },
};
