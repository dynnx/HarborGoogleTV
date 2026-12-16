import { useEffect, useRef } from "react";
import { WifiOff } from "lucide-react";
import { useDownloads } from "@/lib/download/downloads-store";
import { useT } from "@/lib/i18n";
import {
  setHomeStuck,
  setOfflineByChoice,
  useHomeStuck,
  useOffline,
  useOfflineByChoice,
} from "@/lib/offline-mode";
import { useView } from "@/lib/view";

export function useOnline(): boolean {
  return !useOffline();
}

// These show what is saved themselves.
const OFFLINE_PAGES = new Set(["home", "manga"]);

export function OfflineBanner() {
  const online = useOnline();
  const byChoice = useOfflineByChoice();
  const { view, setView } = useView();
  const items = useDownloads();
  const t = useT();
  const routed = useRef(false);
  const hasSaved = items.some((d) => d.status === "done");

  useEffect(() => {
    if (routed.current) return;
    routed.current = true;
    if (!online && hasSaved && !OFFLINE_PAGES.has(view)) setView("downloads");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const homeStuck = useHomeStuck();
  if (online && homeStuck && view === "home") {
    return (
      <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center">
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-edge-soft bg-elevated/95 py-2 ps-4 pe-2 shadow-[0_8px_28px_-8px_rgba(0,0,0,0.55)] backdrop-blur-md">
          <WifiOff size={14} strokeWidth={2.2} className="text-ink-subtle" />
          <span className="text-[12.5px] font-medium text-ink-muted">
            {t("Home couldn't load right now")}
          </span>
          <button
            onClick={() => {
              setHomeStuck(false);
              setOfflineByChoice(true);
            }}
            className="rounded-full bg-ink px-3 py-1 text-[12px] font-semibold text-canvas transition-opacity hover:opacity-90"
          >
            {t("Use offline mode")}
          </button>
          <button
            onClick={() => setHomeStuck(false)}
            className="rounded-full px-2 py-1 text-[12px] font-semibold text-ink-muted hover:text-ink"
          >
            {t("Not now")}
          </button>
        </div>
      </div>
    );
  }

  if (online || OFFLINE_PAGES.has(view)) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-full border border-edge-soft bg-elevated/95 py-2 ps-4 pe-2 shadow-[0_8px_28px_-8px_rgba(0,0,0,0.55)] backdrop-blur-md">
        <WifiOff size={14} strokeWidth={2.2} className="text-ink-subtle" />
        <span className="text-[12.5px] font-medium text-ink-muted">
          {byChoice
            ? t("Offline mode is on")
            : hasSaved
              ? t("You're offline. Your downloads still play.")
              : t("You're offline")}
        </span>
        {byChoice ? (
          <button
            onClick={() => setOfflineByChoice(false)}
            className="rounded-full bg-ink px-3 py-1 text-[12px] font-semibold text-canvas transition-opacity hover:opacity-90"
          >
            {t("Go online")}
          </button>
        ) : hasSaved && view !== "downloads" ? (
          <button
            onClick={() => setView("downloads")}
            className="rounded-full bg-ink px-3 py-1 text-[12px] font-semibold text-canvas transition-opacity hover:opacity-90"
          >
            {t("nav.downloads")}
          </button>
        ) : (
          <span className="w-1.5" />
        )}
      </div>
    </div>
  );
}
