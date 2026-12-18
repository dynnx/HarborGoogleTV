import { useState } from "react";
import { CheckCheck, CloudOff, KeyRound, type LucideIcon } from "lucide-react";
import { Play } from "@/components/icons/play-filled";
import { bpCardArt } from "../bp-art";
import { useBpT } from "../bp-i18n";
import { BpsBadge, BpsButton, BpsButtonRow, BpsEmptyState, BpsSkeleton, bpsFocus } from "../studio";
import type { BpQueueAction } from "./bp-queue-rail";
import type { BpQueueStatus } from "./use-bp-queue";

export type BpQueueSlot = {
  key: string;
  label: string;
  icon: LucideIcon;
  primary?: boolean;
  flip?: boolean;
  onPress: () => void;
};

const FADE =
  "flex items-center gap-[8px] transition-opacity duration-[var(--bp-dur)] ease-[var(--bp-ease)]";

/** Tag pills and "1 / 231" above the title. */
export function BpQueueStudioPosition({
  index,
  total,
  tag,
  series,
  on,
}: {
  index: number;
  total: number;
  tag: string;
  series: boolean;
  on: boolean;
}) {
  const t = useBpT();
  return (
    <div className="flex items-center gap-[clamp(10px,0.9vw,16px)]">
      {(tag || series) && (
        <span data-bp-xfade className={FADE} style={{ opacity: on ? 1 : 0 }}>
          {tag && <BpsBadge>{tag}</BpsBadge>}
          {series && <BpsBadge>{t("Series")}</BpsBadge>}
        </span>
      )}
      <span className="text-[clamp(14px,2vh,22px)] font-medium leading-none tabular-nums text-ink-muted">
        {Math.min(index + 1, total)} / {total}
      </span>
    </div>
  );
}

export function BpQueueStudioLoading() {
  const t = useBpT();
  return (
    <div className="flex flex-col items-start gap-[clamp(10px,1.6vh,20px)]">
      <BpsBadge tone="neutral">{t("Loading…")}</BpsBadge>
      <BpsSkeleton className="h-[clamp(40px,6.4vh,72px)] w-[clamp(280px,30vw,520px)]" />
      <BpsSkeleton className="h-[clamp(14px,2.1vh,24px)] w-[clamp(200px,20vw,360px)]" />
      <BpsSkeleton className="h-[clamp(44px,7vh,80px)] w-[clamp(340px,38vw,640px)]" />
    </div>
  );
}

const REST_ICON: Partial<Record<BpQueueStatus, LucideIcon>> = {
  nokey: KeyRound,
  unreachable: CloudOff,
  empty: CheckCheck,
};

export function BpQueueStudioSlots({ slots, seed }: { slots: BpQueueSlot[]; seed?: boolean }) {
  return (
    <BpsButtonRow>
      {slots.map((slot, i) => {
        const Icon = slot.icon;
        return (
          <BpsButton
            key={slot.key}
            tone={slot.primary ? "primary" : "secondary"}
            icon={<Icon size={20} strokeWidth={2} className={slot.flip ? "rtl:rotate-180" : ""} />}
            autofocus={seed && i === 0}
            restoreKey={`bp-queue:${slot.key}`}
            onSelect={slot.onPress}
          >
            {slot.label}
          </BpsButton>
        );
      })}
    </BpsButtonRow>
  );
}

export function BpQueueStudioRest({
  status,
  heading,
  blurb,
  slots,
}: {
  status: BpQueueStatus;
  heading: string;
  blurb: string;
  slots: BpQueueSlot[];
}) {
  const Icon = REST_ICON[status] ?? CheckCheck;
  return (
    <div className="absolute inset-0 flex flex-col" style={{ paddingBottom: "var(--bp-hint-h)" }}>
      <BpsEmptyState
        icon={<Icon size={28} strokeWidth={1.75} />}
        title={heading}
        description={blurb}
        action={<BpQueueStudioSlots slots={slots} seed />}
      />
    </div>
  );
}

/** "Play now" as the white pill, the rest as named grey pills. */
export function BpQueueStudioActions({
  actions,
  onPlay,
  onHint,
}: {
  actions: BpQueueAction[];
  onPlay: () => void;
  onHint: (hint: string) => void;
}) {
  const t = useBpT();
  const pill =
    "flex h-[clamp(44px,6.4vh,68px)] shrink-0 items-center gap-[clamp(8px,0.7vw,14px)] whitespace-nowrap rounded-full text-[clamp(15px,2.1vh,23px)]";
  return (
    <>
      <button
        {...bpsFocus({ onSelect: onPlay, restoreKey: "bp-queue-rail:play" })}
        data-bps="pill"
        onFocus={() => onHint("")}
        className={`${pill} bg-ink px-[clamp(22px,2vw,40px)] font-semibold text-canvas`}
      >
        <Play size={20} className="fill-current" strokeWidth={0} />
        {t("Play now")}
      </button>
      {actions.map((action) => {
        const Icon = action.icon;
        return (
          <button
            key={action.key}
            {...bpsFocus({
              onSelect: action.onPress,
              restoreKey: `bp-queue-rail:${action.key}`,
            })}
            data-bps="pill"
            onFocus={() => onHint(action.hint ?? "")}
            className={`${pill} bg-raised px-[clamp(16px,1.4vw,28px)] font-medium text-ink`}
          >
            <Icon size={20} strokeWidth={2} />
            {action.label}
          </button>
        );
      })}
    </>
  );
}

const FAN_STEP = 0.555;
const FAN_END = "clamp(16px, 1.4vw, 28px)";

/** The Discover tile: the first pick's picture with the next posters side by side. */
export function BpQueueStudioBand({
  bed,
  onBedDead,
  posters,
  height,
  loading,
  line,
  count,
  label,
  onOpen,
}: {
  bed?: string;
  onBedDead: (url: string) => void;
  posters: string[];
  height: string;
  loading: boolean;
  line: string;
  count: string | null;
  label: string;
  onOpen: () => void;
}) {
  const t = useBpT();
  const [shown, setShown] = useState<string | null>(null);
  return (
    <button
      {...bpsFocus({ onSelect: onOpen, autofocus: true, restoreKey: "bp-lead:queue" })}
      data-bp-tile="wide"
      aria-label={label}
      className="relative flex w-full items-center overflow-hidden bg-surface text-start"
      style={{ height }}
    >
      {loading && !shown && <span aria-hidden data-bp-plate className="absolute inset-0" />}
      {bed && (
        <img
          key={bed}
          src={bed}
          alt=""
          data-bp-xfade
          decoding="async"
          onLoad={() => setShown(bed)}
          onError={() => onBedDead(bed)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[var(--bp-dur-slow)] ${
            shown === bed ? "opacity-70" : "opacity-0"
          }`}
        />
      )}
      <span
        aria-hidden
        className="absolute inset-0"
        style={{ background: "var(--bp-scrim-side)" }}
      />
      {posters.map((url, i) => (
        <img
          key={`${i}:${url}`}
          src={bpCardArt(url, 76)}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute top-[12%] h-[76%] w-auto rounded-[6px] object-cover"
          style={{
            aspectRatio: "2 / 3",
            insetInlineEnd: `calc(${((posters.length - 1 - i) * FAN_STEP).toFixed(3)} * ${height} + ${FAN_END})`,
          }}
        />
      ))}
      <span className="relative z-10 flex max-w-[min(44%,600px)] flex-col gap-[clamp(4px,0.7vh,10px)] ps-[clamp(20px,2vw,40px)]">
        <span className="line-clamp-1 font-display text-[clamp(22px,3.4vh,40px)] font-semibold leading-tight tracking-[-0.02em] text-ink">
          {t("Discovery Queue")}
        </span>
        <span className="flex min-w-0 items-baseline gap-[0.5em] text-[clamp(14px,2vh,22px)] text-ink-muted">
          <span className={count ? "truncate" : "line-clamp-2"}>{line}</span>
          {count && (
            <>
              <span aria-hidden>·</span>
              <span className="shrink-0 tabular-nums">{count}</span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}
