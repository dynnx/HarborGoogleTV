import { useMemo } from "react";
import { RefreshCw, Star } from "lucide-react";
import { useUiLanguage } from "@/lib/i18n";
import { SportIcon } from "@/views/sports/sport-icon";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipDivider, BpChipRow } from "../bp-library-chips";
import {
  BpsButton,
  BpsButtonRow,
  bpsFocus,
  BpsPageHeader,
  BpsUnderlineTabs,
  useBpStudio,
} from "../studio";
import type { BpSportsMode } from "./bp-sports-types";
import type { BpSportsStatus } from "./use-bp-sports";

const ALL_GROUPS = "all";

const MODES: { key: BpSportsMode; label: string }[] = [
  { key: "for-you", label: "For you" },
  { key: "live", label: "Live now" },
  { key: "schedule", label: "Schedule" },
  { key: "hot", label: "Your events" },
  { key: "explore", label: "Explore" },
];

const STATUS =
  "ms-auto shrink-0 ps-[clamp(10px,1vw,20px)] text-[calc(clamp(11px,1.5vh,17px)*var(--bp-up,1))] font-semibold uppercase tracking-[0.16em] text-ink-subtle";

type BpSportsGroup = { key: string; label: string };

export function BpSportsChips({
  mode,
  onMode,
  group,
  groups,
  onGroup,
  showGroups,
  onPersonalize,
  status,
  onRefresh,
}: {
  mode: BpSportsMode;
  onMode: (mode: BpSportsMode) => void;
  group: string;
  groups: BpSportsGroup[];
  onGroup: (key: string) => void;
  showGroups: boolean;
  onPersonalize?: () => void;
  status: BpSportsStatus;
  onRefresh: () => void;
}) {
  const t = useBpT();
  const locale = useUiLanguage();
  const studio = useBpStudio();
  const shown = groups;
  const rest = 0;

  const stamp = useMemo(
    () =>
      status.at > 0
        ? new Date(status.at).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })
        : "",
    [status.at, locale],
  );
  const note =
    mode === "explore"
      ? ""
      : status.busy
        ? t("Updating schedules…")
        : stamp !== ""
          ? t("Updated {time}", { time: stamp })
          : "";
  const again = !status.busy && (status.failed || status.stale);

  const spin = status.busy ? "animate-spin motion-reduce:[animation-duration:2.4s]" : "";

  return (
    <>
      {studio ? (
        <>
          <BpsPageHeader
            title={t("Sports")}
            action={
              <BpsButtonRow>
                {note !== "" && (
                  <span className="text-[clamp(12.5px,1.75vh,19px)] text-ink-muted">{note}</span>
                )}
                {onPersonalize && (
                  <BpsButton
                    icon={<Star size={18} strokeWidth={2} />}
                    restoreKey="sports-personalize"
                    onSelect={onPersonalize}
                  >
                    {t("Make it yours")}
                  </BpsButton>
                )}
                {/* One button that changes its face, so a Retry keeps the ring. */}
                <button
                  {...bpsFocus({ onSelect: onRefresh, restoreKey: "sports-refresh" })}
                  data-bps="pill"
                  aria-label={again ? undefined : t("Refresh")}
                  className={`flex h-[clamp(44px,6.4vh,68px)] shrink-0 items-center justify-center gap-[clamp(8px,0.7vw,14px)] whitespace-nowrap rounded-full bg-raised text-[clamp(15px,2.1vh,23px)] font-semibold text-ink ${
                    again ? "px-[clamp(20px,1.8vw,36px)]" : "w-[clamp(44px,6.4vh,68px)]"
                  }`}
                >
                  <RefreshCw size={again ? 18 : 20} strokeWidth={2} className={spin} />
                  {again && t("Retry")}
                </button>
              </BpsButtonRow>
            }
          />
          <BpsUnderlineTabs
            label={t("Sports")}
            restoreKey="sports-mode"
            value={mode}
            onChange={onMode}
            tabs={MODES.map((item) => ({ id: item.key, label: t(item.label) }))}
          />
        </>
      ) : (
        <BpChipRow trailing={note === "" ? undefined : <span className={STATUS}>{note}</span>}>
          {MODES.map((item) => (
            <BpChip
              key={item.key}
              label={t(item.label)}
              selected={mode === item.key}
              restoreKey={`sports-mode:${item.key}`}
              onSelect={() => onMode(item.key)}
            />
          ))}
          <BpChipDivider />
          {onPersonalize && (
            <BpChip
              label={t("Make it yours")}
              icon={<Star size={18} strokeWidth={2.3} />}
              restoreKey="sports-personalize"
              onSelect={onPersonalize}
            />
          )}
          <BpChip
            label={again ? t("Retry") : t("Refresh")}
            icon={<RefreshCw size={18} strokeWidth={2.3} className={spin} />}
            restoreKey="sports-refresh"
            onSelect={onRefresh}
          />
        </BpChipRow>
      )}

      {showGroups && (
        <BpChipRow>
          <BpChip
            label={t("Your sports")}
            selected={group === ALL_GROUPS}
            restoreKey={`sports-group:${ALL_GROUPS}`}
            onSelect={() => onGroup(ALL_GROUPS)}
          />
          {shown.map((item) => (
            <BpChip
              key={item.key}
              label={item.label}
              selected={group === item.key}
              icon={<SportIcon name={item.key} size={20} />}
              restoreKey={`sports-group:${item.key}`}
              onSelect={() => onGroup(item.key)}
            />
          ))}
          <BpChip
            label={t("All sports")}
            count={rest > 0 ? rest : undefined}
            ariaLabel={rest > 0 ? t("All sports, {n} more", { n: rest }) : undefined}
            restoreKey="sports-group:explore"
            onSelect={() => onMode("explore")}
          />
        </BpChipRow>
      )}
    </>
  );
}
