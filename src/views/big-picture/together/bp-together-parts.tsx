import { useEffect, useState, type ReactNode } from "react";
import { SFX } from "@/lib/sfx";
import { BODY, TITLE } from "../bp-connect-parts";

export const HEADING =
  "mt-[clamp(10px,1.8vh,24px)] text-[clamp(11px,1.5vh,17px)] font-bold uppercase tracking-[0.18em] text-ink-subtle [[data-bp-studio]_&]:text-[clamp(16px,2.35vh,26px)] [[data-bp-studio]_&]:font-semibold [[data-bp-studio]_&]:normal-case [[data-bp-studio]_&]:tracking-normal [[data-bp-studio]_&]:text-ink";
export const NOTE = "text-[clamp(13px,1.8vh,21px)] leading-snug text-ink-subtle";
export const PROBLEM = "text-[clamp(14px,2vh,23px)] font-semibold leading-snug text-ink";
export const ROW_FLUSH = { paddingInline: 0, marginInline: 0 } as const;

const ASIDE = "clamp(250px,25vw,470px)";

/** One scrolling column of rows, and a still column beside it that never takes the ring. */
export function TogetherPage({
  title,
  body,
  aside,
  children,
}: {
  title?: string;
  body?: string;
  aside: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative flex h-full flex-col pt-[var(--bp-page-top)]">
      <div className="flex min-h-0 flex-1 gap-[clamp(18px,2.4vw,54px)] pe-[var(--bp-gutter)]">
        <div
          data-bp-scroll-y
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden pb-[calc(var(--bp-hint-h)+24px)] pe-[clamp(14px,1.5vw,30px)] ps-[var(--bp-gutter)] pt-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="flex flex-col gap-[clamp(8px,1.1vh,15px)]">
            {title && (
              <div className="flex flex-col gap-[6px] pb-[clamp(8px,1.6vh,22px)]">
                <h1 className={TITLE}>{title}</h1>
                {body && <p className={`${BODY} max-w-[60ch] text-ink-subtle`}>{body}</p>}
              </div>
            )}
            {children}
          </div>
        </div>
        <aside className="shrink-0 pt-[14px]" style={{ width: ASIDE }}>
          {aside}
        </aside>
      </div>
    </div>
  );
}

export function TogetherAction({
  label,
  icon,
  primary,
  disabled,
  autofocus,
  restoreKey,
  onPress,
}: {
  label: string;
  icon?: ReactNode;
  primary?: boolean;
  disabled?: boolean;
  autofocus?: boolean;
  restoreKey?: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-chip
      data-bp-tone={primary ? undefined : "secondary"}
      data-bp-autofocus={autofocus ? "true" : undefined}
      data-bp-restore-key={restoreKey}
      data-bp-disabled={disabled ? "true" : undefined}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return;
        SFX.click();
        onPress();
      }}
      className={`bp-solid bp-act [[data-bp-studio]_&]:border-transparent [[data-bp-studio]_&]:h-[clamp(46px,6.4vh,68px)] flex h-[clamp(50px,6.2vh,70px)] shrink-0 items-center gap-[clamp(8px,0.7vw,14px)] rounded-[var(--bp-r-md)] border border-[var(--bp-edge-2)] px-[clamp(18px,1.7vw,34px)] text-[clamp(15px,2.05vh,22px)] font-semibold text-ink ${
        disabled ? "opacity-55" : ""
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

/** A row of buttons. It is a track, so Left and Right stay inside it. */
export function ActionRow({ index, children }: { index: number; children: ReactNode }) {
  return (
    <div data-bp-row data-bp-rail-row={index} style={ROW_FLUSH}>
      <div
        data-bp-scroll-x
        className="-my-[12px] -ms-[12px] flex items-center gap-[clamp(9px,0.9vw,16px)] overflow-x-auto py-[12px] ps-[12px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
    </div>
  );
}

export function TogetherTile({
  icon,
  title,
  note,
  value,
  autofocus,
  restoreKey,
  disabled,
  onPress,
}: {
  icon?: ReactNode;
  title: string;
  note: string;
  value?: string;
  autofocus?: boolean;
  restoreKey: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-autofocus={autofocus ? "true" : undefined}
      data-bp-restore-key={restoreKey}
      data-bp-disabled={disabled ? "true" : undefined}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return;
        SFX.click();
        onPress();
      }}
      className="group flex min-h-[clamp(62px,8.4vh,98px)] w-full items-center gap-[clamp(14px,1.4vw,28px)] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] px-[clamp(16px,1.6vw,30px)] py-[clamp(9px,1.2vh,16px)] text-start text-ink"
    >
      {icon}
      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="truncate text-[clamp(16px,2.3vh,27px)] font-semibold">{title}</span>
        <span className="line-clamp-2 text-[clamp(12.5px,1.7vh,20px)] text-ink-subtle group-data-[bp-focus=true]:text-ink">
          {note}
        </span>
      </span>
      {value && (
        <span className="max-w-[40%] shrink-0 truncate text-[clamp(12.5px,1.78vh,20px)] font-semibold text-ink-muted group-data-[bp-focus=true]:text-ink">
          {value}
        </span>
      )}
    </button>
  );
}

/** Artwork someone else's device named: it may be missing or refuse to load. */
export function RoomArt({ src, className }: { src?: string; className: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <span className={`block shrink-0 overflow-hidden bg-[var(--bp-panel-2)] ${className}`}>
      {src && !failed && (
        <img
          src={src}
          alt=""
          draggable={false}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
    </span>
  );
}
