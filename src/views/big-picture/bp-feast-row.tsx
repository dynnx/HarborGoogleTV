import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import { useLocalDay } from "@/hooks/use-local-day";
import { CHRISTMAS_HOME_PICKS } from "@/lib/christmas";
import { isChristmasSeason } from "@/lib/christmas-season";
import type { Meta } from "@/lib/cinemeta";
import { useSettings } from "@/lib/settings";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { bpHeroArt } from "./bp-art";
import { onBpCardVisible } from "./bp-card-visible";
import { CHRISTMAS_ROW } from "./bp-home-mix";
import { BpRowHeader } from "./bp-row-header";
import { BpTile } from "./bp-tile";

const PICKS: readonly Meta[] = CHRISTMAS_HOME_PICKS;
// The picture melts into whatever is behind the row, so it has no edge. One mask, never moved.
const MELT = "linear-gradient(to bottom, transparent 0%, black 15%, black 72%, transparent 100%)";
// The Polar Express: its train fills the part of the picture that shows above the posters.
const SCENE = PICKS.find((meta) => meta.id === "tt0338348") ?? PICKS[0];
const FEAST_VARS = {
  "--bp-row-title": "calc(clamp(22px, 3.9vh, 44px) * var(--bp-up, 1))",
} as CSSProperties;

/** Christmas Picks shows in season, unless Christmas is switched off or Home is the plain one. */
export function useBpChristmas(): boolean {
  const { settings } = useSettings();
  const today = useLocalDay(true);
  return (
    isChristmasSeason(today) &&
    settings.christmasBanner !== "disabled" &&
    settings.homeMode !== "classic"
  );
}

/** Christmas Picks: plain posters laid over one wide picture that fades into the page. */
export const BpFeastRow = memo(function BpFeastRow({
  title,
  onSelect,
}: {
  title: string;
  onSelect: (meta: Meta) => void;
}) {
  const rowRef = useRef<HTMLElement | null>(null);
  const [near, setNear] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const picture = useProxiedImageSrc(near ? bpHeroArt(SCENE?.background) : undefined);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    return onBpCardVisible(row, () => setNear(true));
  }, []);

  return (
    <section
      ref={rowRef}
      data-bp-row
      data-bp-row-key={CHRISTMAS_ROW}
      data-bp-row-tab="movies"
      aria-label={title}
      className="relative"
      style={{ paddingTop: "var(--bp-feast-top)" }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ WebkitMaskImage: MELT, maskImage: MELT }}
      >
        {picture && (
          <img
            src={picture}
            alt=""
            decoding="async"
            onLoad={() => setLoaded(true)}
            className={`h-full w-full object-cover object-[50%_12%] transition-opacity duration-[var(--bp-dur-slow)] ${
              loaded ? "opacity-100" : "opacity-0"
            }`}
          />
        )}
        {loaded && <span className="absolute inset-0 bg-black/15" />}
      </div>
      <div className="relative" style={FEAST_VARS}>
        <BpRowHeader title={title} />
        <div
          data-bp-scroll-x
          className="flex gap-[var(--bp-track-gap)] overflow-x-auto px-[var(--bp-gutter)] pt-[clamp(12px,1.5vh,24px)] pb-[clamp(30px,5vh,56px)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {PICKS.map((meta) => (
            <BpTile key={meta.id} meta={meta} onSelect={onSelect} bare />
          ))}
        </div>
      </div>
    </section>
  );
});
