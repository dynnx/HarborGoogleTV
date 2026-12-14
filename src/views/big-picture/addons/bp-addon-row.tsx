import { AddonLogo } from "@/components/addon-logo";
import { SFX } from "@/lib/sfx";

export function BpAddonRow({
  index,
  restoreKey,
  id,
  name,
  logo,
  note,
  action,
  dim,
  busy,
  onPress,
}: {
  index: number;
  restoreKey: string;
  id: string;
  name: string;
  logo: string | null;
  note: string;
  action: string;
  dim?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <div data-bp-row data-bp-rail-row={index} style={{ containIntrinsicSize: "auto 92px" }}>
      <button
        type="button"
        data-bp-focusable
        data-bp-tile="wide"
        data-bp-restore-key={restoreKey}
        data-bp-disabled={busy ? "true" : undefined}
        aria-disabled={busy || undefined}
        onClick={() => {
          if (busy) return;
          SFX.click();
          onPress();
        }}
        className="group flex min-h-[clamp(68px,8.6vh,104px)] w-full items-center gap-[clamp(14px,1.3vw,26px)] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] px-[clamp(16px,1.5vw,28px)] py-[clamp(8px,1vh,14px)] text-start"
      >
        <span className={`shrink-0 ${dim ? "opacity-45" : ""}`}>
          <AddonLogo addonId={id} addonName={name} manifestLogo={logo} size="tile" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span className="truncate text-[clamp(14px,2.1vh,25px)] font-semibold text-ink">
            {name}
          </span>
          <span className="line-clamp-1 text-[clamp(12px,1.65vh,19px)] text-ink-subtle group-data-[bp-focus=true]:text-ink">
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
