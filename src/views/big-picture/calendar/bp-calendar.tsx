import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Eye,
  Flame,
  LayoutGrid,
  List,
} from "lucide-react";
import { pushBigPicture } from "@/lib/big-picture";
import type { CalendarFilter } from "@/lib/calendar-core";
import type { Meta } from "@/lib/cinemeta";
import { useSettings } from "@/lib/settings";
import { SFX } from "@/lib/sfx";
import { MONTH_NAMES } from "@/views/calendar/utils";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipDivider, BpChipRow } from "../bp-library-chips";
import { setBpFocus } from "../use-bp-focus";
import { BpCalendarDay } from "./bp-calendar-day";
import {
  addMonths,
  entriesByDay,
  filterEntries,
  monthOf,
  type BpCalendarScope,
  type BpMonth,
} from "./bp-calendar-days";
import { BpCalendarGrid, BpCalendarWeekdays, focusCalendarDay } from "./bp-calendar-grid";
import { BpCalendarNoticeRow, useBpCalendarNotices } from "./bp-calendar-notices";
import { SCOPE_NAME } from "./bp-calendar-text";
import { BpCalendarWeek } from "./bp-calendar-week";
import { useBpCalendar, useBpCalendarView } from "./use-bp-calendar";

const ICON = { size: 18, strokeWidth: 2.2 } as const;

const SCOPE_ICON: Record<BpCalendarScope, ReactNode> = {
  all: <LayoutGrid {...ICON} />,
  releases: <Clapperboard {...ICON} />,
  library: <Bookmark {...ICON} />,
  trakt: <List {...ICON} />,
  anticipated: <Flame {...ICON} />,
  simkl: <Eye {...ICON} />,
};

const MEDIA: Array<{ id: CalendarFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "movie", label: "Movies" },
  { id: "tv", label: "Shows" },
  { id: "anime", label: "Anime" },
];

function BpTurnChip({ by, onTurn }: { by: -1 | 1; onTurn: (by: number) => void }) {
  const t = useBpT();
  const Glyph = by < 0 ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-chip
      data-bp-restore-key={`turn:${by}`}
      aria-label={by < 0 ? t("Previous month") : t("Next month")}
      onClick={() => {
        SFX.pageTurn(by < 0 ? "prev" : "next");
        onTurn(by);
      }}
      className="grid h-[clamp(44px,5vh,58px)] w-[clamp(44px,5vh,58px)] shrink-0 place-items-center rounded-full border border-[var(--bp-edge)] text-ink"
    >
      <Glyph size={22} strokeWidth={2.4} className="dir-icon" />
    </button>
  );
}

export function BpCalendar({ onSelect }: { onSelect: (meta: Meta) => void }) {
  const t = useBpT();
  const { settings, update } = useSettings();
  const { view, change } = useBpCalendarView();
  const { month, scope, media, day } = view;
  const calendar = useBpCalendar(view);
  const { shown, week, today } = calendar;
  const page = useRef<HTMLDivElement | null>(null);
  const days = useMemo(() => entriesByDay(shown.entries), [shown.entries]);

  const turnTo = useCallback((next: BpMonth) => change({ month: next }), [change]);
  const openDay = useCallback(
    (iso: string) => {
      const scroller = page.current?.querySelector("[data-bp-scroll-y]");
      change({ day: iso, scrollTop: scroller?.scrollTop ?? 0 });
    },
    [change],
  );
  const closeDay = useCallback(() => change({ day: null }), [change]);

  useEffect(() => {
    if (!day) return;
    return pushBpBack(() => {
      closeDay();
      return true;
    });
  }, [day, closeDay]);

  // The grid comes back as it was left, on the day that was open.
  const opened = useRef(day);
  useLayoutEffect(() => {
    const last = opened.current;
    opened.current = day;
    if (day || !last) return;
    const scroller = page.current?.querySelector("[data-bp-scroll-y]");
    if (scroller) scroller.scrollTop = view.scrollTop;
    focusCalendarDay(page.current, last);
  }, [day, view.scrollTop]);

  const notices = useBpCalendarNotices({
    view,
    calendar,
    onSettings: () => pushBigPicture({ kind: "settings" }),
    onSearch: () => pushBigPicture({ kind: "search" }),
    onRetry: () => {
      // The button goes away as soon as the feed is asked again.
      const chip = page.current?.querySelector<HTMLElement>(
        `[data-bp-restore-key="scope:${scope}"]`,
      );
      if (chip) setBpFocus(chip, { silent: true });
      calendar.retry();
    },
  });

  if (day) {
    return (
      <BpCalendarDay
        day={day}
        entries={days.get(day) ?? []}
        today={today}
        filtered={scope !== "all" || media !== "all"}
        onSelect={onSelect}
        onClose={closeDay}
      />
    );
  }

  const countOfMedia = (which: CalendarFilter) => {
    const count = filterEntries(shown.all, which, calendar.hideAnime).length;
    return (shown.loading || shown.failed.length > 0) && count === 0 ? undefined : count;
  };
  const status = !shown.loading
    ? ""
    : shown.titles
      ? t("Checking {done} of {total} titles", shown.titles)
      : t("Loading…");

  return (
    <div ref={page} className="relative flex h-full flex-col pt-[var(--bp-page-top)]">
      <div
        data-bp-scroll-y
        className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[calc(var(--bp-hint-h)+12px)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex flex-col gap-[clamp(12px,1.8vh,24px)]">
          <BpCalendarWeek
            index={0}
            entries={week.entries}
            loading={week.loading}
            today={today}
            onSelect={onSelect}
          />
          <div data-bp-rail-row={1}>
            <BpChipRow>
              {(["all", ...calendar.chips] as BpCalendarScope[]).map((one) => {
                return (
                  <BpChip
                    key={one}
                    label={t(SCOPE_NAME[one])}
                    count={calendar.countOf(one)}
                    icon={SCOPE_ICON[one]}
                    selected={scope === one}
                    restoreKey={`scope:${one}`}
                    onSelect={() => change({ scope: one })}
                  />
                );
              })}
              <BpChipDivider />
              <BpChip
                label={t("Start week on Monday")}
                selected={settings.weekStartsMonday}
                restoreKey="monday"
                onSelect={() => update({ weekStartsMonday: !settings.weekStartsMonday })}
              />
            </BpChipRow>
          </div>
          {notices.map((notice, i) => (
            <BpCalendarNoticeRow key={notice.key} index={2 + i} notice={notice} />
          ))}
          {/* Stays in view over the grid: turning pages from the last week would
              otherwise leave nothing on screen that names the month. */}
          <div
            data-bp-rail-row={2 + notices.length}
            className="sticky top-0 z-10 -mx-[var(--bp-gutter)] flex flex-col gap-[clamp(7px,1.1vh,13px)] bg-[var(--bp-void)] px-[var(--bp-gutter)] pb-[clamp(5px,0.7vh,9px)] pt-[4px]"
          >
            <BpChipRow
              trailing={
                <span
                  role="status"
                  className="ms-auto shrink-0 text-[clamp(13px,1.7vh,19px)] font-medium tabular-nums text-ink-subtle"
                >
                  {status}
                </span>
              }
            >
              <BpTurnChip by={-1} onTurn={(by) => turnTo(addMonths(month, by))} />
              <h1 className="min-w-[clamp(168px,17vw,320px)] shrink-0 text-center font-display text-[clamp(20px,2.9vh,34px)] font-semibold tracking-[-0.015em] text-ink">
                {t(MONTH_NAMES[month.month])} {month.year}
              </h1>
              <BpTurnChip by={1} onTurn={(by) => turnTo(addMonths(month, by))} />
              <BpChip
                label={t("Today")}
                restoreKey="today"
                autofocus={week.entries.length === 0}
                onSelect={() => turnTo(monthOf(today))}
              />
              <BpChipDivider />
              {MEDIA.filter((one) => one.id !== "anime" || !calendar.hideAnime).map((one) => (
                <BpChip
                  key={one.id}
                  label={t(one.label)}
                  count={countOfMedia(one.id)}
                  selected={media === one.id}
                  restoreKey={`media:${one.id}`}
                  onSelect={() => change({ media: one.id })}
                />
              ))}
            </BpChipRow>
            <BpCalendarWeekdays mondayFirst={calendar.mondayFirst} />
          </div>
          <BpCalendarGrid
            index={3 + notices.length}
            month={month}
            days={days}
            today={today}
            mondayFirst={calendar.mondayFirst}
            onMonth={turnTo}
            onOpen={openDay}
          />
        </div>
      </div>
    </div>
  );
}
