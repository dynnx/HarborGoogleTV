import { useEffect, useState } from "react";
import { useLocalDay } from "@/hooks/use-local-day";
import { useMediaQuery } from "@/lib/use-media-query";
import { isFestiveSeason } from "@/lib/festive";
import { useSettings } from "@/lib/settings";
import "./festive-overlay.css";

/** Snow over the whole app. It never takes a click. */
export function FestiveOverlay() {
  const { settings } = useSettings();
  const wanted = settings.festiveSnow;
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
