import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { useT, useUiLanguage } from "@/lib/i18n";
import type { SportsGame } from "@/lib/sports/espn";
import {
  calendarDates,
  calendarEvent,
  calendarEvents,
  calendarGame,
  calendarState,
  countryFlag,
  countryName,
  onIce,
  type CalendarEvent,
} from "@/lib/sports/calendar-sports";
import {
  fetchSkatingMedals,
  SKATING_PAGE_URL,
  type SkatingPodium,
} from "@/lib/sports/skating-medals";
import { useView } from "@/lib/view";
import { openUrl } from "@/lib/window";
import "./calendar-event.css";

/** An event of a sport followed by its calendar: when, where, which races, the medals and the season. */
export function CalendarEventDetails({ game }: { game: SportsGame }) {
  const t = useT();
  const locale = useUiLanguage();
  const { openMatchDetail } = useView();
  const event = calendarEvent(game.id);
  if (!event) return null;
  const today = new Date().toLocaleDateString("en-CA");
  const states = { upcoming: t("Upcoming"), now: t("On now"), over: t("Finished") };
  const season = calendarEvents(event.discipline);
  const ice = onIce(event.discipline);
  return (
    <>
      <section className="sh-calendar-event">
        <h3>
          <span aria-hidden="true">{countryFlag(event.country)}</span>
          {event.name}
        </h3>
        <dl>
          <div>
            <dt>{t("Date")}</dt>
            <dd>{calendarDates(event, locale, true)}</dd>
          </div>
          <div>
            <dt>{t("Location")}</dt>
            <dd>
              {event.city}, {countryName(event.country, locale)}
            </dd>
          </div>
          <div>
            <dt>{t("Status")}</dt>
            <dd>{states[calendarState(event, today)]}</dd>
          </div>
          {event.races && (
            <div>
              <dt>{t("Races")}</dt>
              <dd>{event.races}</dd>
            </div>
          )}
        </dl>
      </section>
      {event.discipline === "figure" && today >= event.start && <Medals event={event} />}
      <section className="sh-calendar-season">
        <h3>{t("This season")}</h3>
        <ol>
          {season.map((item) => (
            <li key={item.id} data-over={calendarState(item, today) === "over" || undefined}>
              <button
                type="button"
                aria-current={item.id === event.id || undefined}
                onClick={() => {
                  const next = calendarGame(item, today);
                  openMatchDetail(next, [next]);
                }}
              >
                <time dateTime={item.start}>{calendarDates(item, locale)}</time>
                <span aria-hidden="true">{countryFlag(item.country)}</span>
                <span>
                  <strong>{item.name}</strong>
                  <small>{[item.city, item.races].filter(Boolean).join(" · ")}</small>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <p className="sh-muted">
          {ice
            ? t("Dates from the ISU's 2026/27 event calendars.")
            : t(
                "Dates from the FIS and IBU 2026/27 calendars; races called off for weather are left out, and more can be.",
              )}
        </p>
      </section>
    </>
  );
}

function Medals({ event }: { event: CalendarEvent }) {
  const t = useT();
  const [podiums, setPodiums] = useState<Map<string, SkatingPodium[]> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetchSkatingMedals(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setPodiums(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);
  const list = podiums?.get(event.id) ?? [];
  const names: Record<string, string> = {
    Men: t("Men"),
    Women: t("Women"),
    Pairs: t("Pairs"),
    "Ice dance": t("Ice dance"),
  };
  return (
    <section className="sh-calendar-medals">
      <h3>{t("Medals")}</h3>
      {list.length ? (
        <div>
          {list.map((podium) => (
            <div key={podium.category}>
              <h4>{names[podium.category]}</h4>
              <ol>
                {podium.places.map((place, index) => (
                  <li key={place.name}>
                    <i data-place={index + 1}>{index + 1}</i>
                    <strong>{place.name}</strong>
                    <small>{place.nation}</small>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      ) : (
        <p className="sh-muted" role="status">
          {failed
            ? t("Medals could not be loaded.")
            : podiums
              ? t("No medals have been listed yet.")
              : t("Loading…")}
        </p>
      )}
      <button className="sh-text-button" onClick={() => openUrl(SKATING_PAGE_URL)}>
        {t("Results from Wikipedia (CC BY-SA)")}
        <ExternalLink size={13} />
      </button>
    </section>
  );
}
