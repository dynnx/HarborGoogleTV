import { useEffect } from "react";
import { useView } from "@/lib/view";
import { nativeUpdaterAvailable } from "@/lib/tv-update/native";
import {
  checkForTvUpdate,
  resumeTvUpdateAfterPermission,
  setTvUpdatePlayback,
  tvAutoCheckDue,
  useTvUpdate,
} from "@/lib/tv-update/store";
import { BpUpdateDialog } from "./bp-update-dialog";

// Long enough for Home to finish loading on a slow stick before GitHub is asked.
const SETTLE_MS = 20_000;

/**
 * Looks for an update when Harbor opens or comes back on screen, at most every
 * 6 hours, and only while nothing plays. Google TV app only (bp-tv-app.tsx).
 */
export function BpUpdateWatch() {
  const { player, topKind } = useView();
  const s = useTvUpdate();
  const playing = !!player || topKind === "live" || topKind === "vod";

  useEffect(() => setTvUpdatePlayback(playing), [playing]);

  useEffect(() => {
    if (playing || !nativeUpdaterAvailable()) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (tvAutoCheckDue()) void checkForTvUpdate(false);
      }, SETTLE_MS);
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void resumeTvUpdateAfterPermission();
      arm();
    };
    arm();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [playing]);

  return s.prompt && !playing ? <BpUpdateDialog /> : null;
}
