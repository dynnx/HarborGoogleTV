import { confirmDialog } from "@/lib/dialog";
import { t } from "@/lib/i18n";
import type { MadeTexts } from "./made";

function languageName(language: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(language) ?? language;
  } catch {
    return language;
  }
}

/** Shown over the video when subtitles can't be made from its sound. */
export const madeTexts: MadeTexts = {
  macos: () => t("Making subtitles from the sound needs macOS 26 or later."),
  language: (language) =>
    t("This Mac can't turn {language} speech into text.", { language: languageName(language) }),
  otherSound: (language) =>
    t("This sound isn't in {language}. Pick a {language} audio track first.", {
      language: languageName(language),
    }),
  oneConnection: () =>
    t(
      "Subling stopped listening. This channel allows one connection at a time, and the picture needs it.",
    ),
  slow: () => t("Subling stopped listening, because the video kept waiting for data."),
  noSound: () => t("Subling couldn't read the sound of this video."),
  stopped: () => t("The listening stopped."),
};

/** Languages refused since Harbor was opened: not asked again by itself for every video. */
const refused = new Set<string>();

export async function mayDownloadSpeech(language: string, asked: boolean): Promise<boolean> {
  if (!asked && refused.has(language)) return false;
  const yes = await confirmDialog(
    t(
      "To write {language} subtitles, your Mac needs Apple's speech files for {language}. They come from Apple, a few hundred MB, only this once. The sound is turned into text on this Mac and goes nowhere else. Download them now?",
      { language: languageName(language) },
    ),
  );
  if (yes) refused.delete(language);
  else refused.add(language);
  return yes;
}
