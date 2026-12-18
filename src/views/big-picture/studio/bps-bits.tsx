import type { CSSProperties, ReactNode } from "react";

export type BpsBadgeTone = "overlay" | "neutral" | "solid" | "danger";

const BADGE: Record<BpsBadgeTone, string> = {
  overlay: "bg-black/70 text-white",
  neutral: "bps-badge-neutral bg-raised text-ink",
  solid: "bg-ink text-canvas",
  danger: "bg-danger text-white",
};

/** A small pill. "overlay" is the one for the corner of a picture. */
export function BpsBadge({
  tone = "overlay",
  icon,
  children,
  className = "",
}: {
  tone?: BpsBadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex h-[clamp(20px,3vh,32px)] shrink-0 items-center gap-[4px] rounded-full px-[clamp(8px,0.7vw,14px)] text-[clamp(12px,1.65vh,18px)] font-medium leading-none tabular-nums ${BADGE[tone]} ${className}`}
    >
      {icon}
      {children}
    </span>
  );
}

/** The thin white line. value is 0 to 1. Sits along the bottom of a picture with className="absolute inset-x-0 bottom-0". */
export function BpsProgress({
  value,
  label,
  className = "",
}: {
  value: number;
  label?: string;
  className?: string;
}) {
  const share = Math.max(0, Math.min(1, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      className={`h-[4px] overflow-hidden bg-white/25 ${className}`}
    >
      <span className="block h-full bg-white" style={{ width: `${share * 100}%` }} />
    </div>
  );
}

/** A dark block while something loads. Size it with className or style. */
export function BpsSkeleton({
  className = "",
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      aria-hidden
      data-bp-plate
      className={`rounded-[var(--bp-r-md)] ${className}`}
      style={style}
    />
  );
}
