import { useT } from "@/lib/i18n";
import { useSettings } from "@/lib/settings";
import { qualityLimitLabel, seasonPackLabel, sizeLimitLabel } from "@/lib/streams/limit-labels";
import {
  QUALITY_LIMITS,
  SEASON_PACK_CHOICES,
  SIZE_LIMITS,
  type QualityLimit,
  type SeasonPackChoice,
} from "@/lib/streams/limits";
import { SettingRow } from "../kit";
import { Section, ToggleRow } from "../shared";

const SELECT =
  "h-11 min-w-[190px] rounded-[8px] border border-edge-soft bg-elevated px-3 text-[15px] text-ink";

export function StreamLimitsSection() {
  const t = useT();
  const { settings, update } = useSettings();
  return (
    <Section
      title={t("Quality and size")}
      subtitle={t(
        "Simple limits for every list of sources. If a quality, size or season limit would leave nothing, Harbor shows what there is. The picker always says what was hidden and why.",
      )}
    >
      <Choice
        label={t("Lowest quality")}
        value={settings.streamMinQuality}
        options={QUALITY_LIMITS.map((q) => ({ value: q, label: qualityLimitLabel(t, q) }))}
        onChange={(value) => update({ streamMinQuality: value as QualityLimit })}
      />
      <Choice
        label={t("Highest quality")}
        value={settings.streamMaxQuality}
        options={QUALITY_LIMITS.map((q) => ({ value: q, label: qualityLimitLabel(t, q) }))}
        onChange={(value) => update({ streamMaxQuality: value as QualityLimit })}
      />
      <Choice
        label={t("Largest file")}
        desc={t("Whole seasons are not counted, because their size says little about one episode.")}
        value={String(settings.streamMaxSizeGb)}
        options={sizeChoices(settings.streamMaxSizeGb).map((gb) => ({
          value: String(gb),
          label: sizeLimitLabel(t, gb),
        }))}
        onChange={(value) => update({ streamMaxSizeGb: Number(value) })}
      />
      <Choice
        label={t("Whole seasons in one file")}
        desc={t("Some sources hold a full season. Harbor plays the right episode out of them.")}
        value={settings.streamSeasonPacks}
        options={SEASON_PACK_CHOICES.map((v) => ({ value: v, label: seasonPackLabel(t, v) }))}
        onChange={(value) => update({ streamSeasonPacks: value as SeasonPackChoice })}
      />
      <ToggleRow
        label={t("Hide cinema recordings")}
        sub={t("Leaves out films recorded with a camera in a cinema, even when there is nothing else.")}
        value={settings.streamHideCinema}
        onChange={(streamHideCinema) => update({ streamHideCinema })}
      />
      <ToggleRow
        label={t("Prefer HDR")}
        sub={t(
          "Puts HDR and Dolby Vision ahead of other sources of the same quality. Turn it off if your screen does not show HDR.",
        )}
        value={settings.streamPreferHdr}
        onChange={(streamPreferHdr) => update({ streamPreferHdr })}
      />
    </Section>
  );
}

function sizeChoices(current: number): number[] {
  return [...new Set([...SIZE_LIMITS, current])].sort((a, b) => a - b);
}

function Choice({
  label,
  desc,
  value,
  options,
  onChange,
}: {
  label: string;
  desc?: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <SettingRow label={label} desc={desc}>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={SELECT}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </SettingRow>
  );
}
