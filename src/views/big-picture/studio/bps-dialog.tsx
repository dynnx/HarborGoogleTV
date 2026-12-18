import { useEffect, useRef, type ReactNode } from "react";
import { Check } from "lucide-react";
import { SFX } from "@/lib/sfx";
import { pushBpBack } from "../bp-back";
import { bpFocusables, currentBpFocus, setBpFocus } from "../use-bp-focus";
import { BpsButtonRow, bpsFocus } from "./bps-buttons";

/** The raised panel used by dialogs and menus. */
export function BpsSurface({
  children,
  width,
  className = "",
}: {
  children: ReactNode;
  width?: string;
  className?: string;
}) {
  return (
    <div
      className={`max-h-[86vh] overflow-hidden rounded-[16px] bg-elevated shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] ${className}`}
      style={width ? { width: `min(86vw, ${width})` } : undefined}
    >
      {children}
    </div>
  );
}

/**
 * A dialog that takes the remote, closes on Back and gives the remote back afterwards.
 * Mount it only while it is open. The first control (or the one with autofocus) gets focus.
 */
export function BpsDialog({
  title,
  description,
  onClose,
  children,
  actions,
  width = "520px",
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  /** Rows or menu items. Scrolls when it is long. */
  children?: ReactNode;
  /** BpsButton. Put the safe choice first. */
  actions?: ReactNode;
  width?: string;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(
    () =>
      pushBpBack(() => {
        SFX.close();
        closeRef.current();
        return true;
      }),
    [],
  );

  useEffect(() => {
    const box = boxRef.current;
    const prev = currentBpFocus(box?.closest<HTMLElement>("[data-bp-root]") ?? null);
    const first =
      box?.querySelector<HTMLElement>('[data-bp-autofocus="true"]') ?? bpFocusables(box)[0];
    if (first) setBpFocus(first, { silent: true });
    return () => {
      if (prev?.isConnected) setBpFocus(prev, { silent: true });
    };
  }, []);

  return (
    <div
      ref={boxRef}
      role="dialog"
      aria-label={title}
      data-bp-dialog
      className="absolute inset-0 z-[70] flex items-center justify-center bg-black/70 [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_backwards] motion-reduce:[animation:none]"
    >
      <BpsSurface width={width} className="flex flex-col">
        <div className="shrink-0 px-[clamp(22px,2.2vw,40px)] pt-[clamp(20px,3.2vh,36px)]">
          <h2 className="text-[clamp(21px,3.1vh,34px)] font-semibold leading-[1.25] tracking-[-0.01em] text-ink">
            {title}
          </h2>
          {description && (
            <div className="mt-[6px] whitespace-pre-line break-words text-[clamp(14.5px,2.05vh,22px)] leading-[1.5] text-ink-muted">
              {description}
            </div>
          )}
        </div>
        {children && (
          <div
            data-bp-scroll-y
            className="mt-[clamp(10px,1.6vh,20px)] flex min-h-0 flex-col gap-[2px] overflow-y-auto px-[clamp(12px,1.2vw,24px)] py-[6px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {children}
          </div>
        )}
        {actions ? (
          <div className="shrink-0 px-[clamp(22px,2.2vw,40px)] pb-[clamp(20px,3.2vh,36px)] pt-[clamp(16px,2.6vh,30px)]">
            <BpsButtonRow wrap>{actions}</BpsButtonRow>
          </div>
        ) : (
          <div className="h-[clamp(12px,1.8vh,22px)] shrink-0" />
        )}
      </BpsSurface>
    </div>
  );
}

/** One line in a menu or a list of choices. */
export function BpsMenuItem({
  icon,
  label,
  hint,
  picked,
  danger,
  onSelect,
  disabled,
  autofocus,
  restoreKey,
}: {
  icon?: ReactNode;
  label: ReactNode;
  hint?: ReactNode;
  picked?: boolean;
  danger?: boolean;
  onSelect: () => void;
  disabled?: boolean;
  autofocus?: boolean;
  restoreKey?: string;
}) {
  return (
    <button
      {...bpsFocus({ onSelect, disabled, autofocus, restoreKey })}
      data-bps="row"
      aria-pressed={picked}
      className={`flex min-h-[clamp(46px,6.8vh,72px)] w-full shrink-0 items-center gap-[14px] rounded-[8px] px-[clamp(14px,1.2vw,22px)] text-start text-[clamp(15.5px,2.2vh,24px)] font-medium ${
        danger ? "text-danger" : "text-ink"
      } ${disabled ? "opacity-45" : ""}`}
    >
      {icon && <span className="grid w-[24px] shrink-0 place-items-center">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint != null && <span className="shrink-0 text-[0.88em] text-ink-muted">{hint}</span>}
      {picked && <Check aria-hidden size={20} strokeWidth={2.5} className="shrink-0" />}
    </button>
  );
}
