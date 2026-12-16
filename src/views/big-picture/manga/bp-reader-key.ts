import type { BpDir } from "../bp-focus-core";

/** "previous" and "next" are the channel keys, "menu" the remote's options key. */
export type BpReaderKey = BpDir | "previous" | "next" | "menu";

type Handler = (key: BpReaderKey, repeat: boolean) => boolean;

let handler: Handler | null = null;

// Same shape as queue/bp-queue-key.ts, and for the same reason: the shell's
// capture listener is the only one that may act on a direction.
export function setBpReaderKeyHandler(fn: Handler | null): void {
  handler = fn;
}

export function bpReaderHandledKey(key: BpReaderKey, repeat: boolean): boolean {
  return handler ? handler(key, repeat) : false;
}
