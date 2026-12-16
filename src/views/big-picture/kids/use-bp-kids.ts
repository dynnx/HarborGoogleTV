import { useCallback, useEffect, useMemo, useState } from "react";
import { topMovies, type Meta } from "@/lib/cinemeta";
import { kidsCap, type KidsAge } from "@/lib/kids-age";
import { recentlyPlayed } from "@/lib/playback-history";
import { useSettings } from "@/lib/settings";
import type { HomeRow } from "@/views/home/home-types";
import { dropUnreleased, dropUnsafeCinemetaKids, dropUnsafeGenres } from "@/views/kids/kids-filter";
import { buildKidsHero, kidsSpecs } from "@/views/kids/kids-specs";

const FULL_PAGE = 14;
const SHORTEST_ROW = 4;
const TV_ROWS = new Set(["kids-tv", "family-tv"]);

const safe = (metas: Meta[]) => dropUnsafeGenres(dropUnreleased(metas));

async function fromTmdb(key: string, age: KidsAge): Promise<HomeRow[]> {
  const cap = kidsCap(age);
  const specs = kidsSpecs(key, cap);
  const [hero, ...pages] = await Promise.all([
    buildKidsHero(key, recentlyPlayed(), cap).catch(() => [] as Meta[]),
    ...specs.map((spec) => spec.fetcher(1).catch(() => [] as Meta[])),
  ]);
  const rows: HomeRow[] = specs.map((spec, i) => ({
    key: spec.key,
    type: TV_ROWS.has(spec.key) ? "series" : "movie",
    name: spec.title,
    metas: safe(pages[i]),
    page: 1,
    hasMore: pages[i].length >= FULL_PAGE,
    fetcher: (page) => spec.fetcher(page).then(safe),
  }));
  return [
    {
      key: "kids-hero",
      type: "movie",
      name: "What should we watch?",
      metas: safe(hero),
      page: 1,
      hasMore: false,
    },
    ...rows,
  ];
}

async function fromCinemeta(): Promise<HomeRow[]> {
  const lists = await Promise.all(
    ["Animation", "Family"].map((genre) =>
      topMovies(genre)
        .then((metas) => dropUnsafeCinemetaKids(dropUnreleased(metas)))
        .catch(() => [] as Meta[]),
    ),
  );
  return ["Animated Movies", "Family Movies"].map((name, i) => ({
    key: `kids-cinemeta-${i}`,
    type: "movie" as const,
    name,
    metas: lists[i],
    page: 1,
    hasMore: false,
  }));
}

/** Nothing repeated from an earlier row, and no row left with a handful of cards. */
function withoutRepeats(rows: HomeRow[]): HomeRow[] {
  const seen = new Set<string>();
  return rows
    .map((row) => ({
      ...row,
      metas: row.metas.filter((meta) => !seen.has(meta.id) && Boolean(seen.add(meta.id))),
    }))
    .filter((row) => row.metas.length >= SHORTEST_ROW);
}

export function useBpKids(age: KidsAge): {
  rows: HomeRow[];
  state: "loading" | "ready" | "empty";
  tmdbKey: string;
  retry: () => void;
} {
  const key = useSettings().settings.tmdbKey.trim();
  const [loaded, setLoaded] = useState<{ for: string; rows: HomeRow[] } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Without a TMDB key there are no certificates to cap by, so age changes nothing.
  const want = `${key ? age : "cinemeta"}|${key}|${attempt}`;

  useEffect(() => {
    let stopped = false;
    void (key ? fromTmdb(key, age) : fromCinemeta()).then((rows) => {
      if (!stopped) setLoaded({ for: want, rows });
    });
    return () => {
      stopped = true;
    };
  }, [key, age, want]);

  const rows = useMemo(
    () => (loaded?.for === want ? withoutRepeats(loaded.rows) : []),
    [loaded, want],
  );
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return {
    rows,
    state: loaded?.for !== want ? "loading" : rows.length > 0 ? "ready" : "empty",
    tmdbKey: key,
    retry,
  };
}
