import { useRef, type FocusEvent } from "react";
import type { Meta } from "@/lib/cinemeta";
import { useUiLanguage } from "@/lib/i18n";
import { SFX } from "@/lib/sfx";
import { calendarToMeta } from "@/views/calendar/utils";
import { bpBoxCss, bpBoxPx, type BpArtBox } from "../bp-art";
import { BpArt } from "../bp-art-img";
import { useBpT } from "../bp-i18n";
import { BP_ROW_TITLE } from "../bp-row-header";
import { BpsBadge, useBpStudio } from "../studio";
import { useBpArt } from "../use-bp-art";
import type { BpCalendarEntry } from "./bp-calendar-days";
import { episodeLine, shortDay } from "./bp-calendar-text";

const CARD: BpArtBox = { min: 104, vw: 8.6, max: 168 };
const CAPTION = "truncate text-[clamp(12px,1.6vh,18px)] leading-[1.3]";
const STUDIO_CAPTION = "truncate text-[clamp(13.5px,1.85vh,20px)] leading-[1.35]";

function BpWeekCard({
  entry,
  today,
  autofocus,
  onSelect,
}: {
  entry: BpCalendarEntry;
  today: string;
  autofocus: boolean;
  onSelect: (meta: Meta) => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const lang = useUiLanguage();
  const ref = useRef<HTMLButtonElement | null>(null);
  const meta = calendarToMeta(entry);
  const day = shortDay(entry.releaseDate, today, lang, t);
  const line = episodeLine(entry, t);
  const caption = studio ? STUDIO_CAPTION : CAPTION;
  const art = useBpArt({
    ref,
    id: meta.id,
    type: meta.type,
    poster: meta.poster,
    background: meta.background,
    targetWidth: bpBoxPx(CARD),
  });
  return (
    <div
      className="flex shrink-0 flex-col gap-[clamp(5px,0.9vh,11px)]"
      style={{ width: bpBoxCss(CARD) }}
    >
      <button
        ref={ref}
        type="button"
        data-bp-focusable
        data-bp-tile="poster"
        data-bp-autofocus={autofocus ? "true" : undefined}
        data-bp-restore-key={`week:${entry.id}`}
        aria-label={[meta.name, line, day].join(", ")}
        onClick={() => {
          SFX.click();
          onSelect(meta);
        }}
        className="relative w-full overflow-hidden rounded-[var(--bp-r-xs)] bg-[var(--bp-panel)] [aspect-ratio:2/3]"
      >
        <BpArt src={art.url} onError={art.onError} className="object-cover" />
        {studio ? (
          <BpsBadge className="absolute start-[8px] top-[8px]">{day}</BpsBadge>
        ) : (
          <span className="absolute bottom-[6px] start-[6px] rounded-full bg-[var(--bp-void)] px-[9px] py-[3px] text-[clamp(11px,1.45vh,16px)] font-bold text-ink">
            {day}
          </span>
        )}
      </button>
      <span className="flex flex-col">
        <span
          className={`${caption} ${studio ? "font-medium text-ink" : "font-semibold text-ink-muted"}`}
        >
          {meta.name}
        </span>
        <span className={`${caption} ${studio ? "text-ink-muted" : "text-ink-subtle"}`}>
          {line}
        </span>
      </span>
    </div>
  );
}

export function BpCalendarWeek({
  index,
  entries,
  loading,
  today,
  onSelect,
}: {
  index: number;
  entries: BpCalendarEntry[];
  loading: boolean;
  today: string;
  onSelect: (meta: Meta) => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  // The page title sits above this row, so the first row brings it back into view.
  const toTop = (e: FocusEvent<HTMLElement>) => {
    e.currentTarget.closest("[data-bp-scroll-y]")?.scrollTo({ top: 0 });
  };
  return (
    <section
      data-bp-row
      data-bp-rail-row={index}
      data-bp-row-key="calendar-week"
      onFocus={studio ? toTop : undefined}
    >
      <h2 className={BP_ROW_TITLE}>{t("Upcoming this week")}</h2>
      {entries.length > 0 ? (
        <div
          data-bp-scroll-x
          className="-mx-[var(--bp-gutter)] flex gap-[var(--bp-track-gap)] overflow-x-auto px-[var(--bp-gutter)] pb-[6px] pt-[clamp(12px,1.5vh,20px)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {entries.map((entry, i) => (
            <BpWeekCard
              key={entry.id}
              entry={entry}
              today={today}
              autofocus={i === 0}
              onSelect={onSelect}
            />
          ))}
        </div>
      ) : loading ? (
        // Padded by the two caption lines, so the page stays put when the cards arrive.
        <div
          aria-hidden
          className="flex gap-[var(--bp-track-gap)] pb-[calc(6px+clamp(5px,0.9vh,11px)+2.6*clamp(12px,1.6vh,18px))] pt-[clamp(12px,1.5vh,20px)]"
        >
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span
              key={i}
              data-bp-plate
              className="shrink-0 rounded-[var(--bp-r-xs)] [aspect-ratio:2/3]"
              style={{ width: bpBoxCss(CARD) }}
            />
          ))}
        </div>
      ) : (
        <p className="pt-[clamp(6px,1vh,12px)] text-[clamp(14px,1.9vh,22px)] text-ink-subtle">
          {t("Nothing you follow is out in the next seven days.")}
        </p>
      )}
    </section>
  );
}
