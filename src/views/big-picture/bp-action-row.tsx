import { SFX } from "@/lib/sfx";

/** A named thing with a note under it and what pressing it does at the end. */
export function BpActionRow({
  index,
  restoreKey,
  name,
  note,
  action,
  busy,
  onPress,
}: {
  index: number;
  restoreKey: string;
  name: string;
  note: string;
  action: string;
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <div data-bp-row data-bp-rail-row={index} style={{ containIntrinsicSize: "auto 84px" }}>
      <button
        type="button"
        data-bp-focusable
        data-bp-tile="wide"
        data-bp-autofocus={index === 0 ? "true" : undefined}
        data-bp-restore-key={restoreKey}
        data-bp-disabled={busy ? "true" : undefined}
        aria-disabled={busy || undefined}
        onClick={() => {
          if (busy) return;
          SFX.click();
          onPress();
        }}
        className="group flex min-h-[clamp(60px,8vh,96px)] w-full items-center justify-between gap-[clamp(14px,1.4vw,28px)] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] px-[clamp(16px,1.6vw,30px)] py-[clamp(9px,1.2vh,16px)] text-start"
      >
        <span className="flex min-w-0 flex-col gap-[3px]">
          <span className="truncate text-[clamp(14px,2.1vh,25px)] font-semibold text-ink">
            {name}
          </span>
          <span className="line-clamp-2 text-[clamp(12px,1.65vh,19px)] text-ink-subtle group-data-[bp-focus=true]:text-ink">
            {note}
          </span>
        </span>
        <span className="shrink-0 text-[clamp(12.5px,1.78vh,20px)] font-semibold text-ink-muted group-data-[bp-focus=true]:text-ink">
          {action}
        </span>
      </button>
    </div>
  );
}
