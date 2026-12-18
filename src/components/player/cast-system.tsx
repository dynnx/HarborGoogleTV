import { Airplay, Cast } from "lucide-react";
import { useEffect, useState } from "react";
import { remotePromptProblem, systemPickers, type PickerVideo } from "@/lib/cast/system-cast";
import { useT } from "@/lib/i18n";

/**
 * AirPlay and Google Cast through the system's or the browser's own picker, for a film the page's
 * <video> plays. Renders nothing where neither picker exists.
 */
export function CastSystemPickers({
  video,
  onPicked,
}: {
  video: () => HTMLVideoElement | null;
  onPicked: () => void;
}) {
  const t = useT();
  const el = video() as (HTMLVideoElement & PickerVideo) | null;
  const { airplay, googleCast } = systemPickers(el);
  const [airplayFound, setAirplayFound] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!el || !airplay) return;
    // WebKit answers as soon as someone listens, and again whenever a receiver comes or goes.
    const hear = (e: Event) =>
      setAirplayFound((e as Event & { availability?: string }).availability === "available");
    el.addEventListener("webkitplaybacktargetavailabilitychanged", hear);
    return () => el.removeEventListener("webkitplaybacktargetavailabilitychanged", hear);
  }, [el, airplay]);

  if (!el || (!airplay && !googleCast)) return null;

  const row =
    "flex items-center gap-3 rounded-lg px-2.5 py-2 text-start outline-none transition-colors hover:bg-canvas/65 focus-visible:ring-2 focus-visible:ring-accent";
  const tile =
    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-canvas/55 text-ink-muted";

  return (
    <section
      aria-label={t("Cast with this device's picker")}
      className="mb-2 flex flex-col gap-1 border-b border-edge-soft pb-2"
    >
      {airplay && (
        <button
          type="button"
          data-cast-device
          className={row}
          onClick={() => {
            setProblem(null);
            el.webkitShowPlaybackTargetPicker?.();
            onPicked();
          }}
        >
          <span className={tile}>
            <Airplay size={17} strokeWidth={2.1} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13px] font-medium text-ink">{t("AirPlay")}</span>
            <span className="text-[11px] leading-snug text-ink-subtle">
              {airplayFound === false
                ? t("No AirPlay device found yet")
                : t("Apple TV, AirPlay 2 TVs and speakers")}
            </span>
          </span>
        </button>
      )}
      {googleCast && (
        <button
          type="button"
          data-cast-device
          className={row}
          onClick={() => {
            setProblem(null);
            el.remote!.prompt().then(onPicked, (error: unknown) =>
              setProblem(remotePromptProblem(error)),
            );
          }}
        >
          <span className={tile}>
            <Cast size={17} strokeWidth={2.1} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13px] font-medium text-ink">{t("Google Cast")}</span>
            <span className="text-[11px] leading-snug text-ink-subtle">
              {t("Chromecast and Google TV")}
            </span>
          </span>
        </button>
      )}
      {problem && (
        <p role="alert" className="px-1 text-[12px] leading-snug text-rose-200">
          {t(problem)}
        </p>
      )}
    </section>
  );
}
