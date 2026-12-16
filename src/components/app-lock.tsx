import { invoke, isTauri } from "@tauri-apps/api/core";
import { Lock } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ParentalPinModal } from "@/components/parental-pin-modal";
import { useT } from "@/lib/i18n";
import { useParental } from "@/lib/parental";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";

/** Harbor may be out of sight this long before it asks again. */
const AWAY_MS = 60_000;

let canAsk: Promise<boolean> | null = null;

/** Whether this Mac can ask for a fingerprint or its password. */
export function systemUnlockAvailable(): Promise<boolean> {
  canAsk ??= isTauri()
    ? invoke<boolean>("unlock_available").catch(() => false)
    : Promise.resolve(false);
  return canAsk;
}

/** Covers Harbor when it opens, and after a while out of sight, until its owner is back. */
export function AppLock() {
  const t = useT();
  const { settings } = useSettings();
  const { hasPin, unlock } = useParental();
  const { activeProfile } = useProfiles();
  const wanted = settings.appLock;
  const [locked, setLocked] = useState(wanted);
  const [system, setSystem] = useState<boolean | null>(null);
  const [typing, setTyping] = useState(false);
  const asking = useRef(false);
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    void systemUnlockAvailable().then(setSystem);
  }, []);

  useEffect(() => {
    if (!wanted) {
      setLocked(false);
      return;
    }
    const changed = () => {
      if (document.hidden) {
        hiddenAt.current ??= Date.now();
        return;
      }
      const since = hiddenAt.current;
      hiddenAt.current = null;
      // Something that plays on while the window is away is not "left alone".
      const playing = [...document.querySelectorAll("video")].some((video) => !video.paused);
      if (since !== null && Date.now() - since > AWAY_MS && !playing) setLocked(true);
    };
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, [wanted]);

  // With no way to open it again there is nothing to lock.
  const shut = locked && wanted && !!activeProfile && (system !== false || hasPin);

  const ask = useCallback(() => {
    if (asking.current) return;
    if (!system) {
      setTyping(true);
      return;
    }
    asking.current = true;
    void invoke<boolean>("unlock_ask", { reason: t("open Harbor") })
      .then((ok) => {
        if (ok) setLocked(false);
      })
      .catch(() => {})
      .finally(() => {
        asking.current = false;
      });
  }, [system, t]);

  useEffect(() => {
    if (shut && system !== null) ask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shut, system]);

  useEffect(() => {
    if (!shut) return;
    // Nothing behind the cover may be used from the keyboard.
    const stop = (event: KeyboardEvent) => {
      const inside = (event.target as HTMLElement | null)?.closest?.("[data-app-lock],[role=dialog]");
      if (!inside && !typing) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", stop, true);
    return () => window.removeEventListener("keydown", stop, true);
  }, [shut, typing]);

  if (!shut) return null;
  const button =
    "h-11 rounded-full px-6 text-[14.5px] font-semibold transition-opacity hover:opacity-90";
  return createPortal(
    <>
      <div
        data-app-lock
        data-tauri-drag-region
        className="fixed inset-0 z-[9000] flex flex-col items-center justify-center gap-5 bg-canvas text-center"
      >
        <span className="flex h-16 w-16 items-center justify-center rounded-full border border-edge-soft bg-elevated/60 text-ink-muted">
          <Lock size={26} strokeWidth={1.8} aria-hidden />
        </span>
        <p className="text-[16px] text-ink-muted">{t("Harbor is locked")}</p>
        <div className="flex gap-3">
          {system && (
            <button type="button" autoFocus onClick={ask} className={`${button} bg-ink text-canvas`}>
              {t("Unlock")}
            </button>
          )}
          {hasPin && (
            <button
              type="button"
              autoFocus={!system}
              onClick={() => setTyping(true)}
              className={`${button} ${system ? "bg-elevated text-ink" : "bg-ink text-canvas"}`}
            >
              {t("Enter PIN")}
            </button>
          )}
        </div>
      </div>
      {typing && hasPin && (
        <ParentalPinModal
          mode={{
            kind: "unlock",
            onCancel: () => setTyping(false),
            onUnlock: () => {
              setTyping(false);
              setLocked(false);
            },
          }}
          verify={unlock}
          reason={t("Harbor is locked")}
          onTop
        />
      )}
    </>,
    document.body,
  );
}
