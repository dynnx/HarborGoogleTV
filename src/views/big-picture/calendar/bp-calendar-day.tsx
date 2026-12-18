import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import type { Meta } from "@/lib/cinemeta";
import { useUiLanguage } from "@/lib/i18n";
import { animeKitsuMeta } from "@/lib/providers/anime-kitsu-addon";
import { isAnimeId } from "@/lib/series-episodes";
import { useSettings } from "@/lib/settings";
import { SFX } from "@/lib/sfx";
import { calendarToMeta } from "@/views/calendar/utils";
import { hydrateLibraryMeta } from "@/views/library/hydrate-meta";
import { bpHydrateSlot } from "../bp-art-hydrate";
import { BpArt } from "../bp-art-img";
import { BpPageMessage } from "../bp-page-message";
import { useBpT } from "../bp-i18n";
import { readBpPosition } from "../bp-restore";
import { BpsButton, BpsEmptyState, BpsPageHeader, useBpStudio } from "../studio";
import { useBpArt } from "../use-bp-art";
import { setBpFocus } from "../use-bp-focus";
import type { BpCalendarEntry, BpCalendarSource } from "./bp-calendar-days";
import { airTime, dayTotal, episodeLine, isAhead, longDay } from "./bp-calendar-text";
import { ROUTE } from "./use-bp-calendar";

const SOURCE_NAME: Record<BpCalendarSource, string> = {
  releases: "TMDB",
  library: "My Library",
  trakt: "Trakt",
  anticipated: "Trakt anticipated",
  simkl: "Simkl",
};

const DIM = "text-ink-subtle group-data-[bp-focus=true]:text-ink";
const POSTER_WIDTH = 96;

/** Feeds built from saved titles carry no summary, so the title's own is looked up. */
function useSummary(entry: BpCalendarEntry, meta: Meta): string {
  const { settings } = useSettings();
  const [found, setFound] = useState("");
  const { id } = meta;
  const type = entry.type === "movie" ? "movie" : "series";
  const missing = !entry.overview && !id.startsWith("trakt:");
  useEffect(() => {
    if (!missing) return;
    let alive = true;
    bpHydrateSlot(async () => {
      if (!alive) return null;
      return isAnimeId(id)
        ? animeKitsuMeta(id)
        : hydrateLibraryMeta(id, type, settings.tmdbKey || null);
    })
      .then((full) => {
        if (alive && full?.description) setFound(full.description);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, type, missing, settings.tmdbKey]);
  return entry.overview || found;
}

function BpDayRow({
  index,
  entry,
  today,
  onSelect,
}: {
  index: number;
  entry: BpCalendarEntry;
  today: string;
  onSelect: (meta: Meta) => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const lang = useUiLanguage();
  const ref = useRef<HTMLButtonElement | null>(null);
  const meta = calendarToMeta(entry);
  const art = useBpArt({
    ref,
    id: meta.id,
    type: meta.type,
    poster: meta.poster,
    background: meta.background,
    targetWidth: POSTER_WIDTH,
  });
  const summary = useSummary(entry, meta);
  const time = airTime(entry, lang);
  const facts = [
    entry.type === "movie" ? t("Movie") : entry.isAnime ? t("Anime") : t("Series"),
    !studio && time,
    isAhead(entry, today, Date.now()) && t("Upcoming"),
    t(SOURCE_NAME[entry.source]),
  ].filter(Boolean);
  return (
    <div data-bp-rail-row={index}>
      <button
        ref={ref}
        type="button"
        data-bp-focusable
        data-bp-tile="wide"
        data-bp-autofocus={index === 0 ? "true" : undefined}
        data-bp-restore-key={`entry:${entry.releaseDate}:${entry.id}`}
        onClick={() => {
          SFX.click();
          onSelect(meta);
        }}
        className="group flex w-full items-center gap-[clamp(14px,1.5vw,28px)] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] p-[clamp(10px,1.4vh,18px)] text-start data-[bp-focus=true]:bg-[var(--bp-focus-face)]"
      >
        <span className="relative h-[clamp(104px,16vh,180px)] shrink-0 overflow-hidden rounded-[var(--bp-r-xs)] bg-[var(--bp-panel-2)] [aspect-ratio:2/3]">
          <BpArt src={art.url} onError={art.onError} className="object-cover" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[clamp(2px,0.45vh,6px)]">
          <span className="truncate text-[clamp(18px,2.6vh,30px)] font-semibold leading-tight text-ink">
            {meta.name}
          </span>
          {entry.type !== "movie" && (
            <span
              className={`truncate text-[clamp(14px,2vh,23px)] group-data-[bp-focus=true]:text-ink ${
                studio ? "font-medium text-ink-muted" : "font-semibold text-[var(--bp-touch)]"
              }`}
            >
              {episodeLine(entry, t)}
            </span>
          )}
          <span className={`truncate text-[clamp(13px,1.75vh,20px)] font-medium ${DIM}`}>
            {facts.join(" · ")}
          </span>
          {summary && (
            <span
              className={`mt-[2px] line-clamp-2 max-w-[92ch] text-[clamp(13px,1.75vh,20px)] leading-[1.4] ${DIM}`}
            >
              {summary}
            </span>
          )}
        </span>
        {studio && time && (
          <span className="shrink-0 self-start px-[6px] pt-[2px] text-[clamp(15px,2.1vh,23px)] font-medium tabular-nums text-ink">
            {time}
          </span>
        )}
      </button>
    </div>
  );
}

export function BpCalendarDay({
  day,
  entries,
  today,
  filtered,
  onSelect,
  onClose,
}: {
  day: string;
  entries: BpCalendarEntry[];
  today: string;
  filtered: boolean;
  onSelect: (meta: Meta) => void;
  onClose: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const lang = useUiLanguage();
  const page = useRef<HTMLDivElement | null>(null);
  const empty = entries.length === 0;
  const emptyBody = filtered
    ? t("Nothing in the chosen list comes out on this day. Try another day, or show All.")
    : t("Nothing comes out on this day. Try another day.");

  // This page replaces the grid in place, so the ring has to be brought along.
  useLayoutEffect(() => {
    const left = readBpPosition(ROUTE)?.key ?? "";
    const el =
      page.current?.querySelector<HTMLElement>(`[data-bp-restore-key="${CSS.escape(left)}"]`) ??
      page.current?.querySelector<HTMLElement>("[data-bp-focusable]");
    if (el) setBpFocus(el, { silent: true });
  }, [empty]);

  return (
    <div ref={page} className="relative flex h-full flex-col pt-[var(--bp-page-top)]">
      {studio ? (
        <BpsPageHeader
          className="px-[var(--bp-gutter)]"
          title={longDay(day, lang)}
          subtitle={dayTotal(entries, t)}
        />
      ) : (
        <header className="flex shrink-0 flex-col gap-[2px] px-[var(--bp-gutter)]">
          <h1 className="font-display text-[clamp(26px,4.2vh,50px)] font-semibold leading-[1.15] tracking-[-0.02em] text-ink">
            {longDay(day, lang)}
          </h1>
          <p className="text-[clamp(14px,1.9vh,22px)] font-medium text-ink-subtle">
            {dayTotal(entries, t)}
          </p>
        </header>
      )}
      {empty && studio ? (
        <div className="grid min-h-0 flex-1 place-items-center pb-[var(--bp-hint-h)]">
          <BpsEmptyState
            icon={<CalendarDays size={28} strokeWidth={1.8} aria-hidden />}
            title={t("Nothing on this day")}
            description={emptyBody}
            action={
              <BpsButton autofocus onSelect={onClose}>
                {t("Back to the calendar")}
              </BpsButton>
            }
          />
        </div>
      ) : empty ? (
        <div className="min-h-0 flex-1 pb-[var(--bp-hint-h)]">
          <BpPageMessage
            title={t("Nothing on this day")}
            body={emptyBody}
            action={t("Back to the calendar")}
            onAction={onClose}
          />
        </div>
      ) : (
        <div
          data-bp-scroll-y
          className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[var(--bp-hint-h)] pt-[clamp(14px,2vh,26px)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="flex flex-col gap-[clamp(10px,1.4vh,18px)]">
            {entries.map((entry, i) => (
              <BpDayRow key={entry.id} index={i} entry={entry} today={today} onSelect={onSelect} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
