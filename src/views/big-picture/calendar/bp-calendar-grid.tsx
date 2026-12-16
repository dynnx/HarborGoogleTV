import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useUiLanguage } from "@/lib/i18n";
import { SFX } from "@/lib/sfx";
import { orderedWeekdayNames } from "@/views/calendar/utils";
import { BpArt } from "../bp-art-img";
import { markBpInteracted, setBpFocus, type BpDir } from "../bp-focus-core";
import { setBpGuideKeyHandler } from "../bp-guide-key";
import { useBpT } from "../bp-i18n";
import { readBpRowPosition, rememberBpPosition, rememberBpRowPosition } from "../bp-restore";
import { bpArtDead, markBpArtDead } from "../use-bp-art";
import {
  dayThumb,
  dayTitles,
  monthOf,
  monthWeeks,
  sameMonth,
  stepDay,
  type BpCalendarEntry,
  type BpDayMove,
  type BpMonth,
} from "./bp-calendar-days";
import { longDay } from "./bp-calendar-text";
import { GRID_ROW, ROUTE } from "./use-bp-calendar";

const POSTERS = 3;
// A held key repeats faster than a stick can draw, and turning a page costs more.
const STEP_GAP_MS = 70;
const TURN_GAP_MS = 140;
const NO_ENTRIES: BpCalendarEntry[] = [];

const COLUMNS = "grid grid-cols-7 gap-[clamp(6px,0.65vw,12px)]";
const CELL =
  "flex h-[clamp(88px,13.6vh,156px)] flex-col justify-between rounded-[var(--bp-r-sm)] p-[clamp(7px,0.75vw,14px)] text-start";
const NUMBER = "text-[clamp(14px,1.95vh,22px)] font-bold tabular-nums leading-none";

const restoreKey = (iso: string) => `day:${iso}`;

/** Puts the ring on a day and has Back and the rows above return to it. */
export function focusCalendarDay(grid: HTMLElement | null, iso: string, dir?: BpDir): boolean {
  const cell = grid?.querySelector<HTMLElement>(`[data-bp-day="${iso}"]`);
  if (!cell || !setBpFocus(cell, dir ? { dir } : { silent: true })) return false;
  const scrollTop = cell.closest<HTMLElement>("[data-bp-scroll-y]")?.scrollTop ?? 0;
  rememberBpPosition(ROUTE, { key: restoreKey(iso), scrollTop });
  rememberBpRowPosition(ROUTE, GRID_ROW, restoreKey(iso));
  return true;
}

function moveOf(dir: BpDir, rtl: boolean): BpDayMove {
  if (dir === "up" || dir === "down") return dir;
  return (dir === "right") !== rtl ? "next" : "previous";
}

function BpDayThumb({ poster }: { poster: string | null }) {
  const [, redraw] = useState(0);
  const small = poster ? dayThumb(poster) : "";
  const src = [small, poster].find((url) => url && !bpArtDead(url)) || undefined;
  return (
    <span className="relative h-[clamp(42px,6.9vh,80px)] shrink-0 overflow-hidden rounded-[4px] bg-[var(--bp-panel-2)] [aspect-ratio:2/3]">
      <BpArt
        src={src}
        className="object-cover"
        onError={() => {
          if (src) markBpArtDead(src);
          redraw((n) => n + 1);
        }}
      />
    </span>
  );
}

const BpDayCell = memo(function BpDayCell({
  iso,
  entries,
  isToday,
  onOpen,
}: {
  iso: string;
  entries: BpCalendarEntry[];
  isToday: boolean;
  onOpen: (iso: string) => void;
}) {
  const t = useBpT();
  const lang = useUiLanguage();
  const titles = useMemo(() => dayTitles(entries), [entries]);
  const releases =
    entries.length === 0
      ? t("No releases")
      : entries.length === 1
        ? t("1 release")
        : t("{n} releases", { n: entries.length });
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-day={iso}
      data-bp-restore-key={restoreKey(iso)}
      aria-label={[longDay(iso, lang), isToday && t("Today"), releases].filter(Boolean).join(", ")}
      aria-current={isToday ? "date" : undefined}
      onClick={() => {
        SFX.open();
        onOpen(iso);
      }}
      className={`group ${CELL} data-[bp-focus=true]:bg-[var(--bp-focus-face)] ${
        isToday
          ? "bg-[color-mix(in_oklab,var(--bp-touch)_24%,var(--bp-panel))]"
          : entries.length > 0
            ? "bg-[var(--bp-panel)]"
            : "bg-[color-mix(in_oklab,var(--bp-panel)_45%,transparent)]"
      }`}
    >
      <span className="flex w-full items-center justify-between gap-[6px]">
        <span
          className={`${NUMBER} ${
            isToday
              ? "rounded-full bg-[var(--bp-touch)] px-[8px] py-[3px] text-canvas"
              : entries.length > 0
                ? "text-ink"
                : "text-ink-subtle group-data-[bp-focus=true]:text-ink"
          }`}
        >
          {Number(iso.slice(8))}
        </span>
        {entries.length > 0 && (
          <span className="rounded-full bg-[var(--bp-edge)] px-[8px] py-[2px] text-[clamp(11px,1.45vh,16px)] font-bold tabular-nums text-ink">
            {entries.length}
          </span>
        )}
      </span>
      {titles.length > 0 && (
        <span className="flex w-full items-center gap-[4px]">
          {titles.slice(0, POSTERS).map((entry) => (
            <BpDayThumb key={entry.id} poster={entry.poster} />
          ))}
          {titles.length > POSTERS && (
            <span className="ps-[2px] text-[clamp(11px,1.45vh,16px)] font-bold tabular-nums text-ink-subtle group-data-[bp-focus=true]:text-ink">
              +{titles.length - POSTERS}
            </span>
          )}
        </span>
      )}
    </button>
  );
});

export function BpCalendarWeekdays({ mondayFirst }: { mondayFirst: boolean }) {
  const t = useBpT();
  return (
    <div aria-hidden className={COLUMNS}>
      {orderedWeekdayNames(mondayFirst).map((name) => (
        <span
          key={name}
          className="ps-[clamp(7px,0.75vw,14px)] text-[clamp(11.5px,1.5vh,17px)] font-bold uppercase tracking-[0.1em] text-ink-subtle"
        >
          {t(name)}
        </span>
      ))}
    </div>
  );
}

export function BpCalendarGrid({
  index,
  month,
  days,
  today,
  mondayFirst,
  onMonth,
  onOpen,
}: {
  index: number;
  month: BpMonth;
  days: Map<string, BpCalendarEntry[]>;
  today: string;
  mondayFirst: boolean;
  onMonth: (month: BpMonth) => void;
  onOpen: (iso: string) => void;
}) {
  const grid = useRef<HTMLDivElement | null>(null);
  const cells = useMemo(() => monthWeeks(month, mondayFirst), [month, mondayFirst]);
  const arriving = useRef<{ iso: string; dir: BpDir } | null>(null);
  const latest = useRef({ month, mondayFirst, onMonth });
  latest.current = { month, mondayFirst, onMonth };

  // The arrows step by date here, because past an edge there is no cell to find yet.
  useEffect(() => {
    let quietUntil = 0;
    setBpGuideKeyHandler((dir) => {
      const ring = grid.current?.querySelector<HTMLElement>('[data-bp-focus="true"][data-bp-day]');
      const iso = ring?.dataset.bpDay;
      if (!grid.current || !iso || document.querySelector("[data-bp-dialog]")) return false;
      const now = performance.now();
      if (now < quietUntil) return true;
      const at = latest.current;
      const rtl = getComputedStyle(grid.current).direction === "rtl";
      const next = stepDay(at.month, iso, moveOf(dir, rtl), at.mondayFirst);
      if (!next) return false;
      markBpInteracted();
      if (sameMonth(monthOf(next), at.month)) {
        quietUntil = now + STEP_GAP_MS;
        focusCalendarDay(grid.current, next, dir);
      } else {
        quietUntil = now + TURN_GAP_MS;
        arriving.current = { iso: next, dir };
        at.onMonth(monthOf(next));
      }
      return true;
    });
    return () => setBpGuideKeyHandler(null);
  }, []);

  useLayoutEffect(() => {
    const to = arriving.current;
    arriving.current = null;
    if (to && focusCalendarDay(grid.current, to.iso, to.dir)) return;
    // Entered from above, the grid offers the day last stood on, else today.
    const known = readBpRowPosition(ROUTE, GRID_ROW)?.slice(restoreKey("").length);
    if (known && sameMonth(monthOf(known), month)) return;
    const first = cells.find((cell) => cell.inMonth)?.iso ?? today;
    const start = sameMonth(monthOf(today), month) ? today : first;
    rememberBpRowPosition(ROUTE, GRID_ROW, restoreKey(start));
  }, [month, cells, today]);

  return (
    <div
      data-bp-rail-row={index}
      data-bp-row
      data-bp-row-key={GRID_ROW}
      style={{ containIntrinsicSize: "auto 560px" }}
    >
      <div ref={grid} className={COLUMNS}>
        {cells.map((cell) =>
          cell.inMonth ? (
            <BpDayCell
              key={cell.iso}
              iso={cell.iso}
              entries={days.get(cell.iso) ?? NO_ENTRIES}
              isToday={cell.iso === today}
              onOpen={onOpen}
            />
          ) : (
            <span key={cell.iso} aria-hidden className={`${CELL} ${NUMBER} text-ink-subtle/40`}>
              {cell.date.getDate()}
            </span>
          ),
        )}
      </div>
    </div>
  );
}
