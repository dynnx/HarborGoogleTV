import type { TrackInfo } from "@/lib/player/bridge";
import { isImageSubTrack } from "@/lib/player/sub-format";
import { isUndeterminedLang, normalizeLang } from "@/lib/subtitles/language";

/** Subling on the TV. Off until someone turns it on: then, and only then, its engine is loaded. */
export type SublingTv = {
  on: boolean;
  /** Subling's codes: "es", "ja", "zh-CN". */
  learning: string;
  /** "" follows the language of the device. */
  native: string;
  /** The languages were changed here and Subling's own settings (which sync) have not heard yet. */
  changed: boolean;
  size: SublingSize;
  translation: boolean;
  meanings: "none" | "unknown" | "all";
  readings: boolean;
  underlines: boolean;
};
export type SublingSize = "small" | "medium" | "large" | "huge";

export const SUBLING_TV_DEFAULTS: SublingTv = {
  on: false,
  learning: "es",
  native: "",
  changed: false,
  size: "medium",
  translation: true,
  meanings: "none",
  readings: true,
  underlines: true,
};

/** Height of the line, as a share of the screen's. */
export const SUBLING_SIZES: Record<SublingSize, number> = {
  small: 4,
  medium: 5.2,
  large: 6.4,
  huge: 7.8,
};

// The first ones are the most learned, and a remote goes through the list one by one.
const FIRST = "en es fr de it pt ja ko zh-CN zh-TW ru ar hi tr nl sv";
const REST =
  "af sq am hy as az eu be bn bs bg ca ceb yue co hr cs da eo et fil fi fy gl ka el gu ht ha haw he hmn hu is ig id ga jv kn kk km rw ku ky lo la lv lt lb mk mg ms ml mt mi mr mn my ne no ny or ps fa pl pa ro sm gd sr st sn sd si sk sl so su sw tl tg ta tt te th ti tk uk ur ug uz vi cy xh yi yo zu";
export const SUBLING_LANGUAGES = `${FIRST} ${REST}`.split(" ");

const RTL = new Set("ar he fa ur ps sd ug yi ku".split(" "));
export const isRtlLanguage = (code: string) => RTL.has(code);

const READ_WITH_HELP = new Set(["ja", "zh-CN", "zh-TW", "yue"]);
/** Languages whose words get kana or pinyin over them. */
export const hasReadings = (code: string) => READ_WITH_HELP.has(code);

const SPECIAL: Record<string, string> = {
  "zh-CN": "Chinese (Simplified)",
  "zh-TW": "Chinese (Traditional)",
};

const names = new Map<string, string>();
export function sublingLanguageName(code: string, ui = "en"): string {
  const key = `${ui}:${code}`;
  const name = names.get(key) ?? nameOf(code, ui);
  names.set(key, name);
  return name;
}

function nameOf(code: string, ui: string): string {
  if (SPECIAL[code] && ui === "en") return SPECIAL[code];
  try {
    const ask = code === "zh-CN" ? "zh-Hans" : code === "zh-TW" ? "zh-Hant" : code;
    return new Intl.DisplayNames([ui, "en"], { type: "language" }).of(ask) ?? code;
  } catch {
    return SPECIAL[code] ?? code;
  }
}

/** Any spelling of a language, the way Subling writes it. "" when a track does not say. */
export function sublingCode(tag: string | null | undefined): string {
  const raw = (tag ?? "").trim().replace(/_/g, "-").toLowerCase();
  if (isUndeterminedLang(raw)) return "";
  if (/^(zh-?(yue|hk)|yue|cantonese)/.test(raw)) return "yue";
  if (/^(zh|cmn|chi|zho|chinese)/.test(raw)) {
    return /hant|tw|mo|traditional/.test(raw) ? "zh-TW" : "zh-CN";
  }
  if (/^(no|nb|nn|nor|nob|nno|norwegian)\b/.test(raw)) return "no";
  if (/^(iw|he|heb|hebrew)\b/.test(raw)) return "he";
  if (/^(tl|tgl|tagalog)\b/.test(raw)) return "tl";
  if (/^(fil|filipino)\b/.test(raw)) return "fil";
  let base = normalizeLang(raw).split("-")[0];
  try {
    base = new Intl.Locale(base).language ?? base;
  } catch {
    // Not a language tag: kept as it is.
  }
  return SUBLING_LANGUAGES.includes(base) ? base : "";
}

const FAMILY: Record<string, string> = { "zh-CN": "zh", "zh-TW": "zh", yue: "zh", tl: "fil" };
/** Chinese is tagged "zh" on most files, so both scripts and Cantonese count as the same here. */
export function sameSublingLanguage(a: string, b: string): boolean {
  return !!a && !!b && (FAMILY[a] ?? a) === (FAMILY[b] ?? b);
}

export function deviceLanguage(learning: string): string {
  const own = sublingCode(typeof navigator === "undefined" ? "en" : navigator.language) || "en";
  return sameSublingLanguage(own, learning) ? (learning === "en" ? "es" : "en") : own;
}

export type SublingTvInUse = SublingTv & { native: string };

/** The stored choices with everything filled in. */
export function sublingTvOf(settings: { sublingTv?: Partial<SublingTv> }): SublingTvInUse {
  const s = { ...SUBLING_TV_DEFAULTS, ...settings.sublingTv };
  return { ...s, native: s.native || deviceLanguage(s.learning) };
}

/** One choice from the remote. A new language replaces the other one when they would be the same. */
export function sublingTvPatch(
  settings: { sublingTv?: Partial<SublingTv> },
  id: string,
  value: string,
): SublingTv {
  const now = { ...SUBLING_TV_DEFAULTS, ...settings.sublingTv };
  const on = value === "on";
  if (id === "on" || id === "translation" || id === "readings" || id === "underlines") {
    return { ...now, [id]: on };
  }
  if (id === "size") return { ...now, size: value as SublingSize };
  if (id === "meanings") return { ...now, meanings: value as SublingTv["meanings"] };
  if (id === "learning") {
    const native = sameSublingLanguage(sublingTvOf(settings).native, value) ? "" : now.native;
    return { ...now, learning: value, native, changed: true };
  }
  if (id === "native") {
    if (sameSublingLanguage(value, now.learning)) return now;
    return { ...now, native: value, changed: true };
  }
  return now;
}

const languageOf = (track: TrackInfo) => sublingCode(track.lang);

/** A track in the language being learned that can be read: not a picture, not only the forced lines. */
export function sublingTrack(tracks: TrackInfo[], learning: string): TrackInfo | null {
  const usable = tracks.filter(
    (t) => !isImageSubTrack(t) && !t.forced && sameSublingLanguage(languageOf(t), learning),
  );
  return (
    usable.find((t) => t.selected) ?? usable.find((t) => !t.hearingImpaired) ?? usable[0] ?? null
  );
}

export type SublingState =
  | { kind: "ready"; language: string }
  | { kind: "pictures" }
  | { kind: "own" }
  | { kind: "missing" };

/** What the selected subtitles are for someone learning a language. */
export function sublingState(
  selected: TrackInfo | null,
  learning: string,
  native: string,
): SublingState {
  if (!selected) return { kind: "missing" };
  if (isImageSubTrack(selected)) return { kind: "pictures" };
  const spoken = languageOf(selected);
  // Many files do not say. Then it is taken for what the viewer is learning.
  if (!spoken || sameSublingLanguage(spoken, learning))
    return { kind: "ready", language: learning };
  if (sameSublingLanguage(spoken, native)) return { kind: "own" };
  return { kind: "ready", language: spoken };
}
