import { useMemo } from "react";
import { useT, useUiLanguage } from "@/lib/i18n";
import { countReadMangaChapters, useMangaProgressList } from "@/lib/manga-progress";
import { lastDays, readingDays, readingStreak } from "@/lib/manga/reading-stats";
import { useProfiles } from "@/lib/profiles";

const DAYS = 14;

/** What was read so far, and how much on each of the last two weeks' days. */
export function MangaReadingStats() {
  const t = useT();
  const language = useUiLanguage();
  const { activeId } = useProfiles();
  const pid = activeId ?? "default";
  const progress = useMangaProgressList();
  const { chapters, streak, week } = useMemo(() => {
    const days = readingDays(pid);
    return {
      chapters: countReadMangaChapters(pid),
      streak: readingStreak(days),
      week: lastDays(days, DAYS),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid, progress]);
  const titles = progress.filter((entry) => entry.chapterId).length;
  if (chapters === 0 && titles === 0) return null;
  const most = Math.max(1, ...week.map((day) => day.chapters));
  const dayName = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-[22px] font-medium tracking-tight text-ink">{t("Your reading")}</h2>
      <div className="flex flex-wrap items-stretch gap-x-12 gap-y-6 rounded-2xl border border-edge-soft bg-elevated/40 px-7 py-6">
        <dl className="flex items-center gap-10">
          <Figure value={chapters} label={t("Chapters read")} />
          <Figure value={titles} label={t("Titles")} />
          <Figure value={streak} label={t("Days in a row")} />
        </dl>
        <figure className="ms-auto flex min-w-[320px] max-w-[560px] flex-1 flex-col gap-2">
          <figcaption className="sr-only">
            {t("Chapters finished on each of the last {n} days", { n: DAYS })}
          </figcaption>
          <ol className="flex h-[92px] items-end gap-1.5 border-b border-edge-soft">
            {week.map(({ date, chapters: count }) => {
              const label =
                count === 1
                  ? t("{date}: 1 chapter", { date: dayName.format(date) })
                  : t("{date}: {n} chapters", { date: dayName.format(date), n: count });
              return (
                <li
                  key={date.getTime()}
                  title={label}
                  aria-label={label}
                  className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
                >
                  <span
                    aria-hidden
                    className={`text-[11px] font-semibold tabular-nums text-ink-muted ${
                      count === most && count > 0 ? "" : "opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    {count}
                  </span>
                  <span
                    aria-hidden
                    className={`w-full max-w-[22px] rounded-t-[4px] ${
                      count > 0 ? "bg-accent" : "bg-edge-soft"
                    }`}
                    style={{ height: count > 0 ? Math.max(6, (count / most) * 68) : 2 }}
                  />
                </li>
              );
            })}
          </ol>
          <div
            aria-hidden
            className="flex justify-between text-[11.5px] tabular-nums text-ink-subtle"
          >
            <span>{dayName.format(week[0].date)}</span>
            <span>{t("Today")}</span>
          </div>
        </figure>
      </div>
    </section>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col-reverse gap-0.5">
      <dt className="text-[12.5px] text-ink-muted">{label}</dt>
      <dd className="text-[30px] font-semibold leading-none tabular-nums tracking-tight text-ink">
        {value}
      </dd>
    </div>
  );
}
