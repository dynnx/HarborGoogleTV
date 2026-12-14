import type { ReactNode } from "react";
import { Smartphone, Smile, UsersRound } from "lucide-react";
import { NavGlyph } from "@/components/icons/nav-glyph";
import { pushBigPicture, type BigPictureRoute } from "@/lib/big-picture";
import { SFX } from "@/lib/sfx";
import { useBpT } from "../bp-i18n";

const GLYPH = "h-[clamp(34px,5vh,58px)] w-[clamp(34px,5vh,58px)]";

type Room = { route: BigPictureRoute; name: string; about: string; icon: ReactNode };

const ROOMS: Room[] = [
  {
    route: { kind: "more-kids" },
    name: "Kids",
    about: "Family picks by age, and worlds to explore",
    icon: <Smile className={GLYPH} strokeWidth={1.8} />,
  },
  {
    route: { kind: "more-calendar" },
    name: "Calendar",
    about: "When the next episodes of your shows come out",
    icon: <NavGlyph name="calendar" className={GLYPH} />,
  },
  {
    route: { kind: "more-together" },
    name: "Watch together",
    about: "Start a room and keep in step with friends",
    icon: <UsersRound className={GLYPH} strokeWidth={1.8} />,
  },
  {
    route: { kind: "more-addons" },
    name: "Add-ons",
    about: "Add, remove and reorder where streams come from",
    icon: <NavGlyph name="addons" className={GLYPH} />,
  },
  {
    route: { kind: "more-phone" },
    name: "Phone remote",
    about: "Control this TV and type from your phone",
    icon: <Smartphone className={GLYPH} strokeWidth={1.8} />,
  },
];

export function BpMore() {
  const t = useBpT();
  return (
    <div className="flex h-full flex-col justify-center px-[var(--bp-gutter)] pb-[var(--bp-hint-h)] pt-[var(--bp-page-top)]">
      <div data-bp-grid className="grid grid-cols-3 gap-[clamp(14px,1.6vw,30px)]">
        {ROOMS.map((room, i) => (
          <button
            key={room.route.kind}
            type="button"
            data-bp-focusable
            data-bp-tile="wide"
            data-bp-autofocus={i === 0 ? "true" : undefined}
            data-bp-restore-key={room.route.kind}
            onClick={() => {
              SFX.click();
              pushBigPicture(room.route);
            }}
            className="group flex min-h-[clamp(150px,25vh,290px)] flex-col justify-between rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] p-[clamp(18px,2.6vh,36px)] text-start text-ink"
          >
            {room.icon}
            <span className="flex flex-col gap-[4px]">
              <span className="text-[clamp(19px,2.9vh,34px)] font-semibold">{t(room.name)}</span>
              <span className="text-[clamp(13px,1.75vh,20px)] leading-[1.35] text-ink-subtle group-data-[bp-focus=true]:text-ink">
                {t(room.about)}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
