import { canonical, readItems, type Json, type SyncItems } from "@/lib/tv-link/sync";
import { CloudError } from "./github";

const FORMAT = "harbor-sync";
const VERSION = 1;
const MAX_ITEMS = 2000;
const REMOVALS_KEPT_MS = 90 * 86_400_000;

/** One file of the gist. Whatever this version doesn't understand stays in `rest` and `items`. */
export type CloudFile = { rest: Record<string, unknown>; items: Record<string, unknown> };

/** Keys and sign-ins only ever travel sealed: to a paired device, or in a box on GitHub. */
export function secretKey(key: string): boolean {
  return key.startsWith("key|") || key.startsWith("live.list|") || key === "together";
}

/** Throws for anything that is not a whole sync file, so that it is never written over. */
export function parseFile(text: string | undefined): CloudFile {
  if (text === undefined) return { rest: {}, items: {} };
  const unreadable = () => new CloudError("damaged", "The sync file on GitHub can't be read");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw unreadable();
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw unreadable();
  const { format, v, items, ...rest } = raw as Record<string, unknown>;
  if (format !== FORMAT || v !== VERSION) throw unreadable();
  if (!items || typeof items !== "object" || Array.isArray(items)) throw unreadable();
  return { rest, items: items as Record<string, unknown> };
}

export function writeFile(file: CloudFile): string {
  const items = Object.fromEntries(
    Object.keys(file.items)
      .sort()
      .map((key) => [key, file.items[key]]),
  );
  return `${JSON.stringify({ ...file.rest, format: FORMAT, v: VERSION, items })}\n`;
}

/** What this device may take from a file. */
export function incoming(file: CloudFile, now: number): SyncItems {
  return Object.fromEntries(
    Object.entries(readItems(file.items, now)).filter(([key]) => !secretKey(key)),
  );
}

export function momentsOf(file: CloudFile): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, item] of Object.entries(file.items)) {
    const at = (item as { at?: unknown } | null)?.at;
    if (typeof at === "number" && Number.isFinite(at)) out[key] = at;
  }
  return out;
}

const removedAt = (item: unknown): number | null => {
  const row = item as { at?: unknown; v?: unknown } | null;
  return row && typeof row === "object" && row.v === null && typeof row.at === "number"
    ? row.at
    : null;
};

/**
 * The file with this device's news in it, or null when that changes nothing. Only the inside of
 * a sealed box may hold keys.
 */
export function withNews(
  file: CloudFile,
  news: SyncItems,
  now: number,
  sealed = false,
): CloudFile | null {
  const items: Record<string, unknown> = { ...file.items };
  for (const [key, item] of Object.entries(news)) items[key] = item;
  for (const [key, item] of Object.entries(items)) {
    const gone = removedAt(item);
    if ((!sealed && secretKey(key)) || (gone !== null && now - gone > REMOVALS_KEPT_MS))
      delete items[key];
  }
  const keys = Object.keys(items);
  if (keys.length > MAX_ITEMS) {
    const at = momentsOf({ rest: {}, items });
    const weight = (key: string): number => (removedAt(items[key]) === null ? 1 : 0);
    for (const key of keys
      .sort((a, b) => weight(a) - weight(b) || (at[a] ?? 0) - (at[b] ?? 0) || (a < b ? -1 : 1))
      .slice(0, keys.length - MAX_ITEMS))
      delete items[key];
  }
  return canonical(items as Json) === canonical(file.items as Json)
    ? null
    : { rest: file.rest, items };
}
