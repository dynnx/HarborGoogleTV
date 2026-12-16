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
  | { t: "failed"; message: string };

function port(): Port | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { HarborLink?: Port }).HarborLink ?? null;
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

  native.onmessage = (event) => {
    let m: Incoming;
    try {
      m = JSON.parse(event.data) as Incoming;
    } catch {
      return;
    }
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
  setStatus("starting");
  say({ c: "start", id: options.id, port: options.port });
  return () => {
    native.onmessage = null;
    say({ c: "stop" });
    setStatus("off");
  };
}
