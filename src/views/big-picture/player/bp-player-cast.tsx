import { useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Speaker, Tv } from "lucide-react";
import { SFX } from "@/lib/sfx";
import type { CastDevice } from "@/lib/tv-cast/devices";
import { castRefusal } from "@/lib/tv-cast/media";
import { tvCastAvailable } from "@/lib/tv-cast/port";
import type { CastSaid } from "@/lib/tv-cast/problem";
import { useTvCast } from "@/lib/tv-cast/use-tv-cast";
import { harborPlay } from "@/lib/tv-link/harbors";
import { linkAvailable } from "@/lib/tv-link/port";
import { useSendToHarbor, type SendToHarborOptions } from "@/lib/tv-link/use-send-to-harbor";
import type { PlayerSrc } from "@/lib/view";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { useBpStudio } from "../studio";
import { setBpFocus } from "../use-bp-focus";
import { BpCastRemote } from "./bp-cast-remote";
import { CodeKeys, HarborRow, ScreenRow } from "./bp-player-harbors";
import { S_CARD, S_LABEL, S_PILL_QUIET, S_SCRIM, S_TEXT, S_TITLE } from "./bp-player-studio";

const CARD =
  "flex max-h-[min(86vh,900px)] w-[min(88vw,900px)] flex-col overflow-hidden rounded-[var(--bp-r-lg)] border border-[var(--bp-edge)] bg-[var(--bp-void)] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.95)]";
const CARD_GUTTER = { "--bp-gutter": "clamp(20px,2.2vw,44px)" } as CSSProperties;
const TEXT = "text-[clamp(13.5px,1.85vh,21px)] font-medium leading-relaxed text-ink-subtle";
const BTN =
  "flex h-[clamp(48px,5.6vh,66px)] shrink-0 items-center rounded-[var(--bp-r-xs)] border border-[var(--bp-edge-2)] px-[clamp(16px,1.5vw,30px)] text-[clamp(14px,1.95vh,22px)] font-bold text-ink";

const KINDS = { chromecast: "Chromecast", roku: "Roku", dlna: "DLNA" } as const;

/** Whether what plays can go anywhere else from here. */
export function canCastFrom(src: PlayerSrc): boolean {
  return tvCastAvailable() || (linkAvailable() && harborPlay(src, 0) !== null);
}

export function castLabel(): string {
  return tvCastAvailable() ? "Cast to another screen" : "Play on another Pier";
}

type Props = SendToHarborOptions & {
  /** The address playing now; another source may have been picked since it opened. */
  url: string;
  subtitles: boolean;
  onClose: () => void;
};

/** Moves the film to another screen in the home, from the couch. */
export function BpPlayerCast({ onClose, url, subtitles, ...options }: Props) {
  const t = useBpT();
  const studio = useBpStudio();
  const ref = useRef<HTMLDivElement | null>(null);
  const text = studio ? S_TEXT : TEXT;
  const btn = studio ? S_PILL_QUIET : BTN;
  const harbor = useSendToHarbor(options);
  const { harbors, target, asksCode, back } = harbor;
  const tv = useTvCast(options.src, url);
  const { view } = tv;

  const tvs = tvCastAvailable();
  const refusal = castRefusal(url);
  const devices = refusal ? [] : view.devices;
  const piers = linkAvailable() && harborPlay(options.src, 0) !== null;
  const remote = view.device !== null;
  const looking = harbor.looking || view.looking;
  const busy = harbor.busy || view.connecting !== null;

  const claim = useCallback(() => {
    if (asksCode) back();
    else onClose();
    return true;
    // `back` only sets state, and a new one each render would move this below other handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asksCode, onClose]);
  useEffect(() => pushBpBack(claim), [claim]);

  // What the ring was on goes away with each step, and the shell only seeds a panel once.
  const some = (piers && harbors.length > 0) || devices.length > 0;
  let step = some ? "list" : "empty";
  if (asksCode) step = "code";
  if (remote) step = "remote";
  useEffect(() => {
    const id = window.setTimeout(() => {
      const first = ref.current?.querySelector<HTMLElement>("[data-bp-focusable]");
      if (first) setBpFocus(first, { silent: true });
    }, 30);
    return () => window.clearTimeout(id);
  }, [step]);

  const said: CastSaid | null = harbor.problem
    ? { text: harbor.problem, vars: { name: target?.name ?? "Pier" } }
    : view.problem;
  const title = t(castLabel());

  return (
    <div
      ref={ref}
      data-bp-dialog
      role="dialog"
      aria-modal="true"
      aria-label={title}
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
        {remote ? (
          <BpCastRemote tv={tv} onClose={onClose} />
        ) : (
          <>
            <header className="flex shrink-0 flex-col gap-[clamp(3px,0.4vh,7px)] px-[var(--bp-gutter)] pt-[clamp(24px,3vh,44px)]">
              <h2
                className={
                  studio
                    ? S_TITLE
                    : "font-display text-[clamp(20px,2.9vh,38px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink"
                }
              >
                {title}
              </h2>
              <p className={text}>
                {asksCode && target
                  ? t("Type the code shown on {name}", { name: target.name })
                  : t("It goes on over there from where you are now.")}
              </p>
            </header>

            {said && (
              <p
                role="alert"
                className={`px-[var(--bp-gutter)] pt-[clamp(8px,1vh,14px)] text-[clamp(13.5px,1.85vh,21px)] ${
                  studio ? "font-medium text-danger" : "font-semibold text-red-200"
                }`}
              >
                {t(said.text, said.vars)}
              </p>
            )}

            {asksCode ? (
              <CodeKeys busy={harbor.busy} onCode={harbor.enterCode} />
            ) : (
              <div
                data-bp-scroll-y
                className="flex min-h-0 flex-1 flex-col gap-[clamp(8px,0.9vh,14px)] overflow-y-auto px-[var(--bp-gutter)] py-[clamp(14px,1.8vh,26px)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {piers && (
                  <Section title={tvs ? t("Pier apps") : null}>
                    {harbors.map((one) => (
                      <HarborRow
                        key={one.id}
                        harbor={one}
                        waiting={harbor.busy && target?.id === one.id}
                        onPick={() => {
                          if (busy) return;
                          SFX.click();
                          void harbor.pick(one);
                        }}
                      />
                    ))}
                    {harbors.length === 0 && (
                      <p role="status" className={text}>
                        {harbor.looking
                          ? t("Looking for other Pier apps…")
                          : t(
                              "No other Pier is open on this Wi-Fi. Open Pier on the other device. On a computer, also let other devices find it in Settings, Remotes.",
                            )}
                      </p>
                    )}
                  </Section>
                )}
                {tvs && (
                  <Section title={t("TVs and speakers")}>
                    {refusal && <p className={text}>{t(refusal.text, refusal.vars)}</p>}
                    {devices.length > 0 && subtitles && (
                      <p className={text}>{t("Subtitles don't go along to these.")}</p>
                    )}
                    {devices.map((one) => (
                      <TvRow
                        key={one.id}
                        device={one}
                        connecting={view.connecting === one.id}
                        onPick={() => {
                          if (busy) return;
                          SFX.click();
                          void tv.pick(one);
                        }}
                      />
                    ))}
                    {!refusal && devices.length === 0 && (
                      <p role="status" className={text}>
                        {view.looking
                          ? t("Looking for TVs…")
                          : t("No TV found. Check that it's on and on the same Wi-Fi.")}
                      </p>
                    )}
                  </Section>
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
                      harbor.look();
                      tv.look();
                    }}
                    className={`${btn} ${looking ? "opacity-45" : ""}`}
                  >
                    {t("Scan again")}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string | null; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-[clamp(8px,0.9vh,14px)] [&+&]:mt-[clamp(8px,1.2vh,18px)]">
      {title && <h3 className={S_LABEL}>{title}</h3>}
      {children}
    </section>
  );
}

function TvRow(props: { device: CastDevice; connecting: boolean; onPick: () => void }) {
  const { device, connecting, onPick } = props;
  const t = useBpT();
  const { kind, model, name, soundOnly } = device;
  const told = model.includes(KINDS[kind]) || model === name ? null : model;
  const what = model.includes(KINDS[kind]) && model !== name ? model : KINDS[kind];
  const parts = [what, told, soundOnly && t("Sound only")];
  const Icon = soundOnly ? Speaker : Tv;
  return (
    <ScreenRow
      name={name}
      detail={connecting ? t("Connecting…") : parts.filter(Boolean).join(" · ")}
      icon={<Icon size={22} strokeWidth={2.1} />}
      waiting={connecting}
      onPick={onPick}
    />
  );
}
