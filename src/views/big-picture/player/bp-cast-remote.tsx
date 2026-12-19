import type { ReactNode } from "react";
import { Pause, Play, RotateCcw, RotateCw, Volume1, Volume2 } from "lucide-react";
import { SFX } from "@/lib/sfx";
import { clock } from "@/lib/tv-cast/text";
import type { useTvCast } from "@/lib/tv-cast/use-tv-cast";
import { useBpT } from "../bp-i18n";
import { useBpStudio } from "../studio";
import { S_PILL_MAIN, S_PILL_QUIET, S_TEXT, S_TITLE } from "./bp-player-studio";

const PILL =
  "flex h-[clamp(48px,5.6vh,66px)] shrink-0 items-center justify-center gap-[clamp(7px,0.7vw,13px)] whitespace-nowrap rounded-[var(--bp-r-xs)] border border-[var(--bp-edge-2)] px-[clamp(16px,1.5vw,30px)] text-[clamp(14px,1.95vh,22px)] font-bold text-ink";
const ICON = { size: 21, strokeWidth: 2.2 };

/** The remote for the TV that plays the film now. */
export function BpCastRemote({
  tv,
  onClose,
}: {
  tv: ReturnType<typeof useTvCast>;
  onClose: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const { device, media, state, position, duration, canSeek, canVolume, problem } = tv.view;
  const paused = state === "paused";

  let where = t("Starting…");
  if (duration > 0) {
    where = t("{time} of {total}", { time: clock(position), total: clock(duration) });
  } else if (state !== "buffering") {
    where = media?.live ? t("Live") : clock(position);
  }

  return (
    <div className="flex min-h-0 flex-col gap-[clamp(14px,2vh,28px)] px-[var(--bp-gutter)] py-[clamp(24px,3vh,44px)]">
      <header className="flex flex-col gap-[clamp(3px,0.4vh,7px)]">
        <h2
          className={
            studio
              ? S_TITLE
              : "font-display text-[clamp(20px,2.9vh,38px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink"
          }
        >
          {t("Playing on {name}", { name: device?.name ?? "" })}
        </h2>
        <p className={`${S_TEXT} line-clamp-2`}>{media?.title}</p>
        <p className={`${S_TEXT} tabular-nums`}>{where}</p>
      </header>

      {problem && (
        <p role="alert" className="text-[clamp(13.5px,1.85vh,21px)] font-medium text-danger">
          {t(problem.text, problem.vars)}
        </p>
      )}

      <Buttons>
        <Pill main onPress={tv.toggle}>
          {paused ? <Play {...ICON} /> : <Pause {...ICON} />}
          {paused ? t("Play") : t("Pause")}
        </Pill>
        {canSeek && (
          <Pill onPress={() => tv.skip(-10)}>
            <RotateCcw {...ICON} />
            {t("Back 10 seconds")}
          </Pill>
        )}
        {canSeek && (
          <Pill onPress={() => tv.skip(30)}>
            <RotateCw {...ICON} />
            {t("Forward 30 seconds")}
          </Pill>
        )}
      </Buttons>
      {canVolume && (
        <Buttons>
          <Pill onPress={() => tv.volume(-1)}>
            <Volume1 {...ICON} />
            {t("Volume down")}
          </Pill>
          <Pill onPress={() => tv.volume(1)}>
            <Volume2 {...ICON} />
            {t("Volume up")}
          </Pill>
        </Buttons>
      )}
      <Buttons>
        <Pill
          onPress={() => {
            tv.stop();
            onClose();
          }}
        >
          {tv.here ? t("Stop and watch here") : t("Stop")}
        </Pill>
        <Pill onPress={onClose}>{t("Back")}</Pill>
      </Buttons>
    </div>
  );
}

function Buttons({ children }: { children: ReactNode }) {
  return (
    <div
      data-bp-row
      style={{ contentVisibility: "visible" }}
      className="flex flex-wrap gap-[clamp(9px,0.9vw,16px)]"
    >
      {children}
    </div>
  );
}

function Pill(props: { main?: boolean; onPress: () => void; children: ReactNode }) {
  const studio = useBpStudio();
  const quiet = studio ? S_PILL_QUIET : PILL;
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-chip
      onClick={() => {
        SFX.click();
        props.onPress();
      }}
      className={props.main && studio ? S_PILL_MAIN : quiet}
    >
      {props.children}
    </button>
  );
}
