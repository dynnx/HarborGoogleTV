import { drainBlocks, indexProgramsByChannel } from "./xmltv";
import type { EpgChannelMeta, EpgKeep, EpgProgram } from "./types";

// One guide per worker. Chunks come in as the download brings them, and the
// finished guide goes back sorted, a few channels at a time, so the thread that
// draws the screen never has a long piece of work to take in.
export type XmltvWorkerIn = { keep: EpgKeep } | { chunk: Uint8Array } | { end: true };
export type XmltvWorkerOut =
  | { channels: [string, EpgProgram[]][] }
  | { meta: Map<string, EpgChannelMeta>; programs: number }
  | { error: string };

const BATCH_PROGRAMS = 600;

const post = (message: XmltvWorkerOut) => self.postMessage(message);

let keep: EpgKeep | undefined;
let input: ReadableStreamDefaultController<Uint8Array> | null = null;

async function run(first: Uint8Array, rest: ReadableStream<Uint8Array>): Promise<void> {
  const zipped = first[0] === 0x1f && first[1] === 0x8b;
  // TypeScript's DOM types disagree about the buffer behind a Uint8Array here.
  const stream = zipped
    ? rest.pipeThrough(new DecompressionStream("gzip") as unknown as TransformStream)
    : rest;
  const reader = (stream as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder("utf-8");
  const programs: EpgProgram[] = [];
  const meta = new Map<string, EpgChannelMeta>();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer = drainBlocks(buffer + decoder.decode(value, { stream: true }), programs, meta, keep);
  }
  drainBlocks(buffer + decoder.decode(), programs, meta, keep);

  let batch: [string, EpgProgram[]][] = [];
  let held = 0;
  for (const entry of indexProgramsByChannel(programs)) {
    batch.push(entry);
    held += entry[1].length;
    if (held < BATCH_PROGRAMS) continue;
    post({ channels: batch });
    batch = [];
    held = 0;
  }
  if (batch.length > 0) post({ channels: batch });
  post({ meta, programs: programs.length });
}

self.onmessage = (event: MessageEvent<XmltvWorkerIn>) => {
  const message = event.data;
  if ("keep" in message) {
    keep = message.keep;
    return;
  }
  if ("end" in message) {
    if (input) input.close();
    else post({ error: "empty guide" });
    return;
  }
  if (!input) {
    const rest = new ReadableStream<Uint8Array>({
      start(controller) {
        input = controller;
      },
    });
    run(message.chunk, rest).catch((error) => post({ error: String(error) }));
  }
  input!.enqueue(message.chunk);
};
