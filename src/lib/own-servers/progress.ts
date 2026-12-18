import { makeKavitaClient, readKavitaChapterId } from "./kavita";
import { makeKomgaClient } from "./komga";
import { ownServer } from "./store";

export type ReadingProgress = {
  sourceId: string;
  chapterId: string;
  /** Counted from 0. */
  page: number;
  totalPages: number;
  completed: boolean;
};

const DEBOUNCE_MS = 1500;
const waiting = new Map<string, { entry: ReadingProgress; timer: ReturnType<typeof setTimeout> }>();

async function save(entry: ReadingProgress): Promise<void> {
  const server = ownServer(entry.sourceId);
  if (!server) return;
  if (server.kind === "komga")
    await makeKomgaClient(server).saveProgress(entry.chapterId, entry.page + 1, entry.completed);
  if (server.kind === "kavita") {
    const ref = readKavitaChapterId(entry.chapterId);
    // Kavita counts the pages that were read, so a finished chapter is all of them.
    if (ref)
      await makeKavitaClient(server).saveProgress(
        ref,
        entry.completed ? entry.totalPages : entry.page,
      );
  }
}

/** Tells Komga or Kavita where the person is, once they stop turning pages for a moment. */
export function queueReadingProgress(entry: ReadingProgress): void {
  const kind = ownServer(entry.sourceId)?.kind;
  if (kind !== "komga" && kind !== "kavita") return;
  const key = `${entry.sourceId}\n${entry.chapterId}`;
  const previous = waiting.get(key);
  if (previous) clearTimeout(previous.timer);
  waiting.set(key, { entry, timer: setTimeout(() => void flush(key), DEBOUNCE_MS) });
}

async function flush(key: string): Promise<void> {
  const item = waiting.get(key);
  if (!item) return;
  clearTimeout(item.timer);
  waiting.delete(key);
  await save(item.entry).catch(() => undefined);
}

export async function flushReadingProgress(): Promise<void> {
  await Promise.all([...waiting.keys()].map(flush));
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  const onLeave = () => void flushReadingProgress();
  window.addEventListener("pagehide", onLeave);
  window.addEventListener("beforeunload", onLeave);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") onLeave();
  });
}
