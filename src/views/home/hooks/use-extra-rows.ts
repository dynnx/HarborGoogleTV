import { useEffect, useMemo, useState } from "react";
import type { Meta } from "@/lib/cinemeta";
import { isRowHidden } from "@/lib/home-customization";
import { useTabLocked } from "@/lib/parental";
import { tmdbTrendingMix, tmdbSeriesRow } from "@/lib/providers/tmdb";
import { TMDB_ANIME_ROWS } from "@/lib/providers/tmdb/tmdb-anime-rows";
import { useSettings } from "@/lib/settings";
import type { HomeRow, RowSpec } from "../home-types";
import { useHomeSportsWanted } from "./use-home-sports";

type ExtraSpec = RowSpec & { rank?: boolean };

const LOADED = new Map<string, Meta[]>();

/** Rows that load on their own, and only while they are switched on in "Customize home". */
export function useExtraRows(): { leading: HomeRow[]; trailing: HomeRow[] } {
  const { settings } = useSettings();
  const { tmdbKey: key, region, homeRows } = settings;
  const sports = useHomeSportsWanted();
  const mangaLocked = useTabLocked("manga");
  const specs = useMemo<ExtraSpec[]>(() => {
    if (!key) return [];
    return [
      {
        key: "tmdb-top10-mix",
        type: "movie",
        name: "Top 10 Today",
        rank: true,
        fetcher: (p) => tmdbTrendingMix(key, "day", p),
      },
      {
        key: "tmdb-airing-today",
        type: "series",
        name: "Airing Today",
        fetcher: (p) => tmdbSeriesRow(key, "airing_today", p),
      },
      ...TMDB_ANIME_ROWS.map((row) => ({
        key: row.key,
        type: "series" as const,
        name: row.title,
        fetcher: (p: number) => row.fetcher(key, p),
      })),
    ];
  }, [key]);
  const [, setLoads] = useState(0);
  const wanted = specs.filter((spec) => !isRowHidden(homeRows, spec.key));
  const wantedKeys = wanted.map((spec) => spec.key).join(",");
  const cacheKey = (row: string) => `${row}|${region}|${settings.uiLanguage ?? ""}`;
  useEffect(() => {
    let alive = true;
    for (const spec of wanted) {
      const at = cacheKey(spec.key);
      if (LOADED.has(at)) continue;
      void spec
        .fetcher(1)
        .then((metas) => {
          if (metas.length === 0) return;
          LOADED.set(at, metas);
          if (alive) setLoads((n) => n + 1);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKeys, specs, region, settings.uiLanguage]);

  const leading = useMemo<HomeRow[]>(() => {
    const own = (rowKey: string, name: string, kind: "sports" | "manga"): HomeRow => ({
      key: rowKey,
      type: "movie",
      name,
      kind,
      metas: [],
      page: 1,
      hasMore: false,
      noDedup: true,
    });
    return [
      ...(sports ? [own("home-sports", "Your Games", "sports")] : []),
      ...(mangaLocked ? [] : [own("home-manga", "Continue Reading", "manga")]),
    ];
  }, [sports, mangaLocked]);

  const trailing = specs.map<HomeRow>((spec) => ({
    ...spec,
    metas: LOADED.get(cacheKey(spec.key)) ?? [],
    page: 1,
    hasMore: false,
    noDedup: true,
  }));
  const loaded = trailing.map((row) => row.metas.length).join(",");
  return useMemo(
    () => ({ leading, trailing }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leading, specs, loaded],
  );
}
