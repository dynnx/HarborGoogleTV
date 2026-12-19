import { useEffect, useRef, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { BpSettingsRow } from "../bp-settings-parts";
import { useBpT } from "../bp-i18n";
import { Chip, Row } from "../player/bp-subtitle-parts";
import {
  BpsButton,
  BpsButtonRow,
  BpsPageHeader,
  BpsSettingsGroup,
  BpsSettingsRow,
} from "../studio";
import { useBpStudio } from "../studio";
import { setBpFocus } from "../use-bp-focus";

export const SL_TEXT = "text-[clamp(15px,2.2vh,24px)] leading-[1.5] text-ink-muted";

/** A page of Subling in Settings. `ready` says when its rows are there, for the ring to land on. */
export function SlPage({
  title,
  subtitle,
  back,
  onBack,
  ready,
  children,
}: {
  title: string;
  subtitle?: string;
  back?: string;
  onBack: () => void;
  ready: boolean | string;
  children: ReactNode;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const root = useRef<HTMLDivElement | null>(null);
  const label = back ?? "Subling";

  useEffect(() => {
    const box = root.current;
    if (!box) return;
    const el =
      (ready ? box.querySelector<HTMLElement>("[data-bp-autofocus='true']") : null) ??
      box.querySelector<HTMLElement>("[data-bp-focusable]");
    if (el) setBpFocus(el, { silent: true });
  }, [ready]);

  return (
    <div ref={root} className="flex min-h-full flex-col gap-[clamp(14px,2.4vh,30px)]">
      {studio ? (
        <>
          <BpsButtonRow>
            <BpsButton
              icon={<ChevronLeft aria-hidden size={18} strokeWidth={2} className="dir-icon" />}
              onSelect={onBack}
            >
              {label}
            </BpsButton>
          </BpsButtonRow>
          <BpsPageHeader title={title} subtitle={subtitle} />
        </>
      ) : (
        <>
          <Row>
            <Chip
              label={label}
              ariaLabel={t("Back")}
              icon={<ChevronLeft size={20} strokeWidth={2.4} className="dir-icon" />}
              onPress={onBack}
            />
          </Row>
          <h2 className="text-[clamp(26px,4.6vh,54px)] font-bold leading-tight text-ink">
            {title}
          </h2>
          {subtitle && <p className={SL_TEXT}>{subtitle}</p>}
        </>
      )}
      {children}
    </div>
  );
}

export function SlRows({ children }: { children: ReactNode }) {
  const studio = useBpStudio();
  if (studio) return <BpsSettingsGroup>{children}</BpsSettingsGroup>;
  return <div className="flex flex-col gap-[clamp(8px,1.3vh,14px)]">{children}</div>;
}

export function SlRow({
  id,
  title,
  detail,
  value,
  autofocus,
  onPress,
}: {
  id: string;
  title: string;
  detail?: string;
  value?: string;
  autofocus?: boolean;
  onPress: () => void;
}) {
  const studio = useBpStudio();
  if (studio) {
    return (
      <BpsSettingsRow
        title={title}
        description={detail}
        value={value}
        autofocus={autofocus}
        restoreKey={`subling:${id}`}
        onSelect={onPress}
      />
    );
  }
  return (
    <BpSettingsRow
      settingsKey={`subling:${id}`}
      title={title}
      detail={detail}
      value={value}
      chevron
      autofocus={autofocus}
      onPress={onPress}
    />
  );
}

export function SlButtons({
  list,
}: {
  list: { label: string; main?: boolean; onPress: () => void }[];
}) {
  const studio = useBpStudio();
  const first = Math.max(
    0,
    list.findIndex((b) => b.main),
  );
  if (studio) {
    return (
      <BpsButtonRow>
        {list.map((b, i) => (
          <BpsButton
            key={b.label}
            tone={b.main ? "primary" : "secondary"}
            autofocus={i === first}
            onSelect={b.onPress}
          >
            {b.label}
          </BpsButton>
        ))}
      </BpsButtonRow>
    );
  }
  return (
    <Row>
      {list.map((b, i) => (
        <Chip key={b.label} label={b.label} on={b.main} seed={i === first} onPress={b.onPress} />
      ))}
    </Row>
  );
}
