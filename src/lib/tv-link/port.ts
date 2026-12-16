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

/** Only Harbor's Android TV app can be found by an iPhone (android-tv/java/HarborLink.kt). */
export function linkAvailable(): boolean {
  return port() !== null;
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

export function startLink(options: {
  id: string;
  port: number;
  onPort: (port: number) => void;
  route: (request: LinkRequest) => Promise<LinkAnswer>;
}): () => void {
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
