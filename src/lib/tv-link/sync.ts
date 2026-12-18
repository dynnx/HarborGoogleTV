import { answer, refuse, type LinkAnswer } from "./types";

// Choices kept the same on an iPhone and its screens. Every value is held with the moment
// it changed, and whatever happened last wins, so it doesn't matter how often or in which
// order devices talk. Values nobody here understands are kept and passed on untouched.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
/** `v: null` means taken off, or back to how it started. */
export type SyncItem = { at: number; v: Json };
export type SyncItems = Record<string, SyncItem>;

/** What is remembered between two syncs. */
export type SyncBook = {
  items: SyncItems;
  /** What this app's own stores held at the last look; only a difference from this is a change. */
  marks: Record<string, string>;
  /** Lines that have been looked at before. */
  lines: string[];
};

export type SyncLine = {
  /** A whole key, or the start of a family of keys when it ends with "|". */
  key: string;
  /** Null while the store can't answer yet. */
  read: () => Record<string, Json> | null;
  write: (changes: Record<string, Json>) => void;
  /** Not sent until it has been changed once. */
  start?: Json;
  /** The part of a value that counts as a change; all of it when absent. */
  mark?: (value: Json) => Json;
  /** When a value that was there before the first sync last changed, if the store knows. */
  when?: (key: string) => number | undefined;
  /** Offer what couldn't be placed again, such as a channel of a list that is still loading. */
  retry?: boolean;
  /** True when what a value belongs to is gone from here, so its absence says nothing. */
  away?: (key: string) => boolean;
  /** For large or secret values: `read` gives a short stamp and this the value. */
  load?: (key: string) => Json | undefined;
};

export const SYNC_BODY_MAX = 512 * 1024;
const MAX_ITEMS = 2000;
const MAX_KEY = 300;
const MAX_VALUE = 64 * 1024;
const MAX_BIG_VALUE = 420 * 1024;
const ANSWER_MAX = 400 * 1024;
const REMOVALS_KEPT_MS = 90 * 86_400_000;
/** Pictures: left out of ordinary answers, and only kept where there is a line for them. */
const BIG = ["theme.art|"];
/** Stremio already carries these between two devices that are both signed in to it. */
const STREMIO_CARRIES = ["watch|", "watchlist|"];

export const emptyBook = (): SyncBook => ({ items: {}, marks: {}, lines: [] });

const bytes = (text: string): number => new TextEncoder().encode(text).length;
const starts = (key: string, list: readonly string[]): boolean =>
  list.some((prefix) => key === prefix || (prefix.endsWith("|") && key.startsWith(prefix)));
const isBig = (key: string): boolean => starts(key, BIG);

/** The same text for the same value, however its fields are ordered. */
export function canonical(value: Json): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

/** One value under its own key. */
export function one(
  key: string,
  start: Json,
  read: () => Json | undefined,
  write: (value: Json) => void,
): SyncLine {
  return {
    key,
    start,
    read: () => {
      const value = read();
      return value === undefined ? null : { [key]: value };
    },
    write: (changes) => write(changes[key]),
  };
}

export function ownerOf(lines: readonly SyncLine[], key: string): SyncLine | undefined {
  return (
    lines.find((line) => line.key === key) ??
    lines
      .filter((line) => line.key.endsWith("|") && key.startsWith(line.key))
      .sort((a, b) => b.key.length - a.key.length)[0]
  );
}

function validKey(key: string): boolean {
  // eslint-disable-next-line no-control-regex
  return key.length > 0 && key.length <= MAX_KEY && !/[\u0000-\u001f\u007f]/.test(key);
}

const fits = (key: string, value: Json): boolean =>
  bytes(JSON.stringify(value)) <= (isBig(key) ? MAX_BIG_VALUE : MAX_VALUE);

/** Items as they came over the network or from disk; a clock ahead of this one is held back. */
export function readItems(raw: unknown, now: number): SyncItems {
  const items: SyncItems = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return items;
  let count = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_ITEMS) break;
    const row = value as Partial<SyncItem> | null;
    if (!validKey(key) || key === "__proto__" || !row || typeof row !== "object") continue;
    if (typeof row.at !== "number" || !Number.isFinite(row.at) || row.at < 0) continue;
    if (row.v === undefined || !fits(key, row.v)) continue;
    items[key] = { at: Math.min(Math.trunc(row.at), now), v: row.v };
    count += 1;
  }
  return items;
}

export function readBook(raw: string | null, now: number): SyncBook {
  try {
    const parsed = JSON.parse(raw ?? "") as Partial<SyncBook>;
    const marks = parsed.marks && typeof parsed.marks === "object" ? parsed.marks : {};
    return {
      items: readItems(parsed.items, now),
      marks: Object.fromEntries(
        Object.entries(marks).filter(([, mark]) => typeof mark === "string"),
      ),
      lines: Array.isArray(parsed.lines)
        ? parsed.lines.filter((line): line is string => typeof line === "string")
        : [],
    };
  } catch {
    return emptyBook();
  }
}

/** Long values are compared by a digest, which only this device ever sees. */
function markOf(line: SyncLine, value: Json): string {
  const text = canonical(line.mark ? line.mark(value) : value);
  if (text.length <= 40) return text;
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `#${text.length}.${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

/** Takes what the store holds now as known, without calling it a change. */
function settle(book: SyncBook, lines: readonly SyncLine[], line: SyncLine): void {
  const held = line.read();
  if (!held) return;
  for (const key of Object.keys(book.marks))
    if (!(key in held) && ownerOf(lines, key) === line) delete book.marks[key];
  for (const [key, value] of Object.entries(held))
    if (ownerOf(lines, key) === line) book.marks[key] = markOf(line, value);
}

function hand(
  book: SyncBook,
  lines: readonly SyncLine[],
  line: SyncLine,
  changes: Record<string, Json>,
) {
  if (Object.keys(changes).length === 0) return;
  // One store that can't take a value must not keep the others from theirs.
  try {
    line.write(changes);
  } catch (error) {
    console.warn("[tv-link] a synced value could not be placed", line.key, error);
  }
  settle(book, lines, line);
}

/** Notes what was changed in this app since the last look. */
export function look(book: SyncBook, lines: readonly SyncLine[], now: number): boolean {
  const before = JSON.stringify(book);
  for (const line of lines) {
    const held = line.read();
    if (!held) continue;
    const first = !book.lines.includes(line.key);
    if (first) book.lines.push(line.key);
    for (const key of Object.keys(book.marks)) {
      if (key in held || ownerOf(lines, key) !== line) continue;
      delete book.marks[key];
      if (line.away?.(key)) continue;
      book.items[key] = { at: Math.max(now, (book.items[key]?.at ?? 0) + 1), v: null };
    }
    const waiting: Record<string, Json> = {};
    for (const [key, value] of Object.entries(held)) {
      if (!validKey(key) || ownerOf(lines, key) !== line || !fits(key, value)) continue;
      const mark = markOf(line, value);
      const known = book.marks[key];
      if (known === mark) continue;
      const item = book.items[key];
      if (known === undefined && !item && canonical(value) === canonical(line.start ?? null))
        continue;
      // Passed on until now by a version that had no place for it.
      if (first && item) continue;
      // Placed a while after it came, like an addon that had to be installed first.
      if (known === undefined && item && !line.load && canonical(item.v) === canonical(value)) {
        book.marks[key] = mark;
        continue;
      }
      book.marks[key] = mark;
      // What was there before the first sync is older than anything anyone changed since.
      const old = first ? Math.max(1, Math.min(now, line.when?.(key) ?? 1)) : 0;
      book.items[key] = { at: first ? old : Math.max(now, (item?.at ?? 0) + 1), v: value };
    }
    // Secret and large values aren't in the book, so there is nothing to offer again.
    if ((first || line.retry) && !line.load)
      for (const [key, item] of Object.entries(book.items)) {
        if (key in book.marks || ownerOf(lines, key) !== line) continue;
        if (item.v !== null || (first && key in held)) waiting[key] = item.v;
      }
    hand(book, lines, line, waiting);
  }
  return JSON.stringify(book) !== before;
}

function trim(book: SyncBook, now: number): void {
  for (const [key, item] of Object.entries(book.items))
    if (item.v === null && now - item.at > REMOVALS_KEPT_MS) delete book.items[key];
  const over = Object.keys(book.items).length - MAX_ITEMS;
  if (over <= 0) return;
  const weight = (key: string): number =>
    book.items[key].v === null ? 0 : key in book.marks ? 2 : 1;
  for (const key of Object.keys(book.items)
    .sort((a, b) => weight(a) - weight(b) || book.items[a].at - book.items[b].at)
    .slice(0, over))
    delete book.items[key];
}

/** Takes in what is newer than what is held, and hands it to the stores. */
export function merge(
  book: SyncBook,
  lines: readonly SyncLine[],
  incoming: SyncItems,
  now: number,
): string[] {
  const taken = new Map<SyncLine, Record<string, Json>>();
  const keys: string[] = [];
  for (const [key, item] of Object.entries(incoming)) {
    const held = book.items[key];
    if (held && held.at >= item.at) continue;
    const line = ownerOf(lines, key);
    if (isBig(key) && !line) continue;
    book.items[key] = { at: item.at, v: line?.load && item.v !== null ? "" : item.v };
    keys.push(key);
    // The store already holds this; writing it again would only wake up whoever listens.
    if (line && !line.load && item.v !== null && book.marks[key] === markOf(line, item.v)) continue;
    if (line) taken.set(line, { ...taken.get(line), [key]: item.v });
  }
  for (const [line, changes] of taken) hand(book, lines, line, changes);
  trim(book, now);
  return keys;
}

type Reply = {
  v: 1;
  items: SyncItems;
  want: string[];
  more: boolean;
  stremio: boolean;
  /** This side has things of its own it was not allowed to give. */
  closed?: boolean;
};

/** Everything newer here than what the other side has, as far as it fits. */
export function pick(
  book: SyncBook,
  lines: readonly SyncLine[],
  theirs: Record<string, number>,
  allowed: (key: string) => boolean,
): { items: SyncItems; more: boolean } {
  const items: SyncItems = {};
  let size = 0;
  let more = false;
  const keys = Object.keys(book.items)
    .filter((key) => allowed(key) && book.items[key].at > (theirs[key] ?? 0))
    .sort((a, b) => Number(isBig(a)) - Number(isBig(b)));
  for (const key of keys) {
    const { at, v } = book.items[key];
    const line = ownerOf(lines, key);
    const value = v !== null && line?.load ? line.load(key) : v;
    if (value === undefined) continue;
    const length = bytes(key) + bytes(JSON.stringify(value)) + 40;
    if (size > 0 && size + length > ANSWER_MAX) {
      more = true;
      break;
    }
    items[key] = { at, v: value };
    size += length;
  }
  return { items, more };
}

export type SyncHost = {
  book: SyncBook;
  lines: readonly SyncLine[];
  save: (book: SyncBook) => void;
  /** Keys and channel lists: what is unknown is dropped, and the first exchange replaces nothing. */
  secret?: boolean;
  /** The first sealed exchange with this phone. */
  first?: boolean;
  /** False when nothing may be given out, only taken in. */
  gives?: boolean;
  /** Signed in to Stremio here, which then carries progress and the watchlist itself. */
  stremio: boolean;
};

/** Answers one request of a paired phone. */
export function syncAnswer(host: SyncHost, body: Record<string, unknown>, now: number): LinkAnswer {
  if (body.v !== 1 || !body.items || typeof body.items !== "object" || Array.isArray(body.items))
    return refuse(400, "invalid");
  if (Object.keys(body.items).length > MAX_ITEMS) return refuse(400, "too-many");
  const only = Array.isArray(body.only)
    ? body.only.filter((part): part is string => typeof part === "string").slice(0, 50)
    : null;
  const carried = host.stremio && body.stremio === true;
  const allowed = (key: string): boolean =>
    (!only || starts(key, only)) && !(carried && starts(key, STREMIO_CARRIES));

  const seen = new Set(host.book.lines);
  look(host.book, host.lines, now);
  const sent = readItems(body.items, now);
  const theirs: Record<string, number> = {};
  for (const [key, item] of Object.entries(sent)) theirs[key] = item.at;
  const want: string[] = [];
  if (body.have && typeof body.have === "object" && !Array.isArray(body.have))
    for (const [key, at] of Object.entries(body.have).slice(0, MAX_ITEMS)) {
      if (typeof at !== "number" || !Number.isFinite(at) || !validKey(key)) continue;
      if (!(key in sent)) theirs[key] = Math.min(at, now);
      const newer = theirs[key] > (host.book.items[key]?.at ?? 0);
      if (newer && allowed(key) && !(key in sent) && (!isBig(key) || ownerOf(host.lines, key)))
        want.push(key);
    }
  const incoming = Object.fromEntries(Object.entries(sent).filter(([key]) => allowed(key)));
  if (host.secret)
    for (const [key, item] of Object.entries(incoming)) {
      const line = ownerOf(host.lines, key);
      if (!line) delete incoming[key];
      // Both sides had their own before they met. Each keeps it until someone changes one.
      else if ((host.first || !seen.has(line.key)) && key in host.book.marks) {
        const own = host.book.items[key];
        if (own) own.at = Math.max(own.at, item.at);
        delete incoming[key];
      }
    }
  merge(host.book, host.lines, incoming, now);
  host.save(host.book);
  const reply: Reply = {
    v: 1,
    ...(host.gives === false
      ? { items: {}, more: false, closed: true }
      : pick(host.book, host.lines, theirs, allowed)),
    want,
    stremio: host.stremio,
  };
  return answer(reply);
}
