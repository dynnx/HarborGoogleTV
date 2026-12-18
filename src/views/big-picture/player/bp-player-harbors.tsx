import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Delete, Laptop, LoaderCircle, MonitorSmartphone, Smartphone, Tv } from "lucide-react";
import { SFX } from "@/lib/sfx";
import { harborSender, type Harbor, type HarborKind } from "@/lib/tv-link/harbors";
import {
  HARBOR_KINDS,
  useSendToHarbor,
  type SendToHarborOptions,
} from "@/lib/tv-link/use-send-to-harbor";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { useBpStudio } from "../studio";
import { setBpFocus } from "../use-bp-focus";
import {
  S_CARD,
  S_PILL_QUIET,
  S_ROW,
  S_ROW_ICON,
  S_SCRIM,
  S_TEXT,
  S_TITLE,
} from "./bp-player-studio";

const CARD =
  "flex max-h-[min(86vh,900px)] w-[min(88vw,900px)] flex-col overflow-hidden rounded-[var(--bp-r-lg)] border border-[var(--bp-edge)] bg-[var(--bp-void)] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.95)]";
const CARD_GUTTER = { "--bp-gutter": "clamp(20px,2.2vw,44px)" } as CSSProperties;
const TEXT = "text-[clamp(13.5px,1.85vh,21px)] font-medium leading-relaxed text-ink-subtle";
const KEY =
  "grid h-[clamp(52px,6vh,80px)] w-[clamp(64px,7.4vh,100px)] place-items-center rounded-[var(--bp-r-md)] border border-[var(--bp-edge)] bg-[var(--bp-panel)] text-[clamp(20px,2.6vh,34px)] font-semibold text-ink";
const BTN =
  "flex h-[clamp(48px,5.6vh,66px)] shrink-0 items-center rounded-[var(--bp-r-xs)] border border-[var(--bp-edge-2)] px-[clamp(16px,1.5vw,30px)] text-[clamp(14px,1.95vh,22px)] font-bold text-ink";
const S_KEY =
  "grid h-[clamp(52px,6vh,80px)] w-[clamp(64px,7.4vh,100px)] place-items-center rounded-[var(--bp-r-md)] bg-raised text-[clamp(20px,2.6vh,34px)] font-medium text-ink";

const ICONS: Record<HarborKind, typeof Tv> = {
  appletv: Tv,
  googletv: Tv,
  mac: Laptop,
  iphone: Smartphone,
};
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/** Moves the film to another Harbor on the Wi-Fi, from the couch. */
export function BpPlayerHarbors({
  onClose,
  ...options
}: SendToHarborOptions & { onClose: () => void }) {
  const t = useBpT();
  const studio = useBpStudio();
  const ref = useRef<HTMLDivElement | null>(null);
  const text = studio ? S_TEXT : TEXT;
  const btn = studio ? S_PILL_QUIET : BTN;
  const { harbors, looking, busy, target, asksCode, problem, look, pick, enterCode, back } =
    useSendToHarbor(options);

  const claim = useCallback(() => {
    if (asksCode) back();
    else onClose();
    return true;
    // `back` only sets state, and a new one each render would move this below other handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asksCode, onClose]);
  useEffect(() => pushBpBack(claim), [claim]);

  // What the ring was on goes away with each step, and the shell only seeds a panel once.
  const step = asksCode ? "code" : harbors.length > 0 ? "list" : "empty";
  useEffect(() => {
    const id = window.setTimeout(() => {
      const first = ref.current?.querySelector<HTMLElement>("[data-bp-focusable]");
      if (first) setBpFocus(first, { silent: true });
    }, 30);
    return () => window.clearTimeout(id);
  }, [step]);

  return (
    <div
      ref={ref}
      data-bp-dialog
      role="dialog"
      aria-modal="true"
      aria-label={t("Play on another Harbor")}
      className={
        studio
          ? S_SCRIM
          : "absolute inset-0 flex items-center justify-center bg-[var(--bp-void)]/50 p-[clamp(14px,2.4vh,40px)]"
      }
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={CARD_GUTTER}
        className={studio ? `${S_CARD} max-h-[min(86vh,900px)] w-[min(88vw,900px)]` : CARD}
      >
        <header className="flex shrink-0 flex-col gap-[clamp(3px,0.4vh,7px)] px-[var(--bp-gutter)] pt-[clamp(24px,3vh,44px)]">
          <h2
            className={
              studio
                ? S_TITLE
                : "flex items-center gap-[clamp(8px,0.8vw,15px)] font-display text-[clamp(20px,2.9vh,38px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink"
            }
          >
            {!studio && <MonitorSmartphone size={26} strokeWidth={2} />}
            {t("Play on another Harbor")}
          </h2>
          <p className={text}>
            {asksCode && target
              ? t("Type the code shown on {name}", { name: target.name })
              : t("It goes on over there from where you are now.")}
          </p>
        </header>

        {problem && (
          <p
            role="alert"
            className={`px-[var(--bp-gutter)] pt-[clamp(8px,1vh,14px)] text-[clamp(13.5px,1.85vh,21px)] ${
              studio ? "font-medium text-danger" : "font-semibold text-red-200"
            }`}
          >
            {t(problem, { name: target?.name ?? "Harbor" })}
          </p>
        )}

        {asksCode ? (
          <CodeKeys busy={busy} onCode={enterCode} />
        ) : (
          <div
            data-bp-scroll-y
            className="flex min-h-0 flex-1 flex-col gap-[clamp(8px,0.9vh,14px)] overflow-y-auto px-[var(--bp-gutter)] py-[clamp(14px,1.8vh,26px)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {harbors.map((harbor) => (
              <HarborRow
                key={harbor.id}
                harbor={harbor}
                waiting={busy && target?.id === harbor.id}
                onPick={() => {
                  SFX.click();
                  void pick(harbor);
                }}
              />
            ))}
            {harbors.length === 0 && (
              <p role="status" className={text}>
                {looking
                  ? t("Looking for other Harbors…")
                  : t(
                      "No other Harbor is open on this Wi-Fi. Open Harbor on the other device. On a computer, also let other devices find it in Settings, Remotes.",
                    )}
              </p>
            )}
          </div>
        )}

        <div
          data-bp-row
          style={{ contentVisibility: "visible" }}
          className={studio ? "shrink-0" : "shrink-0 border-t border-[var(--bp-edge)]"}
        >
          <div className="flex gap-[clamp(9px,0.9vw,16px)] px-[var(--bp-gutter)] py-[clamp(14px,1.8vh,26px)]">
            <button
              type="button"
              data-bp-focusable
              data-bp-chip
              onClick={() => {
                SFX.close();
                claim();
              }}
              className={btn}
            >
              {t("Back")}
            </button>
            {!asksCode && (
              <button
                type="button"
                data-bp-focusable
                data-bp-chip
                onClick={() => {
                  SFX.click();
                  look();
                }}
                className={`${btn} ${looking ? "opacity-45" : ""}`}
              >
                {t("Scan again")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function HarborRow(props: { harbor: Harbor; waiting: boolean; onPick: () => void }) {
  const { harbor, waiting, onPick } = props;
  const t = useBpT();
  const studio = useBpStudio();
  const Icon = ICONS[harbor.kind];
  const kind = t(HARBOR_KINDS[harbor.kind]);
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
            <Icon size={22} strokeWidth={2.1} />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-[clamp(3px,0.4vh,7px)]">
          <span className="line-clamp-1 text-[clamp(14px,1.95vh,23px)] font-semibold leading-tight">
            {harbor.name}
          </span>
          <span className="line-clamp-1 text-[clamp(12px,1.6vh,18px)] font-medium opacity-65">
            {harborSender.paired(harbor)
              ? kind
              : `${kind} · ${t("asks for a code the first time")}`}
          </span>
        </span>
      </button>
    </div>
  );
}

/** A remote has no digits, so the code is picked on screen. */
function CodeKeys({ busy, onCode }: { busy: boolean; onCode: (code: string) => Promise<void> }) {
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
