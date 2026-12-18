import { CalendarDays, KeyRound, TriangleAlert, type LucideIcon } from "lucide-react";
import { todayLocalISO } from "@/lib/calendar-core";
import { useBpT } from "../bp-i18n";
import { BpChip } from "../bp-library-chips";
import { BpsButton, useBpStudio } from "../studio";
import { monthOf } from "./bp-calendar-days";
import { SCOPE_NAME } from "./bp-calendar-text";
import type { useBpCalendar, useBpCalendarView } from "./use-bp-calendar";

const TRAKT_MONTHS_AHEAD = 6;

export type BpCalendarNotice = {
  key: string;
  Icon: LucideIcon;
  text: string;
  action?: string;
  onAction?: () => void;
};

/** Why the chosen feed is empty or incomplete, and what to do about it. */
export function useBpCalendarNotices({
  view: { month, scope, media },
  calendar,
  onSettings,
  onSearch,
  onRetry,
}: {
  view: ReturnType<typeof useBpCalendarView>["view"];
  calendar: ReturnType<typeof useBpCalendar>;
  onSettings: () => void;
  onSearch: () => void;
  onRetry: () => void;
}): BpCalendarNotice[] {
  const t = useBpT();
  const { shown, hasTmdb, followsNothing } = calendar;

  const emptyText = (): string => {
    if (media !== "all" && shown.all.length > 0) {
      if (media === "movie") return t("No movies this month. Try a different filter.");
      if (media === "tv") return t("No shows this month. Try a different filter.");
      return t("No anime this month. Try a different filter.");
    }
    const now = monthOf(todayLocalISO());
    const ahead = (month.year - now.year) * 12 + month.month - now.month;
    if (scope === "releases") {
      return t("TMDB has no notable releases for this month and region.");
    }
    if (scope === "library") {
      return t("Nothing from your library this month. Choose All to see every list together.");
    }
    if (scope === "trakt" && (ahead < 0 || ahead > TRAKT_MONTHS_AHEAD)) {
      return t("Trakt only covers this month and the six after it.");
    }
    if (scope === "trakt") {
      return t("Nothing on Trakt this month for the shows and lists you track.");
    }
    if (scope === "anticipated") {
      return t("None of Trakt's most anticipated releases come out this month.");
    }
    if (scope === "simkl") {
      return t("Nothing on Simkl this month for your watching and plan-to-watch lists.");
    }
    return t("Nothing this month.");
  };

  const notices: BpCalendarNotice[] = [];
  if (scope === "releases" && !hasTmdb) {
    notices.push({
      key: "releases-key",
      Icon: KeyRound,
      text: t(
        "Releases needs a TMDB key. It lists every movie release and series premiere of the month, and it is free. My Library works without one.",
      ),
      action: t("Open Settings"),
      onAction: onSettings,
    });
  } else if (shown.failed.length > 0) {
    notices.push({
      key: "failed",
      Icon: TriangleAlert,
      text: t("Couldn't load {names}. Check the connection and try again.", {
        names: shown.failed.map((source) => t(SCOPE_NAME[source])).join(", "),
      }),
      action: t("Try again"),
      onAction: onRetry,
    });
  } else if (followsNothing && (scope === "all" || scope === "library")) {
    notices.push({
      key: "nothing-followed",
      Icon: CalendarDays,
      text: t(
        "You aren't following anything yet. Open a show or movie and press Save to library, and its release days appear here. Or sign in to Stremio in Settings to bring the library you have.",
      ),
      action: t("Find something"),
      onAction: onSearch,
    });
  } else if (shown.entries.length === 0 && !shown.loading) {
    notices.push({ key: "empty", Icon: CalendarDays, text: emptyText() });
  }
  if (scope === "all" && !hasTmdb && !followsNothing) {
    notices.push({
      key: "all-key",
      Icon: KeyRound,
      text: t(
        "Add a free TMDB key in Settings to see every movie release and series premiere of the month, not only the titles you follow.",
      ),
      action: t("Open Settings"),
      onAction: onSettings,
    });
  }

  return notices;
}

export function BpCalendarNoticeRow({
  index,
  notice: { key, Icon, text, action, onAction },
}: {
  index: number;
  notice: BpCalendarNotice;
}) {
  const studio = useBpStudio();
  return (
    <div data-bp-rail-row={index}>
      <div data-bp-row style={{ containIntrinsicSize: "auto 70px" }}>
        <div className="flex items-center gap-[clamp(12px,1.2vw,22px)] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] px-[clamp(14px,1.4vw,26px)] py-[clamp(9px,1.2vh,16px)]">
          <Icon
            size={24}
            strokeWidth={2}
            className={`shrink-0 ${studio ? "text-ink-muted" : "text-[var(--bp-touch)]"}`}
          />
          <p className="min-w-0 flex-1 text-[clamp(14px,1.85vh,21px)] leading-[1.4] text-ink-muted">
            {text}
          </p>
          {action &&
            onAction &&
            (studio ? (
              <BpsButton restoreKey={`notice:${key}`} onSelect={onAction}>
                {action}
              </BpsButton>
            ) : (
              <BpChip label={action} restoreKey={`notice:${key}`} onSelect={onAction} />
            ))}
        </div>
      </div>
    </div>
  );
}
