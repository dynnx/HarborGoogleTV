import type { ReactNode } from "react";
import { bpsFocus } from "./bps-buttons";

export type BpsTab<T extends string = string> = {
  id: T;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
  disabled?: boolean;
};

type TabsProps<T extends string> = {
  tabs: BpsTab<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  /** Names the restore keys, so the remote comes back to the same tab. */
  restoreKey?: string;
  className?: string;
};

// Room for the focused tab to grow inside the scroller without being cut off.
const TRACK =
  "flex items-center overflow-x-auto p-[10px] -m-[10px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
const FLUSH = {
  paddingInline: 0,
  marginInline: 0,
  containIntrinsicSize: "auto 44px",
} as const;

/** Text tabs with a white line under the chosen one. */
export function BpsUnderlineTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  restoreKey,
  className = "",
}: TabsProps<T>) {
  return (
    <div data-bp-row style={FLUSH} className={className}>
      <div
        role="tablist"
        aria-label={label}
        data-bp-scroll-x
        className={`${TRACK} gap-[clamp(4px,0.5vw,10px)]`}
      >
        {tabs.map((tab) => {
          const on = tab.id === value;
          return (
            <button
              key={tab.id}
              {...bpsFocus({
                onSelect: () => onChange(tab.id),
                disabled: tab.disabled,
                restoreKey: restoreKey && `${restoreKey}:${tab.id}`,
              })}
              role="tab"
              aria-selected={on}
              data-bps="tab"
              className={`relative flex h-[clamp(40px,5.6vh,60px)] shrink-0 items-center gap-[8px] rounded-[8px] px-[clamp(12px,1.1vw,22px)] text-[clamp(15px,2.15vh,24px)] font-medium ${
                on ? "text-ink" : "text-ink-muted"
              } ${tab.disabled ? "opacity-45" : ""}`}
            >
              {tab.icon}
              {tab.label}
              {tab.count != null && tab.count > 0 && (
                <span className="text-[0.85em] tabular-nums text-ink-subtle">{tab.count}</span>
              )}
              {on && (
                <span
                  aria-hidden
                  data-bps-line
                  className="absolute inset-x-[clamp(12px,1.1vw,22px)] bottom-0 h-[3px] rounded-full"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Two to four choices in one dark track; the chosen one is a white pill. */
export function BpsSegmentedPills<T extends string>({
  tabs,
  value,
  onChange,
  label,
  restoreKey,
  className = "",
}: TabsProps<T>) {
  return (
    <div data-bp-row style={FLUSH} className={`flex ${className}`}>
      <div
        role="radiogroup"
        aria-label={label}
        className="flex items-center gap-[6px] rounded-full bg-elevated p-[6px]"
      >
        {tabs.map((tab) => {
          const on = tab.id === value;
          return (
            <button
              key={tab.id}
              {...bpsFocus({
                onSelect: () => onChange(tab.id),
                disabled: tab.disabled,
                restoreKey: restoreKey && `${restoreKey}:${tab.id}`,
              })}
              role="radio"
              aria-checked={on}
              data-bps="pill"
              className={`flex h-[clamp(36px,5vh,54px)] shrink-0 items-center gap-[8px] rounded-full px-[clamp(16px,1.4vw,28px)] text-[clamp(14px,2vh,22px)] font-medium ${
                on ? "bg-ink text-canvas" : "text-ink-muted"
              } ${tab.disabled ? "opacity-45" : ""}`}
            >
              {tab.icon}
              {tab.label}
              {tab.count != null && tab.count > 0 && (
                <span className="text-[0.85em] tabular-nums opacity-70">{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
