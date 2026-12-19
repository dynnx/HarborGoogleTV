import { useEffect, useSyncExternalStore } from "react";
import { askSubling } from "../host";
import type { SublingToken } from "./line";

/** Everything the TV asks of Subling's background (public/subling/host/tv-engine.js). */

const STAY_MS = 60_000;

let users = 0;
let wanted = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function want(next: boolean): void {
  if (wanted === next) return;
  wanted = next;
  for (const l of listeners) l();
}

/** Keeps the engine loaded while a screen needs it, and a minute longer so sync can finish. */
export function useSublingEngine(needed: boolean): void {
  useEffect(() => {
    if (!needed) return;
    users += 1;
    if (timer) clearTimeout(timer);
    want(true);
    return () => {
      users -= 1;
      if (users > 0) return;
      timer = setTimeout(() => want(false), STAY_MS);
    };
  }, [needed]);
}

export function useSublingEngineOn(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => wanted,
    () => false,
  );
}

export type SublingMeaning = {
  translation: string;
  reading: string;
  base: string;
  note: string;
  dict: { pos: string; terms: string[] }[];
};
export type SublingMore = {
  defs: { pos: string; defs: string[] }[];
  examples: { text: string; translation: string }[];
};
export type SublingNote = {
  word: string;
  lang: string;
  sentence: string;
  sentenceTranslation: string;
  wordTranslation: string;
  reading: string;
  definition: string;
  title: string;
  site: string;
  key: string;
  time: number;
};
export type SublingCard = {
  id: string;
  lang: string;
  word: string;
  reading?: string;
  sentence?: string;
  sentenceTranslation?: string;
  wordTranslation?: string;
  definition?: string;
  title?: string;
};
export type SublingDeck = { lang: string; name: string; total: number; due: number };
export type SublingReview = { card: SublingCard | null; left: number; buttons: string[] };
export type SublingListed = {
  id: string;
  word: string;
  translation: string;
  sentence: string;
  title: string;
};
export type SublingSync = {
  connected: boolean;
  login?: string;
  lastSync?: number;
  lastError?: string | null;
  busy?: boolean;
  signin?: boolean;
};
export type SublingSignIn = { id: string; code: string; url: string; interval: number };

const ask = askSubling;
/** A request to Subling's background, which answers sync and cards only to its own pages. */
const own = <T>(message: object) => ask<T>({ type: "tv.own", message });

export const subling = {
  configure: (target: string, native: string) =>
    ask<boolean>({ type: "tv.configure", target, native }),
  languages: () => ask<{ target: string; native: string }>({ type: "tv.languages" }),
  line: (text: string, lang: string) => ask<SublingToken[]>({ type: "tv.line", text, lang }),
  translate: async (text: string, sl: string, tl: string) =>
    (await own<{ text?: string }>({ type: "translate", text, sl, tl })).text ?? "",
  translateBatch: (lines: string[], sl: string, tl: string) =>
    ask<(string | null)[]>({ type: "translateBatch", lines, sl, tl }),
  glosses: (words: string[], sl: string, tl: string) =>
    own<Record<string, string>>({ type: "glosses", words, sl, tl }),
  readings: (words: string[], lang: string) =>
    ask<Record<string, string>>({ type: "tv.readings", words, lang }),
  meaning: (word: string, lang: string, native: string) =>
    ask<SublingMeaning>({ type: "tv.meaning", word, lang, native }),
  more: (word: string, lang: string, native: string) =>
    ask<SublingMore>({ type: "tv.more", word, lang, native }),
  rank: (word: string, lang: string) => ask<number>({ type: "tv.rank", word, lang }),
  speech: (text: string, lang: string) => ask<string>({ type: "tv.speech", text, lang }),
  setWord: (lang: string, word: string, status: number) =>
    own({ type: "words.set", lang, word, status, explicit: true }),
  lookedUp: (entry: object) => own({ type: "history.add", entry }),
  save: (note: SublingNote) => ask<string>({ type: "tv.save", note, learning: true }),
  keepLine: (bookmark: object) => own<{ id: string }>({ type: "bookmarks.add", bookmark }),
  dropLine: (id: string) => own({ type: "bookmarks.remove", id }),
  counts: (lang: string) =>
    ask<{ learning: number; known: number; decks: SublingDeck[] }>({ type: "tv.counts", lang }),
  cards: () => ask<SublingCard[]>({ type: "tv.cards" }),
  history: () => ask<SublingListed[]>({ type: "tv.history" }),
  lines: () => ask<SublingListed[]>({ type: "tv.bookmarks" }),
  next: (lang: string) => ask<SublingReview>({ type: "tv.next", lang }),
  grade: (id: string, grade: number) => own({ type: "cards.grade", id, grade }),
  removeCard: (id: string) => own({ type: "cards.remove", id }),
  sync: {
    status: () => own<SublingSync>({ type: "sync.status" }),
    now: () => ask({ type: "tv.sync.now" }),
    start: () => ask<boolean>({ type: "tv.sync.start" }),
    leave: () => ask<boolean>({ type: "tv.sync.leave" }),
    signIn: () => own<SublingSignIn>({ type: "sync.signin.start" }),
    poll: (id: string) =>
      own<{ done?: boolean; interval?: number }>({ type: "sync.signin.poll", id }),
    cancel: (id: string) => own({ type: "sync.signin.cancel", id }),
    disconnect: () => own({ type: "sync.disconnect" }),
  },
};
