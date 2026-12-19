import { useState, type ReactNode } from "react";
import { Delete, Laptop, LoaderCircle, Smartphone, Tv } from "lucide-react";
import { SFX } from "@/lib/sfx";
import { harborSender, type Harbor, type HarborKind } from "@/lib/tv-link/harbors";
import { HARBOR_KINDS } from "@/lib/tv-link/use-send-to-harbor";
import { useBpT } from "../bp-i18n";
import { useBpStudio } from "../studio";
import { S_ROW, S_ROW_ICON } from "./bp-player-studio";

const KEY =
  "grid h-[clamp(52px,6vh,80px)] w-[clamp(64px,7.4vh,100px)] place-items-center rounded-[var(--bp-r-md)] border border-[var(--bp-edge)] bg-[var(--bp-panel)] text-[clamp(20px,2.6vh,34px)] font-semibold text-ink";
const S_KEY =
  "grid h-[clamp(52px,6vh,80px)] w-[clamp(64px,7.4vh,100px)] place-items-center rounded-[var(--bp-r-md)] bg-raised text-[clamp(20px,2.6vh,34px)] font-medium text-ink";

const ICONS: Record<HarborKind, typeof Tv> = {
  appletv: Tv,
  googletv: Tv,
  mac: Laptop,
  iphone: Smartphone,
};
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** Another Pier on the Wi-Fi. */
export function HarborRow(props: { harbor: Harbor; waiting: boolean; onPick: () => void }) {
  const { harbor, waiting, onPick } = props;
  const t = useBpT();
  const Icon = ICONS[harbor.kind];
  const kind = t(HARBOR_KINDS[harbor.kind]);
  return (
    <ScreenRow
      name={harbor.name}
      detail={
        harborSender.paired(harbor) ? kind : `${kind} · ${t("asks for a code the first time")}`
      }
      icon={<Icon size={22} strokeWidth={2.1} />}
      waiting={waiting}
      onPick={onPick}
    />
  );
}

/** A screen the film can go to. */
export function ScreenRow(props: {
  name: string;
  detail: string;
  icon: ReactNode;
  waiting: boolean;
  onPick: () => void;
}) {
  const { name, detail, icon, waiting, onPick } = props;
  const studio = useBpStudio();
  return (
    <div data-bp-row style={{ containIntrinsicSize: "auto 96px" }}>
      <button
        type="button"
        data-bp-focusable
        data-bp-chip
        onClick={onPick}
        className={
          studio
            ? `${S_ROW} w-full`
            : "group flex w-full items-center gap-[clamp(13px,1.3vw,24px)] rounded-[var(--bp-r-md)] border border-[var(--bp-edge)] bg-[var(--bp-panel)] px-[clamp(15px,1.4vw,26px)] py-[clamp(12px,1.5vh,20px)] text-start text-ink"
        }
      >
        <span
          className={
            studio
              ? S_ROW_ICON
              : "flex h-[clamp(44px,5vh,60px)] w-[clamp(44px,5vh,60px)] shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,currentColor_12%,transparent)]"
          }
        >
          {waiting ? (
            <LoaderCircle
              size={22}
              className="animate-spin motion-reduce:[animation-duration:2.4s]"
            />
          ) : (
            icon
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[clamp(3px,0.4vh,7px)]">
          <span className="line-clamp-1 text-[clamp(14px,1.95vh,23px)] font-semibold leading-tight">
            {name}
          </span>
          <span className="line-clamp-1 text-[clamp(12px,1.6vh,18px)] font-medium opacity-65">
            {detail}
          </span>
        </span>
      </button>
    </div>
  );
}

/** A remote has no digits, so the code is picked on screen. */
export function CodeKeys({
  busy,
  onCode,
}: {
  busy: boolean;
  onCode: (code: string) => Promise<void>;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const [code, setCode] = useState("");

  const press = (digit: string) => {
    if (busy || code.length === 4) return;
    SFX.click();
    const next = code + digit;
    setCode(next);
    if (next.length === 4) void onCode(next).finally(() => setCode(""));
  };

  return (
    <div className="flex flex-col items-center gap-[clamp(14px,2vh,28px)] py-[clamp(14px,2vh,28px)]">
      <p
        role="status"
        dir="ltr"
        className="h-[1.1em] font-mono text-[clamp(30px,4.6vh,58px)] font-bold leading-none tracking-[0.24em] text-ink"
      >
        {code.padEnd(4, "·")}
      </p>
      <div dir="ltr" data-bp-grid className="grid grid-cols-3 gap-[clamp(8px,1vh,16px)]">
        {DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            data-bp-focusable
            data-bp-key
            onClick={() => press(digit)}
            className={studio ? S_KEY : KEY}
          >
            {digit}
          </button>
        ))}
        <span />
        <button
          type="button"
          data-bp-focusable
          data-bp-key
          onClick={() => press("0")}
          className={studio ? S_KEY : KEY}
        >
          0
        </button>
        <button
          type="button"
          data-bp-focusable
          data-bp-key
          aria-label={t("Delete")}
          onClick={() => setCode((now) => (busy ? now : now.slice(0, -1)))}
          className={studio ? S_KEY : KEY}
        >
          <Delete size="42%" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
