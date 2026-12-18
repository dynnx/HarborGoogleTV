import { Clock, RotateCw, Search, Trash2 } from "lucide-react";
import type { Meta } from "@/lib/cinemeta";
import { BP_TILE_BOX, bpBoxCss } from "../bp-art";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import { BpsButton, BpsEmptyState, BpsRowTitle, BpsSkeleton, bpsFocus } from "../studio";
import type { BpSearchChip, BpSearchFilter } from "../use-bp-search";
import type { BpGroupShape } from "./bp-search-group";
import {
  BP_STUDIO_PERSON_BOX,
  BP_STUDIO_TOP_WIDTH,
  BpStudioTitleCell,
} from "./bp-search-studio-cells";

const TILE = bpBoxCss(BP_TILE_BOX.poster);

type StudioShape = { w: string; ratio?: string; h?: string; round?: boolean; n: number };

const CARD: StudioShape = { w: "clamp(230px, 19vw, 340px)", h: "clamp(62px, 5vw, 92px)", n: 5 };
const POSTER: StudioShape = { w: TILE, ratio: "2 / 3", n: 8 };

const SHAPE: Record<BpGroupShape, StudioShape> = {
  hero: { w: BP_STUDIO_TOP_WIDTH, ratio: "16 / 9", n: 1 },
  wide: POSTER,
  poster: POSTER,
  people: { w: bpBoxCss(BP_STUDIO_PERSON_BOX), ratio: "1 / 1", round: true, n: 8 },
  banner: { w: bpBoxCss(BP_TILE_BOX.wide), ratio: "16 / 9", n: 5 },
  card: CARD,
};

/** Grey blocks the size of the real cells, so nothing moves when they arrive. */
export function BpStudioSkeleton({ shape }: { shape: BpGroupShape }) {
  const spec = SHAPE[shape];
  return (
    <div aria-hidden className="flex shrink-0 gap-[var(--bp-track-gap)]">
      {Array.from({ length: spec.n }, (_, i) => (
        <div key={i} className="shrink-0" style={{ width: spec.w }}>
          <BpsSkeleton
            className={`w-full ${spec.round ? "!rounded-full" : ""}`}
            style={{ aspectRatio: spec.ratio, height: spec.h }}
          />
          {(shape === "wide" || shape === "poster" || shape === "people" || shape === "banner") && (
            <BpsSkeleton className="mt-[clamp(9px,1.3vh,14px)] h-[clamp(13px,1.9vh,20px)] w-[70%]" />
          )}
        </div>
      ))}
      {shape === "hero" && (
        <div className="flex flex-col justify-center gap-[clamp(10px,1.6vh,18px)]">
          <BpsSkeleton className="h-[clamp(24px,3.6vh,40px)] w-[clamp(220px,24vw,460px)]" />
          <BpsSkeleton className="h-[clamp(14px,2vh,22px)] w-[clamp(140px,14vw,280px)]" />
          <BpsSkeleton className="h-[clamp(14px,2vh,22px)] w-[clamp(300px,36vw,700px)]" />
        </div>
      )}
    </div>
  );
}

export function BpStudioRetry({
  rowKey,
  shape,
  label,
  onRetry,
}: {
  rowKey: string;
  shape: BpGroupShape;
  label: string;
  onRetry: () => void;
}) {
  const spec = SHAPE[shape];
  return (
    <button
      {...bpsFocus({ onSelect: onRetry, restoreKey: `retry:${rowKey}` })}
      data-bp-tile
      className="flex shrink-0 flex-col items-center justify-center gap-[10px] bg-[var(--bp-panel-2)] p-[12px] text-center text-[clamp(14px,2vh,22px)] font-medium text-ink"
      style={{ width: spec.w, aspectRatio: spec.ratio, height: spec.h }}
    >
      <RotateCw size={22} strokeWidth={2} className="shrink-0" />
      {label}
    </button>
  );
}

/** Room after the last chip, so the strip does not cut off its ring. */
function RingRoom() {
  return <span aria-hidden className="w-px shrink-0" />;
}

export function BpStudioFilters({
  chips,
  active,
  status,
  onPick,
}: {
  chips: BpSearchChip[];
  active: BpSearchFilter;
  status: string;
  onPick: (id: BpSearchFilter) => void;
}) {
  return (
    <div className="min-h-[clamp(44px,5vh,58px)] shrink-0">
      <BpChipRow
        trailing={
          <span className="ms-auto shrink-0 ps-[12px] text-[clamp(14px,2vh,22px)] tabular-nums text-ink-muted">
            {status}
          </span>
        }
      >
        {chips.map((c) => (
          <BpChip
            key={c.id}
            label={c.label}
            count={c.count}
            selected={active === c.id}
            onSelect={() => onPick(c.id)}
          />
        ))}
        <RingRoom />
      </BpChipRow>
    </div>
  );
}

export function BpStudioRecent({
  recent,
  onPick,
  onClear,
}: {
  recent: readonly string[];
  onPick: (q: string) => void;
  onClear: () => void;
}) {
  const t = useBpT();
  if (recent.length === 0) return null;
  return (
    <section className="mb-[var(--bp-row-gap)]">
      <BpsRowTitle title={t("Recent searches")} />
      <div className="mt-[clamp(8px,1.3vh,14px)]">
        <BpChipRow>
          {recent.map((q) => (
            <BpChip
              key={q}
              label={q}
              icon={<Clock size={17} strokeWidth={2} aria-hidden className="shrink-0" />}
              onSelect={() => onPick(q)}
            />
          ))}
          <BpChip
            label={t("Clear")}
            ariaLabel={t("Clear recent searches")}
            icon={<Trash2 size={17} strokeWidth={2} aria-hidden className="shrink-0" />}
            onSelect={onClear}
          />
          <RingRoom />
        </BpChipRow>
      </div>
    </section>
  );
}

export function BpStudioSuggestions({
  metas,
  onSelect,
}: {
  metas: Meta[];
  onSelect: (m: Meta) => void;
}) {
  const t = useBpT();
  return (
    <section>
      <BpsRowTitle title={t("Suggested")} />
      <div
        data-bp-grid
        className="mt-[clamp(8px,1.3vh,14px)] grid justify-between gap-x-[var(--bp-track-gap)] gap-y-[clamp(20px,3.2vh,36px)] pb-[56px]"
        style={{ gridTemplateColumns: `repeat(auto-fill, ${TILE})` }}
      >
        {metas.map((m) => (
          <BpStudioTitleCell key={m.id} meta={m} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
}

export function BpStudioSearchEmpty({
  message,
  title,
  action,
  onAction,
}: {
  message: string;
  /** Shown large with the message under it. Without one, the message is the title. */
  title?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <BpsEmptyState
      icon={<Search size={26} strokeWidth={2} aria-hidden />}
      title={<span className="mx-auto block max-w-[40ch]">{title ?? message}</span>}
      description={title ? message : undefined}
      action={
        action && onAction ? (
          <BpsButton
            tone="primary"
            icon={<RotateCw size={19} strokeWidth={2.2} />}
            onSelect={onAction}
          >
            {action}
          </BpsButton>
        ) : undefined
      }
    />
  );
}
