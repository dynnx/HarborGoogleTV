import { useSyncExternalStore } from "react";
import type { DvrSession } from "./types";

const KEY = "harbor.dvr.finished.v1";
const LIMIT = 300;

export type FinishedRecording = {
  path: string;
  title: string;
  channel: string;
  startedAtMs: number;
  seconds: number;
  bytes: number;
};

const listeners = new Set<() => void>();
let held: FinishedRecording[] | null = null;

function read(): FinishedRecording[] {
  if (held) return held;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    held = Array.isArray(saved) ? saved.filter((one) => typeof one?.path === "string") : [];
  } catch {
    held = [];
  }
  return held;
}

function write(next: FinishedRecording[]): void {
  held = next.slice(0, LIMIT);
  try {
    localStorage.setItem(KEY, JSON.stringify(held));
  } catch {
    /* the list still works until Harbor quits */
  }
  for (const changed of listeners) changed();
}

/** Keeps a recording in the list once it is over. One that failed but saved something counts too. */
export function keepRecording(session: DvrSession): void {
  if (session.bytesWritten <= 0) return;
  const entry: FinishedRecording = {
    path: session.outputPath,
    title: session.programTitle || session.channelName,
    channel: session.channelName,
    startedAtMs: session.startedAtMs,
    seconds: session.elapsedSec,
    bytes: session.bytesWritten,
  };
  write([entry, ...read().filter((one) => one.path !== entry.path)]);
}

export function forgetRecordings(paths: readonly string[]): void {
  write(read().filter((one) => !paths.includes(one.path)));
}

export function useFinishedRecordings(): FinishedRecording[] {
  return useSyncExternalStore(
    (changed) => {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    read,
    read,
  );
}
