import { invoke } from "@tauri-apps/api/core";
import { useEffect, type RefObject } from "react";
import type { PlayerBridge } from "@/lib/player/bridge";
import { isMacDesktop } from "@/lib/platform";

/**
 * In full screen, runs the display at a rate the video's own divides evenly (src-tauri's
 * display_rate.rs), and gives it back its usual one afterwards.
 */
export function useMatchDisplayRate(params: {
  bridgeRef: RefObject<PlayerBridge | null>;
  enabled: boolean;
  source: string;
  ready: boolean;
}): void {
  const { bridgeRef, enabled, source, ready } = params;
  const on = enabled && ready && isMacDesktop();
  useEffect(() => {
    if (!on) return;
    let left = false;
    void (async () => {
      const read = (name: string) => bridgeRef.current?.readProp?.(name).catch(() => null);
      const fps = Number((await read("container-fps")) || (await read("estimated-vf-fps")));
      if (left || !(fps > 10 && fps < 130)) return;
      await invoke("display_match_rate", { fps }).catch(() => {});
      if (left) restore();
    })();
    return () => {
      left = true;
      restore();
    };
  }, [bridgeRef, on, source]);
}

function restore(): void {
  void invoke("display_restore_rate").catch(() => {});
}
