import { useCallback, useEffect } from "react";
import type { Chapter } from "@/lib/player/bridge";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { useBpStudio } from "../studio";
import { S_CARD, S_ROW, S_SCRIM, S_TITLE } from "./bp-player-studio";

const clock = (sec: number) => {
  const whole = Math.max(0, Math.floor(sec));
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return `${hours ? `${hours}:${two(minutes)}` : minutes}:${two(whole % 60)}`;
};

/** The chapters of an audiobook or video. The ring starts on the one playing now. */
export function BpPlayerChapters({
  chapters,
  positionSec,
  onSeek,
  onClose,
}: {
  chapters: Chapter[];
  positionSec: number;
  onSeek: (sec: number) => void;
  onClose: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const claim = useCallback(() => {
    onClose();
    return true;
  }, [onClose]);
  useEffect(() => pushBpBack(claim), [claim]);
  const now = Math.max(0, chapters.filter((c) => c.startSec <= positionSec + 0.5).length - 1);
  if (studio) {
    return (
      <div data-bp-dialog className={S_SCRIM}>
        <div className={`${S_CARD} max-h-[min(86vh,900px)] w-[min(88vw,900px)]`}>
          <h2
            className={`${S_TITLE} shrink-0 px-[clamp(20px,2.2vw,44px)] pb-[clamp(8px,1vh,14px)] pt-[clamp(20px,3vh,40px)]`}
          >
            {t("Chapters")}
          </h2>
          <div
            data-bp-scroll-y
            className="flex min-h-0 flex-col gap-[clamp(5px,0.7vh,10px)] overflow-y-auto px-[clamp(20px,2.2vw,44px)] pb-[clamp(20px,3vh,40px)] pt-[8px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {chapters.map((chapter, index) => (
              <button
                key={`${index}:${chapter.startSec}`}
                type="button"
                data-bp-focusable
                data-bp-chip
                data-bp-autofocus={index === now ? "true" : undefined}
                aria-current={index === now || undefined}
                aria-pressed={index === now}
                onClick={() => {
                  onSeek(chapter.startSec);
                  onClose();
                }}
                className={`${S_ROW} min-h-[clamp(46px,6.4vh,70px)] shrink-0 justify-between text-[clamp(15px,2.1vh,23px)] font-medium`}
              >
                <span className="truncate">
                  {chapter.title || t("Chapter {n}", { n: index + 1 })}
                </span>
                <span className="shrink-0 tabular-nums text-ink-muted">
                  {clock(chapter.startSec)}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div
      data-bp-dialog
      className="flex h-full flex-col justify-start gap-[clamp(14px,2vh,28px)] px-[var(--bp-gutter)] pt-[12vh]"
    >
      <h2 className="font-display text-[clamp(24px,4vh,52px)] font-semibold text-ink">
        {t("Chapters")}
      </h2>
      <div
        data-bp-scroll-y
        className="flex max-h-[36vh] min-h-0 flex-col gap-[clamp(6px,0.8vh,12px)] overflow-y-auto"
      >
        {chapters.map((chapter, index) => (
          <button
            key={`${index}:${chapter.startSec}`}
            type="button"
            data-bp-focusable
            data-bp-chip
            data-bp-autofocus={index === now ? "true" : undefined}
            aria-current={index === now || undefined}
            onClick={() => {
              onSeek(chapter.startSec);
              onClose();
            }}
            className={`flex min-h-[clamp(48px,6vh,72px)] shrink-0 items-center justify-between gap-6 rounded-[var(--bp-r-md)] px-[clamp(18px,2vw,30px)] text-start text-[clamp(15px,2.1vh,23px)] font-semibold ${index === now ? "bg-[var(--bp-on)] text-ink" : "border border-[var(--bp-edge)] bg-[var(--bp-panel)] text-ink-subtle"}`}
          >
            <span className="truncate">{chapter.title || t("Chapter {n}", { n: index + 1 })}</span>
            <span className="shrink-0 tabular-nums">{clock(chapter.startSec)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
