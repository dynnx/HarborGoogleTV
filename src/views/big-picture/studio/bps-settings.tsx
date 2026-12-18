import type { ReactNode } from "react";
import { Check, ChevronRight } from "lucide-react";
import { bpsFocus } from "./bps-buttons";

/** A titled block of settings. The rows sit on one dark card. */
export function BpsSettingsGroup({
  title,
  description,
  children,
  className = "",
}: {
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className}>
      {title && (
        <h3 className="px-[6px] text-[clamp(16px,2.35vh,26px)] font-semibold leading-[1.35] text-ink">
          {title}
        </h3>
      )}
      {description && (
        <p className="mt-[2px] px-[6px] text-[clamp(13.5px,1.95vh,21px)] leading-[1.45] text-ink-muted">
          {description}
        </p>
      )}
      <div
        className={`flex flex-col gap-[2px] rounded-[var(--bp-r-lg)] bg-[var(--bp-panel)] p-[6px] ${
          title || description ? "mt-[clamp(8px,1.3vh,14px)]" : ""
        }`}
      >
        {children}
      </div>
    </section>
  );
}

/** The switch picture. The row around it is what the remote presses. */
export function BpsSwitch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      data-bps-switch={on ? "on" : "off"}
      className="relative block h-[26px] w-[46px] shrink-0 rounded-full"
    >
      <span
        data-bps-knob
        className="absolute start-[3px] top-[3px] h-[20px] w-[20px] rounded-full"
        style={{ transform: on ? "translateX(calc(20px * var(--bps-dir, 1)))" : "none" }}
      />
    </span>
  );
}

/**
 * One setting. Give it exactly one of: on (a switch), picked (a checkmark in a list of
 * choices), value (the current choice, opens something) or nothing (a plain link).
 */
export function BpsSettingsRow({
  title,
  description,
  icon,
  value,
  on,
  picked,
  onSelect,
  disabled,
  autofocus,
  restoreKey,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  value?: ReactNode;
  on?: boolean;
  picked?: boolean;
  onSelect: () => void;
  disabled?: boolean;
  autofocus?: boolean;
  restoreKey?: string;
}) {
  const role = on != null ? "switch" : picked != null ? "radio" : undefined;
  return (
    <button
      {...bpsFocus({ onSelect, disabled, autofocus, restoreKey })}
      data-bps="row"
      role={role}
      aria-checked={on ?? picked}
      className={`flex min-h-[clamp(54px,8vh,86px)] w-full items-center gap-[clamp(12px,1.2vw,22px)] rounded-[8px] px-[clamp(14px,1.3vw,24px)] py-[clamp(8px,1.2vh,14px)] text-start text-ink ${
        disabled ? "opacity-45" : ""
      }`}
    >
      {icon && <span className="grid w-[28px] shrink-0 place-items-center">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[clamp(15.5px,2.2vh,24px)] font-medium leading-[1.35]">
          {title}
        </span>
        {description && (
          <span className="mt-[1px] line-clamp-2 text-[clamp(13px,1.85vh,20px)] leading-[1.4] text-ink-muted">
            {description}
          </span>
        )}
      </span>
      {value != null && (
        <span className="max-w-[40%] shrink-0 truncate text-[clamp(14px,2vh,22px)] text-ink-muted">
          {value}
        </span>
      )}
      {on != null && <BpsSwitch on={on} />}
      {picked && <Check aria-hidden size={20} strokeWidth={2.5} className="shrink-0" />}
      {on == null && picked == null && (
        <ChevronRight aria-hidden size={18} className="dir-icon shrink-0 text-ink-muted" />
      )}
    </button>
  );
}
