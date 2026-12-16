import { useEffect, useMemo, useState } from "react";
import { hydrateShortEpg } from "@/lib/iptv/xtream-short-epg";
import { credsFromSource } from "@/lib/iptv/ingest/xtream-creds";
import type { EpgIndex, IptvChannel, IptvPlaylistSource } from "@/lib/iptv/types";

const MAX_CHANNELS = 120;

export function useXtreamEpgFallback(
  source: IptvPlaylistSource | null,
  channels: IptvChannel[],
  base: EpgIndex | null,
): EpgIndex | null {
  const [augmented, setAugmented] = useState<EpgIndex | null>(null);

  const creds = useMemo(() => {
    if (source?.kind !== "xtream" || !source.xtream) return null;
    return credsFromSource(source);
  }, [source]);

  const baseEmpty = !base || base.byChannel.size === 0;
  const subset = useMemo(() => channels.slice(0, MAX_CHANNELS), [channels]);

  useEffect(() => {
    if (!creds || !baseEmpty || subset.length === 0) {
      setAugmented(null);
      return;
    }
    let cancelled = false;
    hydrateShortEpg(creds, subset, base)
      .then((idx) => {
        if (!cancelled && idx && idx !== base) setAugmented(idx);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [creds, baseEmpty, subset, base]);

  return augmented && baseEmpty ? augmented : base;
}
