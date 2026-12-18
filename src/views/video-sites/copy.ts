import { InstallError } from "@/lib/video-sites/install";
import { SiteError } from "@/lib/video-sites/site-runner";
import type { WhyNot } from "@/lib/video-sites/streams";

export type T = (key: string, vars?: Record<string, string | number>) => string;

export function siteErrorText(t: T, error: unknown): string {
  if (!(error instanceof SiteError)) return t("The site did not answer.");
  if (/not-allowed/.test(error.message))
    return t("The plugin tried to reach an address it did not list, so Harbor stopped it.");
  switch (error.type) {
    case "ScriptLoginRequiredException":
    case "LoginRequiredException":
      return t("The site wants you to sign in for this. Harbor can't sign in to video sites.");
    case "CaptchaRequiredException":
      return t("The site wants to check that you are a person. Harbor can't do that check.");
    case "AgeException":
      return t("The site has an age limit on this and wants you to sign in.");
    case "UnavailableException":
      return t("The site says this is not available.");
    case "NotSupported":
      return t("This plugin can't do that.");
    case "Expired":
      return t("This list has been open for a while. Load it again to go on.");
    case "TooSlow":
      return t("The plugin took too long, so Harbor stopped it.");
    case "Crashed":
      return t("The plugin stopped working. Try again, or check for an update.");
    default:
      return t("The plugin could not read the site. The site may have changed or blocked it.");
  }
}

export function installErrorText(t: T, error: unknown): string {
  if (!(error instanceof InstallError)) return t("That did not work. Try again.");
  switch (error.problem) {
    case "bad-link":
      return t("That is not a web address.");
    case "no-answer":
      return t("Nothing usable came back from that address.");
    case "not-a-config":
      return t("That address is not a Grayjay plugin or a list of them.");
    case "bad-signature":
      return t("The plugin does not match its signature. Someone may have changed it, so Harbor did not add it.");
    case "missing-package":
      return t("This plugin needs something Harbor does not have: {name}.", { name: error.detail });
    case "other-author":
      return t("{name} is already added from someone else. Remove it first if you want this one.", {
        name: error.detail,
      });
  }
}

export function whyNotText(t: T, why: WhyNot): string {
  switch (why) {
    case "browser":
      return t("This site only plays in a real web browser, so Harbor can't play it.");
    case "protected":
      return t("This video is copy protected, so Harbor can't play it.");
    case "format":
      return t("This video comes in a form Harbor's player can't open yet.");
    case "nothing":
      return t("The site gave no video to play here.");
  }
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

export function shortNumber(value: number, lang: string): string {
  return new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

/** "3 days ago". Also reads a premiere that is still to come. */
export function sinceText(date: number, lang: string, now = Date.now()): string {
  const gap = date - now / 1000;
  const [unit, size] = STEPS.find(([, s]) => Math.abs(gap) >= s) ?? ["minute", 60];
  return new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(Math.round(gap / size), unit);
}

/** A name a plugin uses for an order or a kind, in words. */
export function optionText(t: T, name: string): string {
  switch (name.toUpperCase()) {
    case "CHRONOLOGICAL":
      return t("Newest first");
    case "VIDEOS":
      return t("Videos");
    case "STREAMS":
    case "LIVE":
      return t("Live");
    case "MIXED":
      return t("Everything");
    case "POSTS":
      return t("Posts");
    case "SHORTS":
      return t("Shorts");
    case "PLAYLISTS":
      return t("Playlists");
    default: {
      const words = name.replace(/_/g, " ").toLowerCase();
      return words.charAt(0).toUpperCase() + words.slice(1);
    }
  }
}

export function viewsText(t: T, views: number, lang: string): string {
  return views === 1 ? t("1 view") : t("{count} views", { count: shortNumber(views, lang) });
}
