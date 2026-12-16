import type { EpgIndex, EpgKeep, EpgProgram } from "./types";
import { iptvFetch } from "./xmltv";
import type { XmltvWorkerIn, XmltvWorkerOut } from "./xmltv.worker";

const MAX_BYTES = 200 * 1024 * 1024;
const STALL_TIMEOUT_MS = 25_000;

/**
 * Downloads a guide and reads it in a worker. A free service's guide can be
 * 38 MB of text: read on the page's own thread it held up the remote for many
 * seconds on a TV stick, and left most of that text in memory.
 */
export async function loadXmltvInBackground(
  url: string,
  keep: EpgKeep,
  userAgent?: string,
): Promise<EpgIndex> {
  const worker = new Worker(new URL("./xmltv.worker.ts", import.meta.url), { type: "module" });
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fail: (error: Error) => void = () => {};
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      fail(new Error("The guide stopped arriving"));
      abort.abort();
    }, STALL_TIMEOUT_MS);
  };
  const tell = (message: XmltvWorkerIn, move: Transferable[] = []) =>
    worker.postMessage(message, move);

  const byChannel = new Map<string, EpgProgram[]>();
  const parsed = new Promise<EpgIndex>((resolve, reject) => {
    fail = reject;
    worker.onerror = () => reject(new Error("The guide reader failed"));
    worker.onmessage = (event: MessageEvent<XmltvWorkerOut>) => {
      alive();
      const message = event.data;
      if ("error" in message) reject(new Error(message.error));
      else if ("channels" in message)
        for (const [id, programs] of message.channels) byChannel.set(id, programs);
      else resolve({ byChannel, channelMeta: message.meta, fetchedAt: Date.now() });
    };
  });

  const download = async () => {
    const response = await iptvFetch(url, abort.signal, userAgent);
    if (!response.ok) throw new Error(`EPG fetch failed: ${response.status}`);
    if (!response.body) throw new Error("EPG response has no body");
    const reader = response.body.getReader();
    let received = 0;
    while (true) {
      const { value, done } = await reader.read();
      alive();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      received += value.byteLength;
      if (received > MAX_BYTES) throw new Error("EPG exceeds 200MB limit");
      // A copy of exactly these bytes: the stream may still own the buffer.
      const chunk = value.slice();
      tell({ chunk }, [chunk.buffer]);
    }
    tell({ end: true });
  };

  alive();
  tell({ keep });
  try {
    // Whichever fails first ends it; only the reader can finish it.
    return await Promise.race([parsed, download().then(() => parsed)]);
  } catch (error) {
    // Only here: hanging up on a finished download is an error of its own.
    abort.abort();
    throw error;
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}
