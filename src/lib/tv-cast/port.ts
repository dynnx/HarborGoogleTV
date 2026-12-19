/** What android-tv/java/HarborCast.kt does for the page: find TVs on the Wi-Fi and talk to them. */
export type CastHttp = {
  method: "GET" | "POST";
  url: string;
  headers?: Record<string, string>;
  body?: string;
  ms: number;
};
/** `status` 0 means no answer, and `body` then says why in one word. */
export type CastHttpReply = { status: number; body: string };

export type CastLine = {
  send: (namespace: string, to: string, payload: string) => void;
  close: () => void;
};

export type CastLineEars = {
  heard: (namespace: string, from: string, payload: string) => void;
  closed: (why: string) => void;
};

export type CastFound = {
  /** Chromecasts by mDNS: id, name, model, caps, host, port. */
  casts: unknown;
  /** Answers to the SSDP call: the address they came from and their headers. */
  replies: unknown;
  /** The addresses of this television itself. */
  own: unknown;
};

export type CastWire = {
  find: () => Promise<CastFound>;
  http: (ask: CastHttp) => Promise<CastHttpReply>;
  /** What the stream's server answers to a plain request; status 0 when it does not. */
  probe: (url: string) => Promise<{ status: number; type: string }>;
  /** Rejects with the reason in one word. */
  open: (host: string, port: number, ears: CastLineEars) => Promise<CastLine>;
};

type Port = {
  postMessage: (message: string) => void;
  onmessage: ((event: { data: string }) => void) | null;
};

type Incoming = { t: string; id: number } & Record<string, unknown>;

const FIND_MS = 3500;

function port(): Port | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { HarborCast?: Port }).HarborCast ?? null;
}

/** Only Pier's Android TV app has it, and only one new enough for this page. */
export function tvCastAvailable(): boolean {
  return port() !== null;
}

let wire: CastWire | null = null;

export function nativeCastWire(): CastWire | null {
  const native = port();
  if (native && !wire) wire = connect(native);
  return wire;
}

function connect(native: Port): CastWire {
  let last = 0;
  const waiting = new Map<number, (m: Incoming) => void>();
  const lines = new Map<number, CastLineEars>();
  const say = (m: Record<string, unknown>) => native.postMessage(JSON.stringify(m));

  native.onmessage = (event) => {
    let m: Incoming;
    try {
      m = JSON.parse(event.data) as Incoming;
    } catch {
      return;
    }
    const answer = waiting.get(m.id);
    if (answer) {
      waiting.delete(m.id);
      answer(m);
      return;
    }
    const line = lines.get(m.id);
    if (m.t === "heard") line?.heard(String(m.ns), String(m.from), String(m.payload));
    if (m.t === "closed" && line) {
      lines.delete(m.id);
      line.closed(String(m.why));
    }
  };
  say({ c: "reset" });

  const ask = (m: Record<string, unknown>, patience: number): Promise<Incoming> => {
    const id = ++last;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        waiting.delete(id);
        fail(new Error("unreachable"));
      }, patience);
      waiting.set(id, (reply) => {
        clearTimeout(timer);
        done(reply);
      });
      say({ ...m, id });
    });
  };

  return {
    find: async () => {
      const m = await ask({ c: "find", ms: FIND_MS }, FIND_MS + 4000);
      return { casts: m.casts, replies: m.replies, own: m.own };
    },
    http: async (one) => {
      const m = await ask({ c: "http", headers: {}, body: "", ...one }, one.ms + 6000);
      return { status: Number(m.status), body: String(m.body) };
    },
    probe: async (url) => {
      const m = await ask({ c: "probe", url }, 12_000);
      return { status: Number(m.status), type: String(m.type) };
    },
    open: async (host, at, ears) => {
      const m = await ask({ c: "open", host, port: at }, 20_000);
      if (m.t !== "opened") throw new Error(String(m.why));
      const { id } = m;
      lines.set(id, ears);
      return {
        send: (ns, to, payload) => say({ c: "send", id, ns, to, payload }),
        close: () => {
          lines.delete(id);
          say({ c: "close", id });
        },
      };
    },
  };
}
