import { formatVersion } from "@/lib/tv-update/version";
import type { TvUpdateState } from "@/lib/tv-update/store";
import type { BpT } from "./bp-settings-catalog";

export function bpUpdateVersion(s: TvUpdateState): string {
  return s.update ? formatVersion(s.update.version) : "";
}

/** How much of the download is in, 0 to 1, or null when nothing is downloading. */
export function bpUpdateShare(s: TvUpdateState): number | null {
  const i = s.install;
  if (i.kind !== "downloading") return null;
  return i.total > 0 ? Math.min(1, i.done / i.total) : 0;
}

/** One line for where an update stands, or null when there is nothing to say. */
export function bpUpdateStatus(s: TvUpdateState, t: BpT): string | null {
  const i = s.install;
  if (i.kind === "downloading") {
    const pct = i.total > 0 ? Math.min(99, Math.floor((i.done / i.total) * 100)) : 0;
    return t("Downloading… {pct}%", { pct });
  }
  if (i.kind === "waiting") return t("Ready. It installs when playback stops.");
  if (i.kind === "permission") {
    return t("Allow Harbor to install apps on the screen that opened, then come back.");
  }
  if (i.kind === "installing") return t("Getting the update ready to install…");
  if (i.kind === "confirm") return t("Confirm the update on the screen Android shows.");
  if (i.kind === "failed") {
    if (i.reason === "no-native") return t("Updates install only in the TV app.");
    if (i.reason === "no-file") return t("This release has no file for this TV.");
    if (i.reason === "signature") {
      return t("This update is signed with a different key. Install it by hand from GitHub.");
    }
    if (i.reason === "space") return t("Not enough free space on this TV.");
    if (i.reason === "corrupt") return t("The download was damaged. Try again.");
    if (i.reason === "aborted") return t("Update cancelled.");
    if (i.reason === "network")
      return t("The download failed. Check the connection and try again.");
    return t("The update did not install. Try again.");
  }
  if (s.check.kind === "checking") return t("Checking for updates…");
  if (s.check.kind === "failed") return t("Could not reach GitHub. Try again later.");
  if (s.check.kind === "current") return t("Harbor is up to date.");
  if (s.check.kind === "found" && s.update) {
    return s.update.prerelease
      ? t("Beta {version} is available.", { version: bpUpdateVersion(s) })
      : t("Harbor {version} is available.", { version: bpUpdateVersion(s) });
  }
  return null;
}
