import { useEffect, useMemo, useRef, useState } from "react";
import type { MangaListing } from "@/lib/manga/directory";
import type { MangaChapter, MangaSummary } from "@/lib/manga/model";
import { linkListing, placesFor } from "@/lib/manga/reading-links";
import { preferredSource, rememberSource } from "@/lib/manga/reading-prefs";
import { aggregateSubProviders, ensureMangaSources } from "@/lib/manga/sources";
import {
  bestSource,
  checkSource,
  languagesOf,
  readableChapters,
  splitRouted,
  type SourceRow,
} from "@/lib/manga/source-match";
import type { MangaProvider } from "@/lib/manga/types";
import { useMangaProgressList, type MangaProgressEntry } from "@/lib/manga-progress";
import { bpMangaLanguage, useBpMangaSourceList } from "./use-bp-manga";

const FIRST_HIT_MS = 2_000;
// A hit in another language is worth waiting longer to better.
const OTHER_LANGUAGE_MS = 12_000;
const CACHE_MS = 10 * 60_000;
// names: how many names were asked for. AniList can add some after the first look.
const cache = new Map<string, { at: number; names: number; state: SourceRow["state"] }>();

export type BpMangaSourceChoice = {
  id: string;
  name: string;
  provider: MangaProvider;
  manga: MangaSummary;
  chapters: MangaChapter[];
};

export type BpMangaTitleState = {
  rows: SourceRow[];
  /** Every source has answered. */
  settled: boolean;
  ready: boolean;
  any: boolean;
  language: string;
  chosen: BpMangaSourceChoice | null;
  /** Newest reading place first. */
  places: MangaProgressEntry[];
  choose: (id: string) => void;
  choiceFor: (id: string) => BpMangaSourceChoice | null;
  recheck: () => void;
};

export function useBpMangaTitle(listing: MangaListing): BpMangaTitleState {
  const { sources, any, ready } = useBpMangaSourceList();
  const progress = useMangaProgressList();
  const places = useMemo(() => placesFor(listing, progress), [listing, progress]);
  const [rows, setRows] = useState<SourceRow[]>([]);
  const [hand, setHand] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const providers = useRef(new Map<string, MangaProvider>());
  const hitAt = useRef(0);
  const language = bpMangaLanguage();
  const signature = sources.map((s) => s.id).join("|");
  const names = listing.altTitles.length;

  useEffect(() => {
    let stopped = false;
    setOpen(false);
    hitAt.current = 0;
    void ensureMangaSources().then(() => {
      if (stopped) return;
      const list = aggregateSubProviders();
      providers.current = new Map(list.map((p) => [p.id, p]));
      const fresh = (id: string) => {
        const hit = cache.get(`${listing.key}|${id}`);
        if (!hit || attempt > 0 || Date.now() - hit.at > CACHE_MS) return null;
        return hit.state.kind === "missing" && hit.names !== names ? null : hit.state;
      };
      setRows(
        list.map((p) => ({ id: p.id, name: p.name, state: fresh(p.id) ?? { kind: "looking" } })),
      );
      // Places read before, and a title only a source knows, name the copy outright.
      const known = new Map<string, MangaSummary>();
      const name = (id: string) => {
        const at = splitRouted(id);
        if (at && !known.has(at.source))
          known.set(at.source, { id, title: listing.title, cover: listing.cover });
      };
      if (listing.key.startsWith("s:")) name(listing.key.slice(2));
      for (const place of places) name(place.id);
      for (const provider of list) {
        if (fresh(provider.id)) continue;
        void checkSource(provider, listing, known.get(provider.id)).then((state) => {
          if (stopped) return;
          if (state.kind === "found" || state.kind === "missing")
            cache.set(`${listing.key}|${provider.id}`, {
              at: Date.now(),
              names,
              state,
            });
          setRows((held) => held.map((row) => (row.id === provider.id ? { ...row, state } : row)));
        });
      }
    });
    return () => {
      stopped = true;
    };
    // places only name copies already known; a page turn must not ask every source again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing.key, names, signature, attempt]);

  const settled = rows.length > 0 && rows.every((row) => row.state.kind !== "looking");
  const found = rows.filter((row) => row.state.kind === "found");
  const own = found.some(
    (row) =>
      row.state.kind === "found" &&
      languagesOf(row.state.chapters).some((code) => code.split("-")[0] === language.split("-")[0]),
  );

  useEffect(() => {
    if (open || found.length === 0) return;
    if (settled) {
      setOpen(true);
      return;
    }
    hitAt.current ||= Date.now();
    const wait = hitAt.current + (own ? FIRST_HIT_MS : OTHER_LANGUAGE_MS) - Date.now();
    const timer = window.setTimeout(() => setOpen(true), Math.max(0, wait));
    return () => window.clearTimeout(timer);
  }, [open, settled, own, found.length]);

  const choiceFor = (id: string): BpMangaSourceChoice | null => {
    const row = rows.find((r) => r.id === id);
    const provider = providers.current.get(id);
    if (!provider || row?.state.kind !== "found") return null;
    return {
      id,
      name: row.name,
      provider,
      manga: row.state.manga,
      chapters: readableChapters(row.state.chapters, language),
    };
  };

  // Reading goes on where it was last, so that source is the one to open on.
  const placed = places[0] ? splitRouted(places[0].id)?.source : undefined;
  const placedRow = rows.find((r) => r.id === placed);
  const chosenId = hand
    ? hand
    : placedRow?.state.kind === "found"
      ? placedRow.id
      : placedRow?.state.kind === "looking"
        ? null
        : open
          ? (bestSource(rows, language, preferredSource(listing.key))?.id ?? null)
          : null;
  // Frozen once made: a slower source must not swap the chapters under the ring.
  const first = useRef<{ key: string; id: string } | null>(null);
  if (chosenId && first.current?.key !== `${listing.key}|${attempt}`)
    first.current = { key: `${listing.key}|${attempt}`, id: chosenId };
  const settledId =
    hand ?? (first.current?.key === `${listing.key}|${attempt}` ? first.current.id : null);
  const chosen = useMemo(
    () => (settledId ? choiceFor(settledId) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settledId, rows, language],
  );

  useEffect(() => {
    for (const row of rows)
      if (row.state.kind === "found") linkListing(row.state.manga.id, listing);
  }, [rows, listing]);

  return {
    rows,
    settled,
    ready,
    any,
    language,
    chosen,
    places,
    choose: (id) => {
      setHand(id);
      rememberSource(listing.key, id);
    },
    choiceFor,
    recheck: () => setAttempt((n) => n + 1),
  };
}
