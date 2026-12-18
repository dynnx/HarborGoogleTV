import { useMemo, useState } from "react";
import { HarborMark } from "@/components/icons/harbor-mark";
import { goBigPictureTab, type BigPictureTabKind } from "@/lib/big-picture";
import { BpStatus } from "./bp-status";
import { BpProfileMenu } from "./bp-profile-menu";
import { useBpT } from "./bp-i18n";
import { TAB_SECTION, useBpTabGate, useClock, visibleTabs, type BpTab } from "./bp-top-bar";

// The left-hand menu (bp-menu-side.ts), drawn like the sidebar of the desktop
// app and Harbor Server (src/chrome/sidebar.tsx): a fixed column on the canvas
// with the Harbor mark and wordmark on top, icon and label rows, the open tab on
// a raised rounded plate, a little space between sections and the profile at
// the foot. Same tabs, order and gating as the top bar. The focused row gets
// the plate and the accent outline the desktop sidebar shows under the keyboard.
//
// It is still [data-bp-top-bar]: that is what the focus engine calls the nav, so
// Left out of the start of a row lands here, on the tab the row belongs to, and
// the hint bar's Nav key finds it, with no second notion of chrome to keep in
// step. It is deliberately NOT a [data-bp-row]: a row is horizontal, and Up and
// Down here walk the column (use-bp-focus, bpMenuLeft). It never scrolls,
// because the engine focuses with preventScroll, so the sizes in bp-menu-side
// are picked to fit every tab on a 720px-tall screen.

const ICON_BOX =
  "flex h-[var(--bp-rail-icon)] w-[var(--bp-rail-icon)] shrink-0 items-center justify-center [&>svg]:h-full [&>svg]:w-full";

const ITEM =
  "flex h-[var(--bp-rail-item-h)] w-full shrink-0 items-center gap-[clamp(11px,2.2vh,26px)] whitespace-nowrap rounded-[clamp(6px,1.1vh,13px)] px-[clamp(11px,2.2vh,26px)] text-[length:var(--bp-rail-font)] transition-colors duration-[var(--bp-dur-fast)] data-[bp-focus=true]:bg-elevated data-[bp-focus=true]:text-ink data-[bp-focus=true]:ring-2 data-[bp-focus=true]:ring-accent";

function RailItem({ tab, on, title }: { tab: BpTab; on: boolean; title: string }) {
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tab={tab.kind}
      data-bp-tab-on={on ? "true" : undefined}
      onClick={() => goBigPictureTab(tab.kind)}
      aria-label={title}
      aria-current={on ? "page" : undefined}
      className={`${ITEM} ${
        on
          ? "bg-elevated text-ink ring-1 ring-edge"
          : "text-ink-muted hover:bg-elevated/50 hover:text-ink"
      }`}
    >
      <span data-bp-tab-icon className={ICON_BOX}>
        {tab.icon(on)}
      </span>
      <span data-bp-rail-label className="min-w-0 truncate">
        {title}
      </span>
    </button>
  );
}

// The wordmark is the desktop sidebar's, letter for letter: Fraunces with a
// tilted "o".
export function RailBrand({ mark }: { mark?: string | null }) {
  return (
    <div
      data-bp-rail-brand
      className="flex h-[clamp(52px,9.6vh,114px)] shrink-0 items-center gap-[2px] px-[clamp(18px,3.9vh,46px)] text-ink"
    >
      {mark ? (
        <img
          src={mark}
          alt=""
          draggable={false}
          className="h-[clamp(28px,5.5vh,66px)] w-[clamp(28px,5.5vh,66px)] shrink-0 object-contain"
        />
      ) : (
        <HarborMark className="h-[clamp(28px,5.5vh,66px)] w-[clamp(28px,5.5vh,66px)] shrink-0" />
      )}
      <span
        data-bp-rail-wordmark
        className="whitespace-nowrap text-[clamp(30px,6.1vh,72px)] font-medium leading-none tracking-tight"
        style={{
          fontFamily: '"Fraunces", "Iowan Old Style", "Georgia", serif',
          transform: "translateY(2px)",
        }}
      >
        Harb
        <span
          className="inline-block"
          style={{ transform: "rotate(7deg)", transformOrigin: "50% 65%" }}
        >
          o
        </span>
        r
      </span>
    </div>
  );
}

// `mini` is Settings → Appearance → Collapse menu: icons only until the ring
// moves onto the menu. Open follows real focus (the engine focuses what it
// rings), kept on the column alone rather than a :has() on the ring, which
// bp-tokens explains is what made held keys stall on the stick.
export function BpSideRail({
  active,
  mini = false,
}: {
  active: BigPictureTabKind;
  mini?: boolean;
}) {
  const t = useBpT();
  const [open, setOpen] = useState(false);
  const clock = useClock();
  const gate = useBpTabGate();
  const tabs = useMemo(() => visibleTabs(gate), [gate]);

  const items: React.ReactNode[] = [];
  let section = -1;
  for (const tab of tabs) {
    const at = TAB_SECTION[tab.kind] ?? 4;
    if (section >= 0 && at !== section) {
      items.push(<div key={`g${at}`} aria-hidden className="h-[clamp(6px,1.5vh,18px)] shrink-0" />);
    }
    section = at;
    items.push(<RailItem key={tab.kind} tab={tab} on={tab.kind === active} title={t(tab.label)} />);
  }

  return (
    <>
      <header
        data-bp-top-bar
        data-bp-side-rail
        data-bp-rail-mini={mini ? "" : undefined}
        data-bp-rail-open={mini && open ? "" : undefined}
        onFocus={() => setOpen(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
        }}
        className="absolute inset-y-0 start-0 z-30 flex w-[var(--bp-rail-w)] flex-col border-e border-edge-soft bg-canvas ps-[var(--bp-safe-x,0px)] pb-[var(--bp-safe-y,0px)] pt-[var(--bp-safe-y,0px)]"
      >
        <RailBrand />
        <nav className="flex min-h-0 flex-1 flex-col gap-[clamp(2px,0.45vh,6px)] overflow-hidden px-[clamp(11px,2.2vh,26px)] pt-[clamp(2px,0.6vh,8px)]">
          {items}
        </nav>
        <div className="flex shrink-0 items-center px-[clamp(14px,2.8vh,34px)] py-[clamp(8px,1.7vh,20px)]">
          <BpProfileMenu onHint={() => {}} />
        </div>
      </header>
      <div className="pointer-events-none absolute end-[var(--bp-gutter)] top-[calc(var(--bp-safe-y,0px)+clamp(12px,2.2vh,26px))] z-30 flex items-center gap-[clamp(9px,0.9vw,17px)] whitespace-nowrap">
        <BpStatus />
        <span
          data-bp-clock
          className="font-mono text-[clamp(14px,1.9vh,22px)] font-semibold tabular-nums leading-none text-ink"
        >
          {clock}
        </span>
      </div>
    </>
  );
}
