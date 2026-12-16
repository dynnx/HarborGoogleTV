/** Local calendar dates: 1 December to 6 January, so the snow outlasts New Year. */
export function isFestiveSeason(date = new Date()): boolean {
  return date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() <= 6);
}

export type FestiveMoment =
  | { kind: "countdown"; days: number }
  | { kind: "eve" | "christmas" | "holidays" | "new-year" };

/** Where the season has got to; null outside it. */
export function festiveMoment(date = new Date()): FestiveMoment | null {
  if (!isFestiveSeason(date)) return null;
  if (date.getMonth() === 0) return { kind: "new-year" };
  const day = date.getDate();
  if (day < 24) return { kind: "countdown", days: 25 - day };
  if (day === 24) return { kind: "eve" };
  return { kind: day === 25 ? "christmas" : "holidays" };
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;

export function festiveGreeting(t: Translate, date = new Date()): string | undefined {
  const moment = festiveMoment(date);
  switch (moment?.kind) {
    case "countdown":
      return t("{n} days until Christmas", { n: moment.days });
    case "eve":
      return t("It's Christmas Eve");
    case "christmas":
      return t("Merry Christmas");
    case "holidays":
      return t("Happy holidays");
    case "new-year":
      return t("Happy New Year");
  }
}

/** Deep pine, snow-white text, gold edges and a cranberry accent, laid over the viewer's theme. */
export const FESTIVE_COLORS: Record<string, string> = {
  "--color-canvas": "oklch(0.17 0.028 165)",
  "--color-surface": "oklch(0.21 0.032 165)",
  "--color-elevated": "oklch(0.255 0.036 165)",
  "--color-raised": "oklch(0.30 0.04 165)",
  "--color-ink": "oklch(0.97 0.012 90)",
  "--color-ink-muted": "oklch(0.79 0.022 120)",
  "--color-ink-subtle": "oklch(0.70 0.024 130)",
  "--color-edge": "oklch(0.62 0.09 85 / 0.40)",
  "--color-edge-soft": "oklch(0.62 0.09 85 / 0.18)",
  "--color-accent": "oklch(0.62 0.21 27)",
  "--color-accent-soft": "oklch(0.62 0.21 27 / 0.18)",
  "--color-danger": "oklch(0.55 0.18 25)",
};
