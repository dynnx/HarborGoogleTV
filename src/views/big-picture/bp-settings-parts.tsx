import type { ReactNode } from "react";
import {
  Captions,
  Check,
  ChevronRight,
  GraduationCap,
  House,
  Languages,
  LayoutGrid,
  type LucideIcon,
  Monitor,
  PanelLeft,
  Play,
  Plug,
  SlidersHorizontal,
  User,
} from "lucide-react";
import { profileInitials } from "@/lib/profiles";
import { SFX } from "@/lib/sfx";
import type { BpCatId, BpControl, BpT } from "./bp-settings-catalog";

// Drawn like the Apple TV app's settings (HarborTV ListRowButtonStyle): a quiet
// rounded plate per row, and the row under the remote filled white with dark
// text and lifted a little. Nothing else marks focus, so a filled row is always
// the cursor and never a choice; the current choice is the checkmark.
const ROW =
  "group flex w-full items-center gap-[clamp(12px,1.4vw,24px)] rounded-[clamp(10px,1.5vh,16px)] bg-[var(--bp-glass)] px-[clamp(16px,1.7vw,30px)] py-[clamp(10px,1.7vh,20px)] text-start text-ink transition-[transform,background-color,color] duration-[var(--bp-dur-fast)] ease-[var(--bp-ease)] data-[bp-focus=true]:scale-[1.02] data-[bp-focus=true]:bg-ink data-[bp-focus=true]:text-canvas motion-reduce:transition-none motion-reduce:data-[bp-focus=true]:scale-100";

const TITLE = "truncate text-[clamp(15px,2.4vh,30px)] font-medium leading-tight";

const SOFT =
  "text-ink-muted group-data-[bp-focus=true]:text-canvas group-data-[bp-focus=true]:opacity-70";

const DETAIL = `truncate text-[clamp(12px,1.8vh,21px)] leading-tight ${SOFT}`;

const VALUE = `max-w-[45%] shrink-0 truncate text-[clamp(14px,2.3vh,28px)] leading-tight ${SOFT}`;

export const BP_ROW_ICON = "h-[clamp(18px,3vh,34px)] w-[clamp(18px,3vh,34px)] shrink-0";

/** One icon per category, in the stroke weight of the sidebar's icons. */
export const BP_CAT_ICON: Record<BpCatId, LucideIcon> = {
  picture: Monitor,
  language: Languages,
  subtitles: Captions,
  subling: GraduationCap,
  playback: Play,
  home: House,
  appearance: PanelLeft,
  services: LayoutGrid,
  setup: Plug,
  interface: SlidersHorizontal,
};

/** The letter drawn beside each subtitle size. */
export const BP_SUB_SIZE_PX: Record<string, string> = {
  "24": "15px",
  "32": "19px",
  "44": "24px",
  "60": "30px",
};

export function bpIsToggle(control: BpControl): boolean {
  return (
    control.kind === "options" &&
    control.options.length === 2 &&
    control.options.some((o) => o.value === "on") &&
    control.options.some((o) => o.value === "off")
  );
}

export function bpMultiValue(control: Extract<BpControl, { kind: "multi" }>, t: BpT): string {
  const on = control.items.filter((item) => item.on).sort((a, b) => a.rank - b.rank);
  if (control.render === "logo") return t("{n} on", { n: on.length });
  return on.length > 0 ? on.map((item) => item.label).join(", ") : t("None");
}

/**
 * Every settings screen is a plain column of these. They are not rail rows:
 * the overview lays them out two to a line, and the engine's spatial pass is
 * what keeps Down in the same column there (a rail step would always land on
 * the first cell of the next line).
 */
export function BpSettingsRow({
  settingsKey,
  lead,
  title,
  detail,
  value,
  badge,
  checked,
  chevron,
  autofocus,
  onPress,
  onFocus,
}: {
  /** Lets the page put the ring back on this row when the viewer comes back. */
  settingsKey: string;
  lead?: ReactNode;
  title: string;
  detail?: string;
  value?: string;
  badge?: ReactNode;
  checked?: boolean;
  chevron?: boolean;
  autofocus?: boolean;
  onPress: () => void;
  onFocus?: () => void;
}) {
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-autofocus={autofocus ? "true" : undefined}
      data-bp-settings-key={settingsKey}
      aria-pressed={checked}
      onFocus={onFocus}
      onClick={() => {
        SFX.click();
        onPress();
      }}
      className={ROW}
    >
      {lead !== undefined && (
        <span className="flex w-[clamp(22px,3.4vh,40px)] shrink-0 items-center justify-center">
          {lead}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-[clamp(2px,0.3vh,4px)]">
        <span className={TITLE}>{title}</span>
        {detail && <span className={DETAIL}>{detail}</span>}
      </span>
      {value && <span className={VALUE}>{value}</span>}
      {badge}
      {checked && (
        <Check aria-hidden strokeWidth={3} className="h-[clamp(16px,2.6vh,28px)] w-auto shrink-0" />
      )}
      {chevron && (
        <ChevronRight
          aria-hidden
          strokeWidth={2.4}
          className={`h-[clamp(14px,2.2vh,24px)] w-auto shrink-0 opacity-60 ${SOFT}`}
        />
      )}
    </button>
  );
}

/** Small caps label over a group of rows. */
export function BpSettingsHeading({ children }: { children: ReactNode }) {
  return (
    <h3 className="ps-[clamp(4px,0.6vw,8px)] text-[clamp(11px,1.7vh,19px)] font-semibold uppercase tracking-[0.14em] text-ink-subtle">
      {children}
    </h3>
  );
}

/** The profile's disc beside the overview title. Shown, not focusable: the sidebar's avatar switches. */
export function BpSettingsAvatar({
  name,
  color,
  avatar,
}: {
  name: string;
  color: string;
  avatar: string | null;
}) {
  return (
    <span
      aria-hidden
      className="relative flex h-[clamp(48px,8vh,96px)] w-[clamp(48px,8vh,96px)] shrink-0 items-center justify-center overflow-hidden rounded-full"
      style={{ background: avatar || !color ? "var(--bp-panel-2)" : color }}
    >
      {avatar ? (
        <img src={avatar} alt="" draggable={false} className="h-full w-full object-cover" />
      ) : name ? (
        <span className="text-[clamp(18px,3vh,36px)] font-bold leading-none text-canvas">
          {profileInitials(name)}
        </span>
      ) : (
        <User strokeWidth={1.9} className="h-[50%] w-auto text-ink-subtle" />
      )}
    </span>
  );
}
