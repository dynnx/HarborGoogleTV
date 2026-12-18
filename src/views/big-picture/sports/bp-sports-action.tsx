import { BpDecisionAction } from "../onboarding/bp-step-parts";
import { BpsButton, useBpStudio } from "../studio";

/** The plain choice button of the Sports pages, in the look that is on. */
export function BpSportsAction({
  label,
  onSelect,
  tone = "solid",
  disabled,
}: {
  label: string;
  onSelect: () => void;
  tone?: "solid" | "quiet";
  disabled?: boolean;
}) {
  const studio = useBpStudio();
  if (!studio)
    return <BpDecisionAction label={label} tone={tone} disabled={disabled} onSelect={onSelect} />;
  return (
    <BpsButton
      tone={tone === "solid" ? "primary" : "secondary"}
      disabled={disabled}
      onSelect={onSelect}
    >
      {label}
    </BpsButton>
  );
}
