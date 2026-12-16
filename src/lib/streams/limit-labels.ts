import type { QualityLimit, SeasonPackChoice } from "./limits";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

export function qualityLimitLabel(t: Translate, value: QualityLimit): string {
  return value === "any" ? t("Any") : value;
}

export function seasonPackLabel(t: Translate, value: SeasonPackChoice): string {
  if (value === "allow") return t("Always show");
  if (value === "episodes") return t("Single episodes first");
  if (value === "hide") return t("Hide");
  return t("Let the safety filter decide");
}

export function sizeLimitLabel(t: Translate, gb: number): string {
  return gb > 0 ? t("{n} GB", { n: gb }) : t("No limit");
}
