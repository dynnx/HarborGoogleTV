import { lazy, Suspense, useEffect, useRef, type RefObject } from "react";
import type { PlayerBridge, PlayerSnapshot } from "@/lib/player/bridge";
import { useSettings } from "@/lib/settings";
import { takeTrackBefore } from "@/lib/subling/tv/session";
import type { PlayerSrc } from "@/lib/view";

const BpSublingLayer = lazy(() =>
  import("./bp-subling-layer").then((m) => ({ default: m.BpSublingLayer })),
);

export type BpSublingProps = {
  src: PlayerSrc;
  snap: PlayerSnapshot;
  bridgeRef: RefObject<PlayerBridge | null>;
  metaImdbId: string | null;
};

/** Subling on the player's stage. Nothing of it is loaded while it is off. */
export function BpSubling({ hidden, ...props }: BpSublingProps & { hidden: boolean }) {
  const on = useSettings().settings.sublingTv?.on === true;
  const was = useRef(on);
  const { bridgeRef, src } = props;

  useEffect(() => {
    takeTrackBefore();
  }, [src.url]);

  useEffect(() => {
    const turnedOff = was.current && !on;
    was.current = on;
    const before = turnedOff ? takeTrackBefore() : null;
    if (before) bridgeRef.current?.setSubtitleTrack(before.id);
  }, [on, bridgeRef]);

  if (!on || hidden) return null;
  return (
    <Suspense fallback={null}>
      <BpSublingLayer {...props} />
    </Suspense>
  );
}
