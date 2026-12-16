import { CALENDAR_ROWS, type CalendarDiscipline, type CalendarRow } from "./calendar-sports-data";
import type { LeagueDef, SportsGame } from "./espn-types";

// Sports followed by their calendar rather than by scores: each event has its days and its place.

export const CALENDAR_SOURCE = "sports-calendar";
const PATH = "calendar:";

export type CalendarEvent = {
  id: string;
  discipline: CalendarDiscipline;
  start: string;
  end: string;
  name: string;
  city: string;
  /** ISO 3166 alpha-2. */
  country: string;
  races: string;
  junior: boolean;
};

const league = (key: string, label: string, discipline: CalendarDiscipline): LeagueDef => ({
  key,
  label,
  labelEn: label,
  tag: label,
  path: `${PATH}${discipline}`,
  logo: "",
  group: "winter",
});
export const CALENDAR_LEAGUES: LeagueDef[] = [
  league("FIGURE_SKATING", "Figure skating", "figure"),
  league("SPEED_SKATING", "Speed skating", "speed"),
  league("SHORT_TRACK", "Short track", "shortTrack"),
  league("SNOWBOARD", "Snowboard", "snowboard"),
  league("ALPINE_CALENDAR", "Alpine skiing calendar", "alpine"),
  league("BIATHLON_CALENDAR", "Biathlon calendar", "biathlon"),
];

export function calendarDiscipline(def?: Pick<LeagueDef, "path">): CalendarDiscipline | undefined {
  return def?.path.startsWith(PATH)
    ? (def.path.slice(PATH.length) as CalendarDiscipline)
    : undefined;
}

const ICE: ReadonlySet<CalendarDiscipline> = new Set(["figure", "speed", "shortTrack"]);
export const onIce = (discipline?: CalendarDiscipline) => !!discipline && ICE.has(discipline);

/** The icon for a league without a badge: a skate for the ice sports, else its group's. */
export const leagueSportIcon = (def?: Pick<LeagueDef, "path" | "group">): string | undefined =>
  onIce(calendarDiscipline(def)) ? "skating" : def?.group;

const toEvent = (discipline: CalendarDiscipline, row: CalendarRow): CalendarEvent => {
  const [start, end, name, city, country, races = "", junior = false] = row;
  return {
    id: [discipline, junior ? "junior" : "senior", start, city].join("|"),
    discipline,
    start,
    end,
    name,
    city,
    country,
    races,
    junior,
  };
};

export const calendarEvents = (discipline: CalendarDiscipline): CalendarEvent[] =>
  CALENDAR_ROWS[discipline].map((row) => toEvent(discipline, row));

export const calendarEvent = (id: string): CalendarEvent | undefined => {
  const discipline = id.split("|")[0] as CalendarDiscipline;
  return discipline in CALENDAR_ROWS
    ? calendarEvents(discipline).find((event) => event.id === id)
    : undefined;
};

export function countryName(country: string, locale = "en"): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(country) ?? country;
  } catch {
    return country;
  }
}

export const countryFlag = (country: string): string =>
  country.replace(/[A-Z]/g, (letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)));

/** "Feb 9 – 14, 2027" in the reader's own order. Days are the host city's. */
export function calendarDates(
  event: Pick<CalendarEvent, "start" | "end">,
  locale: string,
  year = false,
): string {
  const format = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
  return format.formatRange(noon(event.start), noon(event.end));
}
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

export type CalendarState = "upcoming" | "now" | "over";
/** `day` is YYYY-MM-DD. */
export const calendarState = (event: CalendarEvent, day: string): CalendarState =>
  day < event.start ? "upcoming" : day > event.end ? "over" : "now";

/** A calendar is not a live score service: an event under way stays scheduled until it is over. */
function toGame(event: CalendarEvent, def: LeagueDef, today: string): SportsGame {
  const over = calendarState(event, today) === "over";
  const place = `${event.city}, ${countryName(event.country)}`;
  const side = { id: "", name: "", abbr: "", logo: "", score: "", winner: false };
  return {
    id: event.id,
    source: CALENDAR_SOURCE,
    league: def.tag,
    state: over ? "post" : "pre",
    detail: "",
    startMs: noon(event.start).getTime(),
    dateOnly: event.start,
    home: { ...side, name: event.name },
    away: { ...side },
    context: {
      id: event.id,
      name: event.name,
      round: event.races,
      draw: "",
      venue: place,
      major: /championships|final/i.test(event.name),
    },
  };
}

export function calendarGame(event: CalendarEvent, today: string): SportsGame {
  return toGame(
    event,
    CALENDAR_LEAGUES.find((def) => calendarDiscipline(def) === event.discipline)!,
    today,
  );
}

const UPCOMING_DAYS = 60;
const UPCOMING_COUNT = 6;
const dashed = (stamp: string) => `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;

/** The events on one day, or the next few. `stamp` and `today` are YYYYMMDD. */
export function calendarSlice(
  def: LeagueDef,
  stamp: string,
  mode: string | undefined,
  today: string,
): SportsGame[] {
  const discipline = calendarDiscipline(def);
  if (!discipline || mode === "live") return [];
  const day = dashed(stamp);
  const events = calendarEvents(discipline);
  const until = new Date(noon(day).getTime() + UPCOMING_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const chosen =
    mode === "upcoming"
      ? events
          .filter((event) => event.start >= day && event.start <= until)
          .slice(0, UPCOMING_COUNT)
      : events.filter((event) => calendarState(event, day) === "now");
  return chosen.map((event) => toGame(event, def, dashed(today)));
}
