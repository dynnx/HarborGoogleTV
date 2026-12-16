import { useEffect, useState } from "react";
import { useLocalDay } from "@/hooks/use-local-day";
import { useMediaQuery } from "@/lib/use-media-query";
import { isFestiveSeason } from "@/lib/festive";
import { useSettings } from "@/lib/settings";
import "./festive-overlay.css";

const FIRST_FLIGHT_MS = 8_000;
const FLIGHT_EVERY_MS = 5 * 60_000;
// Whether one has flown since Harbor opened; the next ones are further apart.
let hasFlown = false;

/** Snow over the whole app and, now and then, a sleigh. It never takes a click. */
export function FestiveOverlay() {
  const { settings } = useSettings();
  const wanted = settings.festiveSnow || settings.festiveSleigh;
  const season = isFestiveSeason(useLocalDay(wanted));
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const watched = useWindowInFront(wanted && season && !still);
  if (!wanted || !season || still) return null;
  return (
    <div className="festive-overlay" aria-hidden="true" data-paused={watched ? undefined : ""}>
      {settings.festiveSnow && (
        <>
          <div className="festive-snow festive-snow-far" />
          <div className="festive-snow festive-snow-mid" />
          <div className="festive-snow festive-snow-near" />
        </>
      )}
      {settings.festiveSleigh && watched && <Sleigh />}
    </div>
  );
}

/** Snow nobody is looking at should not cost battery: it waits while another window is in front. */
function useWindowInFront(active: boolean): boolean {
  const [front, setFront] = useState(true);
  useEffect(() => {
    if (!active) return;
    const look = () => setFront(!document.hidden && document.hasFocus());
    look();
    window.addEventListener("focus", look);
    window.addEventListener("blur", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.removeEventListener("focus", look);
      window.removeEventListener("blur", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [active]);
  return front;
}

function Sleigh() {
  const [flying, setFlying] = useState(false);
  useEffect(() => {
    if (flying) return;
    const timer = setTimeout(() => setFlying(true), hasFlown ? FLIGHT_EVERY_MS : FIRST_FLIGHT_MS);
    return () => clearTimeout(timer);
  }, [flying]);
  if (!flying) return null;
  return (
    <div
      className="festive-sleigh"
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) return;
        hasFlown = true;
        setFlying(false);
      }}
    >
      <svg viewBox="0 0 190 56" fill="none" focusable="false">
        <Reindeer x={4} />
        <Reindeer x={46} />
        <path
          d="M34 26q10 5 20 1M76 26q24 8 50 4"
          stroke="#d9b24c"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M124 22c2 12 8 18 20 18h24c9 0 14-8 13-22l-9 1c0 7-3 10-9 10h-19c-6 0-9-3-11-8Z"
          fill="#b3322c"
        />
        <path
          d="M122 47h46c8 0 13-3 15-8M136 40v7M162 40v7"
          stroke="#d9b24c"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path d="M158 28c-2-9 2-15 9-15s11 6 8 14Z" fill="#2f7d5b" />
        <path d="M140 29c0-9 3-13 8-13s9 4 9 13Z" fill="#d6453d" />
        <circle cx="147" cy="13" r="4.4" fill="#f2d3bd" />
        <path d="M143 14c0 6 2 8 5 8s4-3 4-7c-3 2-6 1-9-1Z" fill="#fff" />
        <path d="M142 11c1-6 8-8 13-2l-3 3Z" fill="#d6453d" />
        <circle cx="156" cy="10" r="1.8" fill="#fff" />
      </svg>
    </div>
  );
}

function Reindeer({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 4)`}>
      <path
        d="M9 18c4-2 13-2 19 0 3 1 4 4 3 8l3 11M29 27l-5 10M13 26l-8 8M15 27l1 11"
        stroke="#9a6a45"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M8 13c6 5 15 4 21 5 4 2 4 8-1 9-6 1-13 1-16-1-3-3-3-7-6-8Z" fill="#9a6a45" />
      <path d="M1 12c1-4 6-6 9-4 2 2 1 7-2 8-3 0-6-1-7-4Z" fill="#9a6a45" />
      <path
        d="M8 8C7 5 8 2 10 0M8 5 5 2M10 8c2-2 5-3 7-6M13 5l0-4"
        stroke="#c9a27c"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <circle cx="1.6" cy="13" r="1.5" fill="#d6453d" />
    </g>
  );
}
