import { useRef, type ReactNode, type RefObject } from "react";
import { LogOut } from "lucide-react";
import { ServiceLogo } from "@/components/service-logo";
import type { StreamingService } from "@/lib/settings";
import type { Settings } from "@/lib/settings/types";
import type { BpCategory, BpCatId, BpControl, BpPane, BpT } from "./bp-settings-catalog";
import { BpHomeRowsGroup } from "./bp-home-rows-group";
import { BpSettingsPreview } from "./bp-settings-pane";
import { BP_CAT_ICON, BP_SUB_SIZE_PX, bpIsToggle, bpMultiValue } from "./bp-settings-parts";
import { BpsPageHeader, BpsSettingsGroup, BpsSettingsRow, bpsFocus } from "./studio";

export type BpStudioView =
  | { at: "root"; cat: BpCatId }
  | { at: "cat"; cat: BpCatId }
  | { at: "pick"; cat: BpCatId; id: string };

// The columns start under the bar, so long lists never run behind the clock.
const SCROLLER =
  "relative h-full overflow-y-auto overflow-x-hidden pb-[var(--bp-hint-h)] pt-[10px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

/** The restore key a row answers to when its page closes. */
export function bpStudioRowKey(key: string): string {
  return `settings:${key}`;
}

// The way across between the two columns. It sits level with the ring, so only
// Left or Right can reach it: Up and Down never leave the column they are in,
// and the other column is inert until this hands the ring over.
function Crossing({ at, side, onCross }: CrossingProps) {
  return (
    <span
      ref={at}
      tabIndex={-1}
      data-bp-focusable
      onFocus={onCross}
      className={`absolute h-[4px] w-[4px] opacity-0 outline-none ${
        side === "start" ? "start-0" : "end-0"
      }`}
    />
  );
}

type CrossingProps = {
  at: RefObject<HTMLSpanElement | null>;
  side: "start" | "end";
  onCross: () => void;
};

function levelWith(target: EventTarget, column: HTMLElement, cross: HTMLElement | null): void {
  if (!cross || target === cross || !(target instanceof HTMLElement)) return;
  const row = target.getBoundingClientRect();
  const top = row.top - column.getBoundingClientRect().top + column.scrollTop;
  cross.style.top = `${top + row.height / 2 - 2}px`;
}

/**
 * Settings in Studio, the way the Mac app lays it out: categories on the left,
 * the open one on the right. Moving through the list shows each category; OK or
 * Right steps into it, Left or Back steps out.
 */
export function BpSettingsStudio({
  pageRef,
  view,
  groups,
  categories,
  controls,
  name,
  settings,
  overscan,
  t,
  detailOf,
  onShow,
  onOpen,
  onPick,
  onPane,
  onLeaveColumn,
  onCommit,
  onAudition,
  onAction,
}: {
  pageRef: RefObject<HTMLDivElement | null>;
  view: BpStudioView;
  groups: { title: string; cats: BpCatId[] }[];
  categories: BpCategory[];
  controls: BpControl[];
  name: string;
  settings: Settings;
  overscan: number;
  t: BpT;
  detailOf: (control: BpControl) => string;
  onShow: (cat: BpCatId) => void;
  onOpen: (cat: BpCatId) => void;
  onPick: (id: string) => void;
  onPane: (pane: BpPane) => void;
  onLeaveColumn: () => void;
  onCommit: (id: string, value: string, done: boolean) => void;
  onAudition: (value: string) => void;
  onAction: (id: string) => void;
}) {
  const navCross = useRef<HTMLSpanElement | null>(null);
  const bodyCross = useRef<HTMLSpanElement | null>(null);
  const inList = view.at === "root";
  const label = categories.find((c) => c.id === view.cat)?.label ?? "";
  const picked = view.at === "pick" ? controls.find((c) => c.id === view.id) : undefined;

  return (
    <div
      ref={pageRef}
      className="flex h-full w-full gap-[clamp(20px,2.4vw,48px)] px-[var(--bp-gutter)] pt-[calc(var(--bp-page-top)-10px)]"
    >
      <nav
        data-bp-scroll-y
        aria-label={t("Settings")}
        inert={!inList}
        onFocusCapture={(e) => levelWith(e.target, e.currentTarget, navCross.current)}
        className={`${SCROLLER} -ms-[10px] w-[clamp(240px,calc(21vw+20px),400px)] shrink-0 px-[10px]`}
      >
        <header className="px-[clamp(10px,0.9vw,18px)]">
          <h1 className="truncate font-display text-[clamp(26px,4vh,46px)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink">
            {t("Settings")}
          </h1>
          {name && (
            <p className="mt-[4px] line-clamp-2 text-[clamp(13px,1.85vh,20px)] leading-[1.4] text-ink-muted">
              {t("Everything here is saved for {name}.", { name })}
            </p>
          )}
        </header>
        {groups.map((group) => (
          <section key={group.title} className="mt-[clamp(12px,2vh,24px)]">
            <h2 className="px-[clamp(10px,0.9vw,18px)] pb-[4px] text-[clamp(12.5px,1.75vh,19px)] font-medium text-ink-subtle">
              {t(group.title)}
            </h2>
            <div className="flex flex-col gap-[2px]">
              {group.cats.map((id) => {
                const Icon = BP_CAT_ICON[id];
                const here = id === view.cat;
                return (
                  <button
                    key={id}
                    {...bpsFocus({
                      onSelect: () => onOpen(id),
                      autofocus: inList && here,
                      restoreKey: bpStudioRowKey(`cat:${id}`),
                    })}
                    data-bps="row"
                    aria-current={here ? "page" : undefined}
                    onFocus={() => onShow(id)}
                    className={`flex h-[clamp(40px,5.9vh,64px)] w-full shrink-0 items-center gap-[clamp(10px,0.9vw,18px)] rounded-[8px] px-[clamp(10px,0.9vw,18px)] text-start text-[clamp(15px,2.1vh,23px)] font-medium ${
                      here ? "bg-raised text-ink" : "text-ink-muted"
                    }`}
                  >
                    <Icon
                      aria-hidden
                      strokeWidth={1.75}
                      className="h-[clamp(18px,2.7vh,30px)] w-[clamp(18px,2.7vh,30px)] shrink-0"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {categories.find((c) => c.id === id)?.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        {inList && <Crossing at={navCross} side="end" onCross={() => onOpen(view.cat)} />}
      </nav>

      <div
        key={view.at === "pick" ? `pick:${view.cat}:${view.id}` : view.cat}
        data-bp-scroll-y
        data-bp-center
        inert={inList}
        onFocusCapture={(e) => levelWith(e.target, e.currentTarget, bodyCross.current)}
        className={`${SCROLLER} min-w-0 flex-1 px-[10px]`}
      >
        <div className="flex max-w-[1060px] flex-col gap-[clamp(14px,2.4vh,28px)]">
          {picked ? (
            <>
              <BpsPageHeader title={picked.label} subtitle={label} className="px-[6px]" />
              <Choices control={picked} onCommit={onCommit} onAudition={onAudition} />
            </>
          ) : (
            <>
              <BpsPageHeader title={label} className="px-[6px]" />
              <div className="flex flex-col gap-[clamp(8px,1.2vh,14px)] px-[6px] empty:hidden">
                <BpSettingsPreview cat={view.cat} s={settings} t={t} overscan={overscan} />
              </div>
              <BpsSettingsGroup>
                {controls.map((control, i) => (
                  <Control
                    key={control.id}
                    control={control}
                    first={!inList && i === 0}
                    t={t}
                    detail={detailOf(control)}
                    onPick={onPick}
                    onPane={onPane}
                    onCommit={onCommit}
                    onAction={onAction}
                  />
                ))}
              </BpsSettingsGroup>
              {view.cat === "home" && <BpHomeRowsGroup />}
            </>
          )}
        </div>
        {!inList && <Crossing at={bodyCross} side="start" onCross={onLeaveColumn} />}
      </div>
    </div>
  );
}

function Control({
  control,
  first,
  t,
  detail,
  onPick,
  onPane,
  onCommit,
  onAction,
}: {
  control: BpControl;
  first: boolean;
  t: BpT;
  detail: string;
  onPick: (id: string) => void;
  onPane: (pane: BpPane) => void;
  onCommit: (id: string, value: string, done: boolean) => void;
  onAction: (id: string) => void;
}) {
  const shared = {
    title: control.label,
    autofocus: first,
    restoreKey: bpStudioRowKey(control.kind === "push" ? control.pane : control.id),
  };
  if (control.kind === "push") {
    return (
      <BpsSettingsRow {...shared} description={detail} onSelect={() => onPane(control.pane)} />
    );
  }
  if (control.kind === "action") {
    return (
      <BpsSettingsRow
        {...shared}
        icon={
          control.id === "leave" ? <LogOut aria-hidden size={20} strokeWidth={1.75} /> : undefined
        }
        onSelect={() => onAction(control.id)}
      />
    );
  }
  if (control.kind === "options" && bpIsToggle(control)) {
    const on = control.value === "on";
    return (
      <BpsSettingsRow
        {...shared}
        on={on}
        onSelect={() => onCommit(control.id, on ? "off" : "on", false)}
      />
    );
  }
  const value =
    control.kind === "multi"
      ? bpMultiValue(control, t)
      : (control.options.find((o) => o.value === control.value)?.label ?? control.value);
  return <BpsSettingsRow {...shared} value={value} onSelect={() => onPick(control.id)} />;
}

function Choices({
  control,
  onCommit,
  onAudition,
}: {
  control: BpControl;
  onCommit: (id: string, value: string, done: boolean) => void;
  onAudition: (value: string) => void;
}) {
  let rows: ReactNode = null;
  if (control.kind === "options") {
    rows = control.options.map((o) => (
      <div
        key={o.value}
        onFocusCapture={control.id === "sound" ? () => onAudition(o.value) : undefined}
      >
        <BpsSettingsRow
          icon={
            control.letter ? (
              <span
                aria-hidden
                className="font-semibold leading-none"
                style={{ fontSize: BP_SUB_SIZE_PX[o.value] ?? "19px" }}
              >
                A
              </span>
            ) : undefined
          }
          title={o.label}
          picked={o.value === control.value}
          autofocus={o.value === control.value}
          restoreKey={bpStudioRowKey(`opt:${o.value}`)}
          onSelect={() => onCommit(control.id, o.value, true)}
        />
      </div>
    ));
  } else if (control.kind === "multi") {
    rows = control.items.map((item, i) => {
      const restoreKey = bpStudioRowKey(`opt:${item.value}`);
      const flip = () => onCommit(control.id, item.value, false);
      if (control.render === "logo") {
        return (
          <BpsSettingsRow
            key={item.value}
            title={
              <span className="flex items-center gap-[clamp(12px,1.2vw,22px)]">
                <span className="flex w-[clamp(64px,6vw,110px)] shrink-0 items-center [[data-bp-focus=true]_&]:[--service-logo-filter:brightness(0)]">
                  <ServiceLogo service={item.value as StreamingService} height={22} />
                </span>
                <span className="truncate">{item.label}</span>
              </span>
            }
            on={item.on}
            autofocus={i === 0}
            restoreKey={restoreKey}
            onSelect={flip}
          />
        );
      }
      return (
        <BpsSettingsRow
          key={item.value}
          title={item.label}
          value={item.on && item.rank > 0 ? item.rank : undefined}
          picked={item.on}
          autofocus={i === 0}
          restoreKey={restoreKey}
          onSelect={flip}
        />
      );
    });
  }
  return <BpsSettingsGroup>{rows}</BpsSettingsGroup>;
}
