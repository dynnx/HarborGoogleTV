const DAY_MS = 86_400_000;

function formatter(lang: string): Intl.RelativeTimeFormat {
  try {
    return new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  } catch {
    return new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  }
}

function capitalize(text: string, lang: string): string {
  return text ? text[0].toLocaleUpperCase(lang) + text.slice(1) : text;
}

function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole calendar days from today to `ms`: 0 today, -1 yesterday, 4 in four days. */
export function calendarDaysFromToday(ms: number, now = Date.now()): number {
  return Math.round((startOfDay(ms) - startOfDay(now)) / DAY_MS);
}

/** "Today", "Yesterday", "2 days ago", "In 4 days", in the interface language. */
export function relativeDay(ms: number, lang: string, now = Date.now()): string {
  return capitalize(formatter(lang).format(calendarDaysFromToday(ms, now), "day"), lang);
}

/** "2 minutes ago", "3 hours ago", "yesterday", in the interface language. */
export function relativeAgo(ms: number, lang: string, now = Date.now()): string {
  const rtf = formatter(lang);
  const sec = Math.round((ms - now) / 1000);
  if (Math.abs(sec) < 60) return rtf.format(0, "second");
  const min = Math.round(sec / 60);
  if (Math.abs(min) < 60) return rtf.format(min, "minute");
  const hours = Math.round(min / 60);
  if (Math.abs(hours) < 24) return rtf.format(hours, "hour");
  return rtf.format(calendarDaysFromToday(ms, now), "day");
}
