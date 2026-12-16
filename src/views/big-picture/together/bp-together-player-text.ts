import { fmtTime } from "@/components/player/transport/transport-utils";
import type { RoomActivityNoticeInfo } from "@/views/player/room-activity-notice";
import type { RoomSyncPillNotice } from "@/views/player/room-sync-pill";
import { formatNames } from "@/views/player/player-utils";

type T = (key: string, vars?: Record<string, string | number>) => string;

/** Something a person just did. The words match the desktop player's, so they are translated. */
export function activityText(notice: RoomActivityNoticeInfo, t: T): string {
  const { name } = notice;
  if (notice.kind === "lock")
    return notice.locked
      ? t("{name} locked playback", { name })
      : t("{name} unlocked playback", { name });
  if (notice.kind === "locked-out") return t("Only {name} can control playback", { name });
  if (notice.action === "pause") return t("{name} paused", { name });
  if (notice.action === "play") return t("{name} resumed", { name });
  return notice.positionSeconds != null
    ? t("{name} skipped to {time}", { name, time: fmtTime(notice.positionSeconds) })
    : t("{name} skipped", { name });
}

/** Why the picture is holding. */
export function holdText(
  notice: RoomSyncPillNotice,
  seconds: number,
  language: string,
  t: T,
): string {
  switch (notice.kind) {
    case "countdown":
      return t("Starting together in {n}…", { n: seconds });
    case "host-buffering":
      return t("Waiting for {name} to load…", { name: notice.host });
    case "host-away":
      return t("{name} lost connection. Waiting for them to come back…", { name: notice.host });
    case "reconnect":
      return t("Waiting for {names} to reconnect…", {
        names: formatNames(notice.names, language),
      });
    case "waiting":
      return t("Waiting for {names} to load…", { names: formatNames(notice.names, language) });
  }
}
