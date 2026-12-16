import type { Rejection } from "./trust";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Why a found source is not in the list, in plain words. */
export function hiddenReason(t: Translate, reason: string): string {
  const code = reason.split(":")[0];
  if (code === "limit-cinema") return t("Filmed in a cinema");
  if (code === "limit-low-quality") return t("Below your lowest quality");
  if (code === "limit-high-quality") return t("Above your highest quality");
  if (code === "limit-too-large") return t("Larger than your limit");
  if (code === "limit-season-pack" || code.startsWith("season-pack"))
    return t("A whole season, not this episode");
  if (code === "no-playable-source") return t("Nothing to play in it");
  if (code === "addon-placeholder-banner" || code === "addon-status-card")
    return t("A message from the addon, not a video");
  if (code === "suspicious-extension") return t("Not a video file");
  if (code === "trailer-or-extra") return t("Trailer or extra");
  if (code === "known-fake-group") return t("From a group known for fakes");
  if (code.startsWith("new-release-virus")) return t("Could be a harmful file");
  if (code === "size-stub" || code.includes("-stub")) return t("Too small to be the real video");
  if (code.startsWith("fresh-cinema-fake") || code === "cinema-bare-untagged")
    return t("Claims a quality that is not out yet");
  if (
    code === "title-mismatch" ||
    code === "anime-title-mismatch" ||
    code === "series-result-for-movie" ||
    code === "filename-missing-sequel"
  )
    return t("A different title");
  if (code.endsWith("year-mismatch")) return t("A different year");
  if (code === "season-mismatch") return t("A different season");
  if (code.endsWith("episode-mismatch")) return t("A different episode");
  if (code === "language-mismatch") return t("Not in your languages");
  if (code.startsWith("scam-score")) return t("Looks like a fake");
  return t("Did not pass the checks");
}

export type HiddenGroup = { label: string; names: string[] };

/** The hidden sources by reason, most first. */
export function hiddenGroups(t: Translate, rejected: Rejection[]): HiddenGroup[] {
  const groups = new Map<string, HiddenGroup>();
  for (const { stream, reason } of rejected) {
    const label = hiddenReason(t, reason);
    let group = groups.get(label);
    if (!group) groups.set(label, (group = { label, names: [] }));
    group.names.push(
      stream.behaviorHints?.filename?.trim() ||
        stream.title?.trim().split("\n")[0] ||
        stream.name?.trim().replace(/\s+/g, " ") ||
        t("No name"),
    );
  }
  return [...groups.values()].sort((a, b) => b.names.length - a.names.length);
}
