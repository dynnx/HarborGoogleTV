import type { ReactNode } from "react";
import { SFX } from "@/lib/sfx";

type Focusable = {
  onSelect: () => void;
  disabled?: boolean;
  autofocus?: boolean;
  restoreKey?: string;
  className?: string;
};

/** The attributes every focusable Studio part shares. */
export function bpsFocus({
  onSelect,
  disabled,
  autofocus,
  restoreKey,
}: Omit<Focusable, "className">) {
  return {
    type: "button" as const,
    "data-bp-focusable": true,
    "data-bp-disabled": disabled ? "true" : undefined,
    "data-bp-autofocus": autofocus ? "true" : undefined,
    "data-bp-restore-key": restoreKey,
    "aria-disabled": disabled || undefined,
    onClick: () => {
      if (disabled) return;
      SFX.click();
      onSelect();
    },
  };
}

export type BpsButtonTone = "primary" | "secondary" | "ghost" | "danger";

const TONE: Record<BpsButtonTone, string> = {
  primary: "bg-ink text-canvas",
  secondary: "bg-raised text-ink",
  ghost: "text-ink-muted",
  danger: "bg-raised text-danger",
};

/** A pill button. Use one primary per page; everything else is secondary. */
export function BpsButton({
  tone = "secondary",
  icon,
  children,
  className = "",
  ...focus
}: Focusable & { tone?: BpsButtonTone; icon?: ReactNode; children: ReactNode }) {
  return (
    <button
      {...bpsFocus(focus)}
      data-bps="pill"
      className={`flex h-[clamp(44px,6.4vh,68px)] shrink-0 items-center justify-center gap-[clamp(8px,0.7vw,14px)] whitespace-nowrap rounded-full px-[clamp(20px,1.8vw,36px)] text-[clamp(15px,2.1vh,23px)] font-semibold ${TONE[tone]} ${
        focus.disabled ? "opacity-45" : ""
      } ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}

/** Buttons side by side, as one stop for up and down. Put space around it from outside. */
export function BpsButtonRow({
  children,
  wrap,
  className = "",
}: {
  children: ReactNode;
  wrap?: boolean;
  className?: string;
}) {
  return (
    <div
      data-bp-row
      style={{ paddingInline: 0, marginInline: 0, containIntrinsicSize: "auto 52px" }}
      className={`flex items-center gap-[clamp(12px,1vw,20px)] ${wrap ? "flex-wrap" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

/** A round icon button. The label is read out, not shown. */
export function BpsIconButton({
  icon,
  label,
  active,
  className = "",
  ...focus
}: Focusable & { icon: ReactNode; label: string; active?: boolean }) {
  return (
    <button
      {...bpsFocus(focus)}
      data-bps="pill"
      aria-label={label}
      aria-pressed={active}
      className={`grid h-[clamp(44px,6.4vh,68px)] w-[clamp(44px,6.4vh,68px)] shrink-0 place-items-center rounded-full ${
        active ? "bg-ink text-canvas" : "bg-raised text-ink"
      } ${focus.disabled ? "opacity-45" : ""} ${className}`}
    >
      {icon}
    </button>
  );
}
