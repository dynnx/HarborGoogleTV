import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SFX } from "@/lib/sfx";
import {
  dismissTvUpdate,
  hideTvUpdatePrompt,
  startTvUpdate,
  tvUpdateBusy,
  useTvUpdate,
} from "@/lib/tv-update/store";
import { pushBpBack } from "./bp-back";
import { useBpT } from "./bp-i18n";
import { bpUpdateShare, bpUpdateStatus, bpUpdateVersion } from "./bp-update-text";
import { BpsButton, BpsDialog, BpsProgress, useBpStudio } from "./studio";
import { currentBpFocus, setBpFocus } from "./use-bp-focus";

const BTN =
  "h-[clamp(56px,6.6vh,72px)] flex-1 rounded-[var(--bp-r-xs)] border text-[clamp(17px,2.2vh,22px)] font-bold text-ink";

/** Plain text from release notes written in Markdown, cut to a few lines. */
function shortNotes(notes: string): string {
  const text = notes
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/[#*_`>]+/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 5)
    .join("\n");
  return text.length > 320 ? `${text.slice(0, 317)}…` : text;
}

/** Offers a found update over whatever screen is open. Never shown during playback. */
export function BpUpdateDialog() {
  const t = useBpT();
  const studio = useBpStudio();
  const s = useTvUpdate();
  const [started, setStarted] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const root = document.querySelector<HTMLElement>("[data-bp-root]");
  const busy = tvUpdateBusy(s);
  const failed = s.install.kind === "failed";
  const phase = !started ? "offer" : failed ? "failed" : "progress";

  // The Studio dialog handles Back itself.
  useEffect(() => {
    if (studio) return;
    return pushBpBack(() => {
      if (started) hideTvUpdatePrompt();
      else dismissTvUpdate();
      return true;
    });
  }, [started, studio]);

  useEffect(() => {
    const prev = currentBpFocus(root);
    return () => {
      if (prev?.isConnected) setBpFocus(prev, { silent: true });
    };
    // The opener is remembered once, when the dialog appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The buttons change with the phase, so the ring moves with them.
  useEffect(() => {
    const el = panelRef.current?.querySelector<HTMLElement>("[data-bp-focusable]");
    if (el) setBpFocus(el, { silent: true });
  }, [phase]);

  if (!root || !s.update) return null;
  const status = started ? bpUpdateStatus(s, t) : null;
  const notes = shortNotes(s.update.notes);

  const begin = () => {
    setStarted(true);
    startTvUpdate();
  };
  const start = () => {
    SFX.click();
    begin();
  };

  if (studio) {
    const share = started ? bpUpdateShare(s) : null;
    return createPortal(
      <div ref={panelRef}>
        <BpsDialog
          title={s.update.prerelease ? t("Beta update available") : t("Update available")}
          width="600px"
          onClose={started ? hideTvUpdatePrompt : dismissTvUpdate}
          description={
            <>
              <p>
                {t("Harbor {version} is ready. You have {current}.", {
                  version: bpUpdateVersion(s),
                  current: s.current,
                })}
              </p>
              {notes && !started && (
                <p className="mt-[clamp(10px,1.6vh,20px)] max-h-[26vh] overflow-hidden text-[0.94em]">
                  {notes}
                </p>
              )}
              {status && (
                <p
                  aria-live="polite"
                  className={`mt-[clamp(10px,1.6vh,20px)] font-medium ${failed ? "text-danger" : "text-ink"}`}
                >
                  {status}
                </p>
              )}
              {share !== null && (
                <BpsProgress value={share} className="mt-[clamp(10px,1.6vh,20px)] rounded-full" />
              )}
            </>
          }
          actions={
            phase === "offer" ? (
              <>
                <BpsButton key="update" tone="primary" onSelect={begin}>
                  {t("Update now")}
                </BpsButton>
                <BpsButton key="later" onSelect={dismissTvUpdate}>
                  {t("Later")}
                </BpsButton>
              </>
            ) : (
              <>
                {failed && (
                  <BpsButton key="again" tone="primary" onSelect={begin}>
                    {t("Try again")}
                  </BpsButton>
                )}
                <BpsButton key="close" onSelect={hideTvUpdatePrompt}>
                  {busy ? t("Keep going in the background") : t("Close")}
                </BpsButton>
              </>
            )
          }
        />
      </div>,
      root,
    );
  }

  return createPortal(
    <div
      role="dialog"
      aria-label={t("Update available")}
      data-bp-dialog
      className="absolute inset-0 z-[70] flex items-center justify-center bg-[color-mix(in_oklab,var(--bp-void)_78%,transparent)] [animation:bp-fade_var(--bp-dur)_var(--bp-ease)_backwards] motion-reduce:[animation:none]"
    >
      <div
        ref={panelRef}
        className="flex w-[min(84vw,620px)] flex-col gap-[clamp(18px,2.4vh,32px)] rounded-[var(--bp-r-sm)] bg-[var(--bp-panel)] p-[clamp(26px,3vw,46px)]"
      >
        <div className="flex flex-col gap-[clamp(6px,0.9vh,13px)]">
          <h2 className="font-display text-[clamp(28px,3.6vh,38px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
            {s.update.prerelease ? t("Beta update available") : t("Update available")}
          </h2>
          <p className="text-[clamp(17px,2.2vh,22px)] leading-relaxed text-ink-subtle">
            {t("Harbor {version} is ready. You have {current}.", {
              version: bpUpdateVersion(s),
              current: s.current,
            })}
          </p>
          {notes && !started && (
            <p className="max-h-[22vh] overflow-hidden whitespace-pre-line break-words text-[clamp(15px,1.9vh,19px)] leading-snug text-ink-subtle">
              {notes}
            </p>
          )}
          {status && (
            <p
              aria-live="polite"
              className="text-[clamp(17px,2.2vh,22px)] font-semibold leading-snug text-ink"
            >
              {status}
            </p>
          )}
        </div>
        <div
          data-bp-row
          data-bp-scroll-x
          style={{ paddingInline: 0, marginInline: 0 }}
          className="flex gap-[clamp(9px,0.9vw,16px)]"
        >
          {phase === "offer" ? (
            <>
              <button
                type="button"
                data-bp-focusable
                data-bp-chip
                onClick={start}
                className={`${BTN} border-transparent bg-[var(--bp-on)]`}
              >
                {t("Update now")}
              </button>
              <button
                type="button"
                data-bp-focusable
                data-bp-chip
                onClick={() => {
                  SFX.close();
                  dismissTvUpdate();
                }}
                className={`${BTN} border-[var(--bp-edge-2)]`}
              >
                {t("Later")}
              </button>
            </>
          ) : (
            <>
              {failed && (
                <button
                  type="button"
                  data-bp-focusable
                  data-bp-chip
                  onClick={start}
                  className={`${BTN} border-transparent bg-[var(--bp-on)]`}
                >
                  {t("Try again")}
                </button>
              )}
              <button
                type="button"
                data-bp-focusable
                data-bp-chip
                onClick={() => {
                  SFX.close();
                  hideTvUpdatePrompt();
                }}
                className={`${BTN} border-[var(--bp-edge-2)]`}
              >
                {busy ? t("Keep going in the background") : t("Close")}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    root,
  );
}
