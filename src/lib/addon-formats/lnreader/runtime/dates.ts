// A small stand-in for the `dayjs` package: the calls plugins make on it, English names only.

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );
const DAYS = "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
const LONG: Record<string, string> = {
  LTS: "h:mm:ss A",
  LT: "h:mm A",
  LLLL: "dddd, MMMM D, YYYY h:mm A",
  LLL: "MMMM D, YYYY h:mm A",
  LL: "MMMM D, YYYY",
  L: "MM/DD/YYYY",
};
const LENGTHS: Record<string, number> = {
  week: 604_800_000,
  hour: 3_600_000,
  minute: 60_000,
  second: 1_000,
  millisecond: 1,
};
const SHORT: Record<string, string> = {
  y: "year",
  Q: "quarter",
  M: "month",
  w: "week",
  d: "day",
  D: "date",
  h: "hour",
  m: "minute",
  s: "second",
  ms: "millisecond",
};

type Input = string | number | Date | Day | null | undefined;

const unitOf = (unit?: string) =>
  SHORT[unit ?? ""] ??
  String(unit ?? "millisecond")
    .toLowerCase()
    .replace(/s$/, "");

function parse(input: Input): Date {
  if (input === undefined) return new Date();
  if (input === null) return new Date(Number.NaN);
  if (input instanceof Day) return input.toDate();
  if (input instanceof Date) return new Date(input.getTime());
  if (typeof input === "string" && !/z$/i.test(input)) {
    // A date with no zone is local time, which `new Date` only agrees with when it has a clock.
    const m =
      /^(\d{4})[-/]?(\d{1,2})?[-/]?(\d{1,2})?(?:[T\s]+(\d{1,2}):?(\d{1,2})?:?(\d{1,2})?(?:[.:](\d+))?)?$/i.exec(
        input.trim(),
      );
    if (m)
      return new Date(
        Number(m[1]),
        Number(m[2] ?? 1) - 1,
        Number(m[3] ?? 1),
        Number(m[4] ?? 0),
        Number(m[5] ?? 0),
        Number(m[6] ?? 0),
        Number((m[7] ?? "0").slice(0, 3).padEnd(3, "0")),
      );
  }
  return new Date(input);
}

export class Day {
  private readonly at: Date;

  constructor(input?: Input) {
    this.at = parse(input);
  }

  isValid = () => !Number.isNaN(this.at.getTime());
  toDate = () => new Date(this.at.getTime());
  valueOf = () => this.at.getTime();
  unix = () => Math.floor(this.at.getTime() / 1000);
  toISOString = () => this.at.toISOString();
  toJSON = () => (this.isValid() ? this.at.toISOString() : null);
  toString = () => this.at.toUTCString();
  clone = () => new Day(this.at);
  locale = () => this;
  local = () => this;

  get(unit: string): number {
    const d = this.at;
    switch (unitOf(unit)) {
      case "year":
        return d.getFullYear();
      case "month":
        return d.getMonth();
      case "date":
        return d.getDate();
      case "day":
        return d.getDay();
      case "hour":
        return d.getHours();
      case "minute":
        return d.getMinutes();
      case "second":
        return d.getSeconds();
      default:
        return d.getMilliseconds();
    }
  }

  set(unit: string, value: number): Day {
    const d = this.toDate();
    const n = Number(value);
    const name = unitOf(unit);
    if (name === "year" || name === "month") {
      // The 31st becomes the month's last day instead of running over into the next one.
      const day = d.getDate();
      d.setDate(1);
      if (name === "year") d.setFullYear(n);
      else d.setMonth(n);
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    } else if (name === "date") d.setDate(n);
    else if (name === "day") d.setDate(d.getDate() + n - d.getDay());
    else if (name === "hour") d.setHours(n);
    else if (name === "minute") d.setMinutes(n);
    else if (name === "second") d.setSeconds(n);
    else d.setMilliseconds(n);
    return new Day(d);
  }

  add(amount: number, unit?: string): Day {
    const n = Number(amount);
    const name = unitOf(unit);
    if (name === "year" || name === "month") return this.set(name, this.get(name) + n);
    if (name === "quarter") return this.set("month", this.get("month") + n * 3);
    if (name === "day" || name === "date") return this.set("date", this.get("date") + n);
    return new Day(this.at.getTime() + n * (LENGTHS[name] ?? 1));
  }

  subtract = (amount: number, unit?: string) => this.add(-Number(amount), unit);

  startOf(unit: string): Day {
    const name = unitOf(unit);
    const order = ["year", "month", "date", "hour", "minute", "second", "millisecond"];
    if (name === "week") return this.subtract(this.get("day"), "day").startOf("day");
    let out: Day = this.clone();
    const from = order.indexOf(name === "day" ? "date" : name);
    for (const smaller of from < 0 ? [] : order.slice(from + 1))
      out = out.set(smaller, smaller === "date" ? 1 : 0);
    return out;
  }

  endOf = (unit: string) => this.startOf(unit).add(1, unit).subtract(1, "ms");

  diff(other: Input, unit?: string, exact = false): number {
    const that = new Day(other);
    const name = unitOf(unit);
    const ms = this.valueOf() - that.valueOf();
    const months =
      this.get("year") * 12 + this.get("month") - that.get("year") * 12 - that.get("month");
    const n =
      name === "month"
        ? months
        : name === "year"
          ? months / 12
          : ms / (name === "day" ? 86_400_000 : (LENGTHS[name] ?? 1));
    return exact ? n : Math.trunc(n) + 0;
  }

  isBefore = (other: Input) => this.valueOf() < new Day(other).valueOf();
  isAfter = (other: Input) => this.valueOf() > new Day(other).valueOf();
  isSame = (other: Input, unit = "ms") =>
    this.startOf(unit).valueOf() === new Day(other).startOf(unit).valueOf();

  format(pattern = "YYYY-MM-DDTHH:mm:ssZ"): string {
    if (!this.isValid()) return "Invalid Date";
    const d = this.at;
    const two = (n: number) => String(n).padStart(2, "0");
    const hour = d.getHours() % 12 || 12;
    const away = -d.getTimezoneOffset();
    const zone = (gap: string) =>
      `${away < 0 ? "-" : "+"}${two(Math.floor(Math.abs(away) / 60))}${gap}${two(Math.abs(away) % 60)}`;
    const parts: Record<string, string | number> = {
      YYYY: String(d.getFullYear()).padStart(4, "0"),
      YY: two(d.getFullYear() % 100),
      MMMM: MONTHS[d.getMonth()]!,
      MMM: MONTHS[d.getMonth()]!.slice(0, 3),
      MM: two(d.getMonth() + 1),
      M: d.getMonth() + 1,
      DD: two(d.getDate()),
      D: d.getDate(),
      dddd: DAYS[d.getDay()]!,
      ddd: DAYS[d.getDay()]!.slice(0, 3),
      dd: DAYS[d.getDay()]!.slice(0, 2),
      d: d.getDay(),
      HH: two(d.getHours()),
      H: d.getHours(),
      hh: two(hour),
      h: hour,
      mm: two(d.getMinutes()),
      m: d.getMinutes(),
      ss: two(d.getSeconds()),
      s: d.getSeconds(),
      SSS: String(d.getMilliseconds()).padStart(3, "0"),
      A: d.getHours() < 12 ? "AM" : "PM",
      a: d.getHours() < 12 ? "am" : "pm",
      ZZ: zone(""),
      Z: zone(":"),
    };
    return pattern
      .replace(/(\[[^\]]*\])|LTS|LT|L{1,4}/g, (word, kept) => kept ?? LONG[word] ?? word)
      .replace(
        /\[([^\]]*)\]|Y{4}|YY|M{1,4}|D{1,2}|d{1,4}|H{1,2}|h{1,2}|m{1,2}|s{1,2}|SSS|ZZ|Z|A|a/g,
        (word, kept) => kept ?? String(parts[word] ?? word),
      );
  }
}

for (const name of ["year", "month", "date", "day", "hour", "minute", "second", "millisecond"])
  Object.defineProperty(Day.prototype, name, {
    value(this: Day, value?: number) {
      return value === undefined ? this.get(name) : this.set(name, value);
    },
  });

export function dayjs(input?: Input): Day {
  return new Day(input);
}
dayjs.extend = () => dayjs;
dayjs.locale = () => "en";
dayjs.utc = dayjs;
dayjs.unix = (seconds: number) => new Day(seconds * 1000);
dayjs.isDayjs = (value: unknown) => value instanceof Day;
