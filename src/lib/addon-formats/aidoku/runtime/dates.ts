// Dates as Swift's DateFormatter reads them: a pattern of letters, a locale and a time zone.

type Parts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  ms: number;
  afternoon?: boolean;
  offset?: number;
};

const ENGLISH =
  "january february march april may june july august september october november december".split(
    " ",
  );
const monthNames = new Map<string, string[][]>();

const plain = (s: string) => s.toLowerCase().replace(/\./g, "");

function months(locale: string): string[][] {
  const tag = locale.replace(/_/g, "-");
  let names = monthNames.get(tag);
  if (names) return names;
  names = ENGLISH.map((m) => [m, m.slice(0, 3), m === "september" ? "sept" : m]);
  if (tag && !/^en/i.test(tag)) {
    try {
      for (let m = 0; m < 12; m++) {
        const at = new Date(Date.UTC(2021, m, 15));
        for (const month of ["long", "short"] as const) {
          const alone = new Intl.DateTimeFormat(tag, { month, timeZone: "UTC" });
          const inDate = new Intl.DateTimeFormat(tag, { month, day: "numeric", timeZone: "UTC" });
          const part = inDate.formatToParts(at).find((p) => p.type === "month")?.value;
          names[m]!.unshift(plain(alone.format(at)), ...(part ? [plain(part)] : []));
        }
      }
    } catch {
      // A locale this engine does not know still reads English names and numbers.
    }
  }
  monthNames.set(tag, names);
  return names;
}

const ZONES: Record<string, number> = {
  UTC: 0,
  GMT: 0,
  Z: 0,
  EST: -300,
  EDT: -240,
  CST: -360,
  CDT: -300,
  MST: -420,
  MDT: -360,
  PST: -480,
  PDT: -420,
  CET: 60,
  CEST: 120,
  JST: 540,
  KST: 540,
};

/** Minutes the named place is ahead of UTC at that moment. */
function zoneOffset(zone: string, at: number): number {
  if (zone === "current") return -new Date(at).getTimezoneOffset();
  if (zone === "" || zone in ZONES) return ZONES[zone] ?? 0;
  const fixed = /^(?:GMT|UTC)?([+-])(\d{1,2}):?(\d{2})?$/.exec(zone);
  if (fixed) return (fixed[1] === "-" ? -1 : 1) * (Number(fixed[2]) * 60 + Number(fixed[3] ?? 0));
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    }).formatToParts(new Date(at));
    const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const there = Date.UTC(
      n("year"),
      n("month") - 1,
      n("day"),
      n("hour"),
      n("minute"),
      n("second"),
    );
    return Math.round((there - at) / 60_000);
  } catch {
    return 0;
  }
}

function tokens(format: string): string[] {
  return format.match(/'(?:[^']|'')*'|([A-Za-z])\1*|[^A-Za-z']+/g) ?? [];
}

/** Seconds since 1970, or null when the text does not fit the pattern. */
export function parseDate(
  input: string,
  format: string,
  locale: string,
  zone: string,
): number | null {
  const at: Parts = { year: 2000, month: 1, day: 1, hour: 0, minute: 0, second: 0, ms: 0 };
  let rest = input.trim();
  const take = (re: RegExp): string | null => {
    const m = re.exec(rest);
    if (!m) return null;
    rest = rest.slice(m[0].length);
    return m[0];
  };
  for (const token of tokens(format.trim())) {
    const c = token[0]!;
    if (!/[A-Za-z]/.test(c)) {
      const wanted = c === "'" ? token.slice(1, -1).replace(/''/g, "'") || "'" : token;
      for (const ch of wanted) {
        if (/\s/.test(ch)) rest = rest.replace(/^\s+/, "");
        else if (rest[0]?.toLowerCase() === ch.toLowerCase()) rest = rest.slice(1);
        else return null;
      }
      continue;
    }
    const digits = (max: number) => {
      // Two fields with nothing between them ("yyyyMMdd") only take their own width.
      const n = take(new RegExp(`^\\s*\\d{1,${max}}`));
      return n === null ? null : Number(n);
    };
    let n: number | null = 0;
    if (c === "y" || c === "u" || c === "Y") {
      const year =
        take(token.length === 2 ? /^\s*\d{2}(?!\d{2}\b)/ : /^\s*\d{1,4}/) ?? take(/^\s*\d{4}/);
      n = year === null ? null : Number(year);
      if (n !== null) at.year = token.length === 2 && n < 100 ? n + (n < 50 ? 2000 : 1900) : n;
    } else if ((c === "M" || c === "L") && token.length <= 2) {
      n = digits(2);
      if (n !== null) at.month = n;
    } else if (c === "M" || c === "L") {
      const word = plain(rest.trimStart());
      let best = 0;
      months(locale).forEach((names, i) => {
        for (const name of names)
          if (name.length > best && word.startsWith(name)) {
            best = name.length;
            at.month = i + 1;
          }
      });
      if (!best) return null;
      take(/^\s+/);
      for (let seen = 0; seen < best; rest = rest.slice(1)) if (rest[0] !== ".") seen++;
      if (rest[0] === "." && !format.includes(".")) rest = rest.slice(1);
    } else if (c === "d") {
      n = digits(2);
      if (n !== null) at.day = n;
    } else if (c === "H" || c === "h" || c === "k" || c === "K") {
      n = digits(2);
      if (n !== null) at.hour = n;
    } else if (c === "m") {
      n = digits(2);
      if (n !== null) at.minute = n;
    } else if (c === "s") {
      n = digits(2);
      if (n !== null) at.second = n;
    } else if (c === "S") {
      const f = take(/^\d+/);
      n = f === null ? null : 0;
      if (f !== null) at.ms = Math.round(Number(`0.${f}`) * 1000);
    } else if (c === "a") {
      const half = take(/^\s*([ap])\.?\s*m\.?/i);
      if (half === null) return null;
      at.afternoon = /p/i.test(half);
    } else if (c === "E" || c === "e" || c === "c") {
      if (take(/^\s*[^\s,\d]+/) === null) return null;
    } else if (c === "z" || c === "Z" || c === "X" || c === "x") {
      const z = take(/^\s*(?:(?:GMT|UTC)?[+-]\d{1,2}:?(?:\d{2})?|[A-Z][A-Za-z]{0,4})/)?.trim();
      if (!z) return null;
      if (/^[+-]|^(?:GMT|UTC)[+-]/.test(z) || z in ZONES) at.offset = zoneOffset(z, 0);
      else return null;
    } else if (c === "G") {
      take(/^\s*[A-Za-z]+/);
    } else return null;
    if (n === null) return null;
  }
  if (rest.trim()) return null;
  if (at.afternoon !== undefined) at.hour = (at.hour % 12) + (at.afternoon ? 12 : 0);
  if (at.month < 1 || at.month > 12 || at.day < 1 || at.day > 31 || at.hour > 24) return null;
  if (at.minute > 59 || at.second > 60) return null;
  const utc = Date.UTC(at.year, at.month - 1, at.day, at.hour, at.minute, at.second, at.ms);
  if (new Date(Date.UTC(at.year, at.month - 1, at.day)).getUTCDate() !== at.day) return null;
  const offset = at.offset ?? zoneOffset(zone, utc - zoneOffset(zone, utc) * 60_000);
  return (utc - offset * 60_000) / 1000;
}
