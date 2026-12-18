import { useState, type ReactNode } from "react";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { BP_TILE_BOX, bpBoxCss } from "../bp-art";
import { BpArt } from "../bp-art-img";
import { BP_ROW_TITLE } from "../bp-row-header";
import { BpsBadge, BpsProgress, BpsSkeleton } from "./bps-bits";
import { bpsFocus } from "./bps-buttons";

export type BpsCardProps = {
  title: string;
  /** Grey line under the title, for example "2024 · Movie". */
  subtitle?: ReactNode;
  image?: string | null;
  onSelect: () => void;
  /** Called when the remote lands on the card, for a hero that follows it. */
  onFocus?: () => void;
  /** 0 to 1. Draws the thin line along the bottom of the picture. */
  progress?: number;
  /** Already worded, for example t("{n}m left", { n }). */
  timeLeft?: ReactNode;
  topLeft?: ReactNode;
  topRight?: ReactNode;
  /** Fill the grid cell instead of using the row width. */
  fluid?: boolean;
  showTitle?: boolean;
  disabled?: boolean;
  autofocus?: boolean;
  restoreKey?: string;
};

function Card({
  shape,
  logo,
  title,
  subtitle,
  image,
  onSelect,
  onFocus,
  progress,
  timeLeft,
  topLeft,
  topRight,
  fluid,
  showTitle = true,
  disabled,
  autofocus,
  restoreKey,
}: BpsCardProps & { shape: "poster" | "wide"; logo?: string | null }) {
  const src = useProxiedImageSrc(image ?? undefined);
  const mark = useProxiedImageSrc(logo ?? undefined);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [badMark, setBadMark] = useState<string | null>(null);
  const bare = !src || failed === src;
  return (
    <div
      className={`flex min-w-0 flex-col ${fluid ? "w-full" : "shrink-0"}`}
      style={fluid ? undefined : { width: bpBoxCss(BP_TILE_BOX[shape]) }}
    >
      <button
        {...bpsFocus({ onSelect, disabled, autofocus, restoreKey })}
        data-bp-tile={shape}
        aria-label={title}
        onFocus={onFocus}
        className={`relative w-full overflow-hidden bg-[var(--bp-panel-2)] ${disabled ? "opacity-45" : ""}`}
        style={{ aspectRatio: shape === "poster" ? "2 / 3" : "16 / 9" }}
      >
        {bare ? (
          <span className="absolute inset-0 grid place-items-center p-[10px] text-center text-[clamp(13px,1.85vh,20px)] font-medium leading-tight text-ink-muted">
            <span className="line-clamp-3">{title}</span>
          </span>
        ) : (
          <BpArt
            src={src}
            onLoad={() => setLoaded(src)}
            onError={() => setFailed(src)}
            className={`object-cover transition-opacity duration-[var(--bp-dur)] ${
              loaded === src ? "opacity-100" : "opacity-0"
            }`}
          />
        )}
        {mark && badMark !== mark && (
          <img
            src={mark}
            alt=""
            onError={() => setBadMark(mark)}
            className="absolute bottom-[12px] start-[12px] max-h-[34%] max-w-[55%] object-contain"
          />
        )}
        {topLeft && (
          <span className="absolute start-[8px] top-[8px] flex gap-[4px]">{topLeft}</span>
        )}
        {topRight && (
          <span className="absolute end-[8px] top-[8px] flex gap-[4px]">{topRight}</span>
        )}
        {timeLeft && <BpsBadge className="absolute bottom-[12px] end-[8px]">{timeLeft}</BpsBadge>}
        {progress != null && progress > 0 && (
          <BpsProgress value={progress} className="absolute inset-x-0 bottom-0" />
        )}
      </button>
      {showTitle && (
        <div className="mt-[clamp(9px,1.3vh,14px)] min-w-0 text-start">
          <div className="truncate text-[clamp(13.5px,1.95vh,21px)] font-medium leading-[1.35] text-ink">
            {title}
          </div>
          {subtitle && (
            <div className="truncate text-[clamp(12.5px,1.75vh,19px)] leading-[1.35] text-ink-muted">
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** A 2:3 poster with its title under it. For a Meta, use BpTile instead: it already has marks and badges. */
export function BpsPosterCard(props: BpsCardProps) {
  return <Card shape="poster" {...props} />;
}

/** A 16:9 card for continue watching, episodes and videos. */
export function BpsWideCard(props: BpsCardProps & { logo?: string | null }) {
  return <Card shape="wide" {...props} />;
}

export function BpsRowTitle({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-[clamp(4px,0.6vh,10px)] flex items-center gap-[12px]">
      <h2 className={BP_ROW_TITLE}>{title}</h2>
      {action}
    </div>
  );
}

/** A titled row that scrolls sideways. Use inside a page with the normal side margins. */
export function BpsRow({
  title,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section data-bp-row className={className}>
      {title && <BpsRowTitle title={title} action={action} />}
      <div
        data-bp-scroll-x
        className="-mx-[var(--bp-gutter)] flex gap-[var(--bp-track-gap)] overflow-x-auto px-[var(--bp-gutter)] pb-[16px] pt-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
    </section>
  );
}

export function BpsRowSkeleton({
  shape = "poster",
  count = 8,
}: {
  shape?: "poster" | "wide";
  count?: number;
}) {
  return (
    <div aria-hidden className="flex gap-[var(--bp-track-gap)] overflow-hidden pt-[14px]">
      {Array.from({ length: count }, (_, i) => (
        <BpsSkeleton
          key={i}
          className="shrink-0"
          style={{
            width: bpBoxCss(BP_TILE_BOX[shape]),
            aspectRatio: shape === "poster" ? "2 / 3" : "16 / 9",
          }}
        />
      ))}
    </div>
  );
}
