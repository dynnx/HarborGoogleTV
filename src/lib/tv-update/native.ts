// The page's side of android-tv/java/HarborUpdate.kt. Absent in a browser and on desktop.

export type NativeInfo = {
  version: string;
  code: number;
  asset: string;
  canInstall: boolean;
};

export type NativeEvent =
  | ({ t: "info" } & NativeInfo)
  | { t: "progress"; done: number; total: number }
  | { t: "ready"; canInstall: boolean }
  | { t: "permission" }
  | { t: "installing" }
  | { t: "confirm" }
  | { t: "installed" }
  | { t: "failed"; reason: string; message: string };

export type NativeCommand =
  | { c: "info" }
  | { c: "download"; tag: string; asset: string; sha256: string; size: number }
  | { c: "cancel" }
  | { c: "install" }
  | { c: "permission" };

type Port = {
  postMessage: (message: string) => void;
  onmessage: ((event: { data: string }) => void) | null;
};

function port(): Port | null {
  if (typeof window === "undefined") return null;
  return (window as Window & { HarborUpdate?: Port }).HarborUpdate ?? null;
}

export function nativeUpdaterAvailable(): boolean {
  return port() !== null;
}

const listeners = new Set<(e: NativeEvent) => void>();
let wired: Port | null = null;

function wire(native: Port): void {
  if (wired === native) return;
  wired = native;
  native.onmessage = (event) => {
    let m: NativeEvent;
    try {
      m = JSON.parse(event.data) as NativeEvent;
    } catch {
      return;
    }
    for (const fn of listeners) fn(m);
  };
}

export function onNativeUpdate(fn: (e: NativeEvent) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function tellNative(command: NativeCommand): boolean {
  const native = port();
  if (!native) return false;
  wire(native);
  native.postMessage(JSON.stringify(command));
  return true;
}

/** What is installed and which file suits this TV; null without the native side. */
export function askNativeInfo(timeoutMs = 4000): Promise<NativeInfo | null> {
  return new Promise((resolve) => {
    let stop = () => {};
    const timer = setTimeout(() => {
      stop();
      resolve(null);
    }, timeoutMs);
    stop = onNativeUpdate((e) => {
      if (e.t !== "info") return;
      clearTimeout(timer);
      stop();
      resolve({ version: e.version, code: e.code, asset: e.asset, canInstall: e.canInstall });
    });
    if (!tellNative({ c: "info" })) {
      clearTimeout(timer);
      stop();
      resolve(null);
    }
  });
}
