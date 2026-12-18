import { useMemo, useState } from "react";
import { useT } from "@/lib/i18n";
import { clearYearLog, computeYearReview, useYearLog, yearsWithData } from "@/lib/year-in-review";
import { Section } from "./shared";
import { SRow } from "./ui";

const hoursText = (ms: number) => {
  const hours = ms / 3_600_000;
  return hours >= 10 ? `${Math.round(hours)} h` : `${hours.toFixed(1)} h`;
};

/** Hours watched, top shows and busiest days, worked out from this computer's own playback log. */
export function YearInReviewSection() {
  const t = useT();
  const log = useYearLog();
  const years = useMemo(() => yearsWithData(log), [log]);
  const [picked, setPicked] = useState<number | null>(null);
  const year = picked && years.includes(picked) ? picked : (years[0] ?? new Date().getFullYear());
  const review = useMemo(() => computeYearReview(log, year), [log, year]);
  const names = new Intl.DateTimeFormat(undefined, { month: "long" });
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "long" });
  return (
    <Section
      title={t("Year in review")}
      subtitle={t("Counted only on this computer from what you play in Harbor. Nothing is uploaded.")}
    >
      {review.totalMs <= 0 ? (
        <SRow
          title={t("Nothing counted yet")}
          description={t("Watch something and it will show up here. Harbor starts counting from now.")}
        />
      ) : (
        <>
          {years.length > 1 && (
            <div className="flex flex-wrap gap-2 px-1 pb-2" role="group" aria-label={t("Year")}>
              {years.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === year}
                  onClick={() => setPicked(value)}
                  className={`rounded-full px-3 py-1 text-[13px] ${value === year ? "bg-accent text-black" : "bg-white/10 text-ink"}`}
                >
                  {value}
                </button>
              ))}
            </div>
          )}
          <SRow
            title={t("{hours} hours watched in {year}", { hours: review.hours, year })}
            description={t("{days} days with something playing, {titles} different titles.", {
              days: review.daysWatched,
              titles: review.titles,
            })}
          />
          <SRow
            title={t("Movies and series")}
            description={`${t("Movies")}: ${hoursText(review.movieMs)} · ${t("Series")}: ${hoursText(review.seriesMs)}`}
          />
          {review.top.map((row, index) => (
            <SRow key={row.id} title={`${index + 1}. ${row.name}`} description={hoursText(row.ms)} />
          ))}
          {review.busiestMonth && (
            <SRow
              title={t("Busiest month")}
              description={`${names.format(new Date(2000, review.busiestMonth.month, 1))} · ${hoursText(review.busiestMonth.ms)}`}
            />
          )}
          {review.busiestWeekday && (
            <SRow
              title={t("Favourite day of the week")}
              description={weekday.format(new Date(2023, 0, 1 + review.busiestWeekday.weekday))}
            />
          )}
          {review.busiestDay && (
            <SRow
              title={t("Longest single day")}
              description={`${review.busiestDay.day} · ${hoursText(review.busiestDay.ms)}`}
            />
          )}
          <SRow
            title={t("Longest streak")}
            description={t("{days} days in a row", { days: review.longestStreak })}
          />
          <SRow
            title={t("Clear the counted history")}
            description={t("Removes only this log. Your library and watched marks stay.")}
            onClick={clearYearLog}
          />
        </>
      )}
    </Section>
  );
}
