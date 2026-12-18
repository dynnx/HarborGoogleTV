import { useCallback, useEffect, type CSSProperties } from "react";
import { Gauge } from "lucide-react";
import { PLAYBACK_SPEEDS } from "@/lib/player/hold-speed";
import {
  SLEEP_CHOICES,
  SLEEP_PRESETS,
  type SleepTimerState,
} from "@/views/player/hooks/use-sleep-timer";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { useBpStudio } from "../studio";
import { S_CARD, S_TITLE } from "./bp-player-studio";
import { Chip, Row, useBpSubText } from "./bp-subtitle-parts";

const CARD_GUTTER = { "--bp-gutter": "clamp(20px,2.2vw,44px)" } as CSSProperties;

export type BpPlayerTimeProps = {
  rate: number;
  onRate: (rate: number) => void;
  sleep: SleepTimerState;
  live: boolean;
  onClose: () => void;
};

/** Speed and sleep timer, on the television. */
export function BpPlayerTime({ rate, onRate, sleep, live, onClose }: BpPlayerTimeProps) {
  const t = useBpT();
  const studio = useBpStudio();
  const text = useBpSubText();
  const claim = useCallback(() => {
    onClose();
    return true;
  }, [onClose]);
  useEffect(() => pushBpBack(claim), [claim]);

  const timers = SLEEP_PRESETS.filter(
    ({ id, mode }) => SLEEP_CHOICES.includes(id) && (!live || mode.kind === "minutes"),
  );
  const running = sleep.mode;
  const left =
    sleep.remainingMs == null ? null : Math.max(1, Math.round(sleep.remainingMs / 60000));

  return (
    <div
      data-bp-dialog
      role="dialog"
      aria-modal="true"
      aria-label={t("Speed and sleep timer")}
      className={`absolute inset-0 flex items-end justify-center ${studio ? "bg-black/40" : "bg-[var(--bp-void)]/50"} p-[clamp(14px,2.4vh,40px)] [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_backwards] motion-reduce:[animation:none]`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={CARD_GUTTER}
        className={
          studio
            ? `${S_CARD} w-[min(94vw,1500px)] px-[var(--bp-gutter)] py-[clamp(18px,2.6vh,36px)]`
            : "flex w-[min(94vw,1500px)] flex-col rounded-[var(--bp-r-lg)] border border-[var(--bp-edge)] bg-[var(--bp-void)] px-[var(--bp-gutter)] py-[clamp(18px,2.4vh,36px)]"
        }
      >
        <h2
          className={
            studio
              ? `${S_TITLE} mb-[clamp(4px,0.6vh,10px)]`
              : "mb-[clamp(8px,1vh,16px)] flex items-center gap-[clamp(8px,0.8vw,15px)] font-display text-[clamp(20px,2.9vh,38px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink"
          }
        >
          {!studio && <Gauge size={26} strokeWidth={2} />}
          {t("Speed and sleep timer")}
        </h2>
        {!live && (
          <Row>
            <span className={text.label}>{t("Speed")}</span>
            {PLAYBACK_SPEEDS.map((speed) => (
              <Chip
                key={speed}
                label={`${speed}×`}
                on={Math.abs(speed - rate) < 0.01}
                seed={Math.abs(speed - rate) < 0.01}
                onPress={() => onRate(speed)}
              />
            ))}
          </Row>
        )}
        <Row>
          <span className={text.label}>{t("Sleep timer")}</span>
          <Chip
            label={t("Off")}
            on={running.kind === "off"}
            seed={live}
            onPress={() => sleep.cancel()}
          />
          {timers.map(({ id, label, mode }) => (
            <Chip
              key={id}
              label={t(label)}
              on={
                running.kind === mode.kind &&
                (running.kind !== "minutes" ||
                  mode.kind !== "minutes" ||
                  running.total === mode.total)
              }
              onPress={() => sleep.set(mode)}
            />
          ))}
        </Row>
        {left != null && <p className={text.muted}>{t("Pauses in {n} min", { n: left })}</p>}
      </div>
    </div>
  );
}
