import { useEffect, useRef, useState } from "react";
import { useSubtitleContext } from "@/components/player/subtitle-menu/subtitle-context-store";
import { useSubtitleSearch } from "@/components/player/subtitle-menu/subtitle-search-store";
import { useAuth } from "@/lib/auth";
import { isLivePlaybackSrc } from "@/lib/player/live-src";
import { useSettings } from "@/lib/settings";
import {
  sameSublingLanguage,
  sublingCode,
  sublingState,
  sublingTrack,
  type SublingState,
} from "@/lib/subling/tv/config";
import { rememberTrackBefore, takeSublingAsk } from "@/lib/subling/tv/session";
import { gatherSubtitleAddons } from "@/lib/subtitles/addon-source";
import { languageName } from "@/lib/subtitles/language";
import { providerLabel, subtitleLoadMetadataOf } from "@/lib/subtitles/provider-label";
import { MANUAL_SUBTITLE_TIMEOUTS, searchSubtitles } from "@/lib/subtitles/search";
import type { SubResult } from "@/lib/subtitles/types";
import type { BpSublingProps } from "./bp-subling";

// The player settles its own choice of subtitles while a film starts, so one pick may not hold.
const TRIES = 4;
const RETRY_MS = 5000;
// Pier's own search goes first: it knows more about the file.
const SEARCH_AFTER_MS = 6000;

export type SublingTrack = {
  state: SublingState;
  search: "none" | "searching" | "nothing";
};

/** Puts subtitles in the language being learned on, from the film or from the viewer's add-ons. */
export function useSublingTrack(
  { src, snap, bridgeRef, metaImdbId }: BpSublingProps,
  learning: string,
  native: string,
): SublingTrack {
  const { settings } = useSettings();
  const { authKey } = useAuth();
  const context = useSubtitleContext();
  const ownSearch = useSubtitleSearch()?.status === "searching";
  const [search, setSearch] = useState<SublingTrack["search"]>("none");
  const tries = useRef(0);
  const asked = useRef(false);
  const [again, setAgain] = useState(0);
  const [broken, setBroken] = useState<string[]>([]);

  const tracks = snap.subtitleTracks;
  const selected = tracks.find((x) => x.selected) ?? null;
  const best = sublingTrack(
    tracks.filter((x) => !broken.includes(x.id)),
    learning,
  );
  const state = sublingState(selected, learning, native);
  const live = isLivePlaybackSrc(src);
  const fits = !!selected && sameSublingLanguage(sublingCode(selected.lang), learning);
  const started = snap.durationSec > 0 || snap.positionSec > 0;
  const title = src.meta.name ?? "";
  const season = context?.searchSeason ?? src.episode?.season ?? undefined;
  const episode = context?.searchEpisode ?? src.episode?.episode ?? undefined;

  useEffect(() => {
    tries.current = 0;
    setSearch("none");
    setBroken([]);
    asked.current = takeSublingAsk();
  }, [src.url, learning]);

  const mayPick = () => asked.current || bridgeRef.current?.canAutoSelectSubtitle?.() !== false;

  const finding = search === "searching";
  const bestId = best?.id ?? null;
  const selectedId = selected?.id ?? null;
  const ready = state.kind === "ready" && fits;
  useEffect(() => {
    if (!started || live || !bestId || ready || bestId === selectedId || finding) return;
    if (tries.current >= TRIES || !mayPick()) return;
    const timer = setTimeout(() => {
      tries.current += 1;
      rememberTrackBefore(selectedId);
      bridgeRef.current?.setSubtitleTrack(bestId, asked.current ? "manual" : "automatic");
      asked.current = false;
      // A file that didn't load leaves everything as it was, so look again in a while.
      later = setTimeout(() => {
        if (tries.current > 1) {
          tries.current = 0;
          setBroken((ids) => [...ids, bestId]);
        }
        setAgain((n) => n + 1);
      }, RETRY_MS);
    }, 250);
    let later: ReturnType<typeof setTimeout> | undefined;
    return () => {
      clearTimeout(timer);
      clearTimeout(later);
    };
    // mayPick reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, live, bestId, selectedId, ready, finding, again]);

  const inputs = useRef({ settings, authKey, context, selectedId });
  inputs.current = { settings, authKey, context, selectedId };
  const type = src.episode || src.meta.type === "series" ? "series" : "movie";
  const wants = started && !live && (!bestId || finding) && !ownSearch && (!!metaImdbId || !!title);
  useEffect(() => {
    if (!wants || search === "nothing" || !mayPick()) return;
    let on = true;
    const run = async () => {
      setSearch("searching");
      const { settings: s, authKey: key, context: ctx } = inputs.current;
      const enabled = s.subProvidersEnabled ?? {};
      const langs = [languageName(learning.split("-")[0])];
      const found = await searchSubtitles(
        {
          imdbId: metaImdbId ?? undefined,
          title: metaImdbId ? undefined : title,
          type,
          season,
          episode,
          langs,
          candidateIds: ctx?.candidateIds,
          stremioId: ctx?.stremioId ?? undefined,
        },
        {
          ...MANUAL_SUBTITLE_TIMEOUTS,
          providers: {
            wyzie: metaImdbId ? enabled.wyzie === true : true,
            addons: enabled.addons ?? true,
            opensubtitles: enabled.opensubtitles ?? true,
          },
          wyzieApiKey: s.wyzieApiKey || null,
          addons: await gatherSubtitleAddons(key).catch(() => []),
          preferredLangs: langs,
          extra: {
            userAgent: "Harbor",
            netAllowed: true,
            subdlApiKey: s.subdlApiKey || null,
            subsourceApiKey: s.subsourceApiKey || null,
            enabled: { subdl: enabled.subdl === true, subsource: enabled.subsource === true },
          },
        },
      );
      const readable = (r: SubResult) =>
        sameSublingLanguage(sublingCode(r.lang), learning) && !r.machineTranslated && !r.forced;
      for (const r of found.filter(readable).slice(0, 3)) {
        if (!on || !mayPick()) return;
        rememberTrackBefore(inputs.current.selectedId);
        const loaded = await bridgeRef.current?.addSubtitle(
          r.url,
          r.lang,
          providerLabel(r),
          true,
          subtitleLoadMetadataOf(r),
          asked.current ? "manual" : "automatic",
        );
        if (loaded) {
          asked.current = false;
          if (on) setSearch("none");
          return;
        }
      }
      if (on) setSearch("nothing");
    };
    const timer = setTimeout(
      () => void run().catch(() => on && setSearch("nothing")),
      asked.current ? 300 : SEARCH_AFTER_MS,
    );
    return () => {
      on = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wants, learning, metaImdbId, title, type, season, episode]);

  return { state, search: bestId ? "none" : search };
}
