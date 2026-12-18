import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { isMobileDevice } from "@/lib/platform";
import type { LinkAnswer, LinkRequest } from "./types";

type Port = {
  postMessage: (message: string) => void;
  onmessage: ((event: { data: string }) => void) | null;
};

type Incoming =
  | ({ t: "request" } & LinkRequest)
  | { t: "ready"; port: number; name: string }
  | { t: "failed"; message: string }
  | { t: "found"; id: number; name: string; harbors: unknown }
  | { t: "answered"; id: number; status: number; body: string };

type Reply = Extract<Incoming, { t: "found" | "answered" }>;

function port(): Port | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { HarborLink?: Port }).HarborLink ?? null;
}

let serving: ((message: Incoming) => void) | null = null;
const waiting = new Map<number, (message: Reply) => void>();
let lastAsked = 0;

/** One port carries both what iPhones ask of this television and what it asks of others. */
function hear(native: Port): void {
  native.onmessage = (event) => {
    let m: Incoming;
    try {
      m = JSON.parse(event.data) as Incoming;
    } catch {
      return;
    }
    if (m.t === "found" || m.t === "answered") waiting.get(m.id)?.(m);
    else serving?.(m);
  };
}

/** Harbor on a computer, where src-tauri/src/phone_link.rs listens. */
export function linkOnDesktop(): boolean {
  return port() === null && isTauri() && !isMobileDevice();
}

/** An iPhone can find Harbor's Android TV app (android-tv/java/HarborLink.kt) and a computer. */
export function linkAvailable(): boolean {
  return port() !== null || linkOnDesktop();
}

/** Something only the Android side can do: press a key or change the volume. */
export function tellDevice(
  message: { c: "key"; key: string } | { c: "volume"; step: number },
): void {
  port()?.postMessage(JSON.stringify(message));
}

export type LinkStatus = "off" | "starting" | "on" | "failed";

let status: LinkStatus = "off";
let name = "Harbor TV";
const listeners = new Set<() => void>();

function setStatus(next: LinkStatus): void {
  if (next === status) return;
  status = next;
  for (const fn of listeners) fn();
}

export function linkStatus(): LinkStatus {
  return status;
}

/** This television's name as iPhones see it. */
export function linkName(): string {
  return name;
}

export function subscribeLinkStatus(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

type LinkOptions = {
  id: string;
  port: number;
  onPort: (port: number) => void;
  route: (request: LinkRequest) => Promise<LinkAnswer>;
};

/** Every start and stop waits for the one before it, so a quick off and on ends up on. */
let queue: Promise<unknown> = Promise.resolve();

function startOnDesktop(options: LinkOptions): () => void {
  let stopped = false;
  const unlisten = listen<LinkRequest>("harbor-link://request", ({ payload }) => {
    options
      .route(payload)
      .catch((error): LinkAnswer => {
        console.warn("[tv-link] request failed", error);
        return { status: 500, body: { error: "failed" } };
      })
      .then(({ status, body }) =>
        invoke("phone_link_reply", { id: payload.id, status, body: JSON.stringify(body) }),
      )
      .catch(() => {});
  });
  setStatus("starting");
  queue = queue.then(async () => {
    if (stopped) return;
    try {
      await unlisten;
      const { id, port: wanted } = options;
      const ready = await invoke<{ port: number; name: string }>("phone_link_start", {
        id,
        port: wanted,
      });
      if (stopped) return;
      name = ready.name || name;
      options.onPort(ready.port);
      setStatus("on");
    } catch (error) {
      console.warn("[tv-link]", error);
      if (!stopped) setStatus("failed");
    }
  });
  return () => {
    stopped = true;
    void unlisten.then((off) => off());
    queue = queue.then(() => invoke("phone_link_stop")).catch(() => {});
    setStatus("off");
  };
}

export function startLink(options: LinkOptions): () => void {
  if (linkOnDesktop()) return startOnDesktop(options);
  const native = port();
  if (!native) return () => {};
  const say = (message: Record<string, unknown>) => native.postMessage(JSON.stringify(message));
  const reply = (id: number, given: LinkAnswer) =>
    say({ c: "reply", id, status: given.status, body: JSON.stringify(given.body) });

  serving = (m) => {
    if (m.t === "ready") {
      name = m.name || name;
      options.onPort(m.port);
      setStatus("on");
    } else if (m.t === "failed") {
      console.warn("[tv-link]", m.message);
      setStatus("failed");
    } else if (m.t === "request") {
      const { id } = m;
      options.route(m).then(
        (given) => reply(id, given),
        (error) => {
          console.warn("[tv-link] request failed", error);
          reply(id, { status: 500, body: { error: "failed" } });
        },
      );
    }
  };
  hear(native);
  setStatus("starting");
  say({ c: "start", id: options.id, port: options.port });
  return () => {
    serving = null;
    say({ c: "stop" });
    setStatus("off");
  };
}

export type HarborAddress = { host: string; port: number };
export type HarborAsk = { method: string; path: string; token: string; body: string };

/** How long other Harbors get to say they are there. */
const FIND_MS = 2500;
/** A television that just woke up takes a moment to answer. */
const ASK_MS = 12_000;

function askNative<T extends Reply["t"]>(
  t: T,
  message: Record<string, unknown>,
  patience: number,
): Promise<Extract<Reply, { t: T }>> {
  const native = port();
  if (!native) return Promise.reject(new Error("There is no link here."));
  hear(native);
  const id = ++lastAsked;
  return new Promise<Extract<Reply, { t: T }>>((done, fail) => {
    // An older app around this page doesn't know the question and stays silent.
    const timer = setTimeout(() => fail(new Error("No answer.")), patience);
    waiting.set(id, (m) => {
      clearTimeout(timer);
      if (m.t === t) done(m as Extract<Reply, { t: T }>);
      else fail(new Error("Not the answer asked for."));
    });
    native.postMessage(JSON.stringify({ ...message, id }));
  }).finally(() => waiting.delete(id));
}

/** The Harbors that can be found on the Wi-Fi now, and what they call this one. */
export async function findHarbors(): Promise<{ name: string; harbors: unknown }> {
  if (linkOnDesktop()) return invoke("harbor_link_find", { ms: FIND_MS });
  return askNative("found", { c: "find", ms: FIND_MS }, FIND_MS + 4000);
}

/**
 * Sends a request to another Harbor. A page can't do it alone: it would say where it comes
 * from, and every Harbor turns web pages away.
 */
export async function askHarbor(to: HarborAddress, ask: HarborAsk): Promise<LinkAnswer> {
  const message = { host: to.host, port: to.port, ...ask, ms: ASK_MS };
  const given = linkOnDesktop()
    ? await invoke<{ status: number; body: string }>("harbor_link_ask", message)
    : await askNative("answered", { c: "ask", ...message }, ASK_MS + 4000);
  if (given.status === 0) throw new Error("No answer.");
  let body: unknown = null;
  try {
    body = JSON.parse(given.body);
  } catch {
    /* not a Harbor */
  }
  const fields = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  return { status: given.status, body: fields as Record<string, unknown> };
}
