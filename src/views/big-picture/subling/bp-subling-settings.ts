import type { Settings } from "@/lib/settings/types";
import {
  SUBLING_LANGUAGES,
  hasReadings,
  sameSublingLanguage,
  sublingLanguageName,
  sublingTvOf,
} from "@/lib/subling/tv/config";
import type { BpControl, BpOption, BpT } from "../bp-settings-catalog";

type Options = Extract<BpControl, { kind: "options" }>;

function toggle(t: BpT, id: string, label: string, on: boolean): Options {
  return {
    kind: "options",
    id: `subling:${id}`,
    label,
    value: on ? "on" : "off",
    options: [
      { value: "on", label: t("On") },
      { value: "off", label: t("Off") },
    ],
  };
}

/** Everything Subling can be told, for Settings and for the player's Subtitles panel. */
export function bpSublingOptions(s: Settings, t: BpT): Options[] {
  const cfg = sublingTvOf(s);
  const on = toggle(t, "on", t("Learn from subtitles"), cfg.on);
  if (!cfg.on) return [on];
  const language = (code: string): BpOption => ({
    value: code,
    label: sublingLanguageName(code, s.uiLanguage),
  });
  return [
    on,
    {
      kind: "options",
      id: "subling:learning",
      label: t("Language to learn"),
      value: cfg.learning,
      options: SUBLING_LANGUAGES.map(language),
    },
    {
      kind: "options",
      id: "subling:native",
      label: t("My language"),
      value: cfg.native,
      options: SUBLING_LANGUAGES.filter((c) => !sameSublingLanguage(c, cfg.learning)).map(language),
    },
    {
      kind: "options",
      id: "subling:size",
      label: t("Text size"),
      value: cfg.size,
      options: [
        { value: "small", label: t("Small") },
        { value: "medium", label: t("Medium") },
        { value: "large", label: t("Large") },
        { value: "huge", label: t("Very large") },
      ],
    },
    toggle(t, "translation", t("Translation under the line"), cfg.translation),
    {
      kind: "options",
      id: "subling:meanings",
      label: t("Meaning under each word"),
      value: cfg.meanings,
      options: [
        { value: "none", label: t("Off") },
        { value: "unknown", label: t("Words I don't know") },
        { value: "all", label: t("Every word") },
      ],
    },
    ...(hasReadings(cfg.learning)
      ? [
          toggle(
            t,
            "readings",
            cfg.learning === "ja" ? t("Kana over the words") : t("Pinyin over the words"),
            cfg.readings,
          ),
        ]
      : []),
    toggle(t, "underlines", t("Underline new words"), cfg.underlines),
  ];
}

export function bpSublingControls(s: Settings, t: BpT): BpControl[] {
  const options = bpSublingOptions(s, t);
  if (options.length === 1) return options;
  return [
    ...options,
    {
      kind: "push",
      id: "sublingWords",
      label: t("My words and cards"),
      detail: t("Review cards, words you looked up and lines you kept"),
      pane: "subling-words",
    },
    {
      kind: "push",
      id: "sublingSync",
      label: t("Sync"),
      detail: t("Through your own GitHub account"),
      pane: "subling-sync",
    },
  ];
}

export function bpSublingSummary(s: Settings, t: BpT): string {
  const cfg = sublingTvOf(s);
  return cfg.on ? sublingLanguageName(cfg.learning, s.uiLanguage) : t("Off");
}
