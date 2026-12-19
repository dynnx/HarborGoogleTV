import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { useSettings } from "@/lib/settings";
import { subling, type SublingSignIn, type SublingSync } from "@/lib/subling/tv/engine";
import { useSublingSession } from "@/lib/subling/tv/session";
import { QR_DARK, QR_LIGHT } from "@/lib/tv-handoff/handoff-qr";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { SL_TEXT, SlButtons, SlPage, SlRow, SlRows } from "./bp-subling-parts";

/** Settings > Subling > Sync: Subling's own sync, through the viewer's GitHub account. */
export function BpSublingSync({ onBack }: { onBack: () => void }) {
  const t = useBpT();
  const { settings, update } = useSettings();
  const [synced, setSynced] = useState(0);
  useSublingSession(true, settings, update, synced);
  const [status, setStatus] = useState<SublingSync | null>(null);
  const [signIn, setSignIn] = useState<SublingSignIn | null>(null);
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const look = useCallback(async () => {
    try {
      setStatus(await subling.sync.status());
    } catch {
      setError(t("Subling did not answer. Go back and try again."));
    }
  }, [t]);
  useEffect(() => void look(), [look]);

  const run = async (job: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      await look();
    }
  };

  // Waits for the viewer to type the code on their phone.
  useEffect(() => {
    if (!signIn) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    let missed = 0;
    const wait = (seconds: number) => {
      timer = setTimeout(() => {
        subling.sync.poll(signIn.id).then(
          async (got) => {
            if (!live) return;
            if (!got.done) return wait(got.interval ?? seconds);
            setSignIn(null);
            await subling.sync.now().catch(() => {});
            setSynced((n) => n + 1);
            await look();
          },
          (e: unknown) => {
            if (!live) return;
            const text = e instanceof Error ? e.message : String(e);
            // A dropped connection is worth another try; GitHub's own answer is final.
            missed += 1;
            if (missed < 5 && !/ended|expired|cancelled|GitHub said/.test(text)) {
              return wait(seconds);
            }
            setSignIn(null);
            setError(text);
          },
        );
      }, seconds * 1000);
    };
    wait(signIn.interval || 5);
    void QRCode.toDataURL(signIn.url, {
      margin: 1,
      width: 420,
      errorCorrectionLevel: "M",
      color: { dark: QR_DARK, light: QR_LIGHT },
    })
      .then((png) => live && setQr(png))
      .catch(() => {});
    const back = pushBpBack(() => {
      setSignIn(null);
      return true;
    });
    return () => {
      live = false;
      clearTimeout(timer);
      back();
      void subling.sync.cancel(signIn.id).catch(() => {});
    };
  }, [signIn, look]);

  const when = status?.lastSync
    ? new Intl.DateTimeFormat(settings.uiLanguage, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(status.lastSync)
    : t("Never");

  if (signIn) {
    return (
      <SlPage
        title={t("Sign in with GitHub")}
        back={t("Sync")}
        onBack={() => setSignIn(null)}
        ready="code"
      >
        <div className="flex items-center gap-[clamp(24px,3vw,56px)]">
          {qr && (
            <span className="shrink-0 rounded-[12px] bg-white p-[10px]">
              <img src={qr} alt="" className="h-[clamp(180px,32vh,360px)] w-auto" />
            </span>
          )}
          <div className="flex flex-col gap-[1.6vh]">
            <p className={SL_TEXT}>
              {t("Open {address} on your phone and type this code.", {
                address: signIn.url.replace(/^https:\/\//, ""),
              })}
            </p>
            <p className="font-mono text-[clamp(32px,7vh,80px)] font-semibold tracking-[0.06em] text-ink">
              {signIn.code}
            </p>
            <p className={SL_TEXT}>{t("This page goes on by itself when you are done.")}</p>
          </div>
        </div>
        <SlButtons list={[{ label: t("Cancel"), main: true, onPress: () => setSignIn(null) }]} />
      </SlPage>
    );
  }

  return (
    <SlPage
      title={t("Sync")}
      subtitle={
        status?.connected
          ? t("Signed in to GitHub as {name}. Last synced: {when}", {
              name: status.login ?? "",
              when,
            })
          : t("Your words, cards and languages, the same on every device where you use Subling.")
      }
      onBack={onBack}
      ready={status ? String(status.connected) : false}
    >
      {error || status?.lastError ? (
        <p role="status" className={SL_TEXT}>
          {error || status?.lastError}
        </p>
      ) : null}
      {status && (
        <SlRows>
          {status.connected ? (
            <>
              <SlRow
                id="sync-now"
                title={busy ? t("Syncing…") : t("Sync now")}
                autofocus
                onPress={() =>
                  void run(async () => {
                    await subling.sync.now();
                    setSynced((n) => n + 1);
                  })
                }
              />
              <SlRow
                id="sync-off"
                title={t("Disconnect GitHub")}
                detail={t("Your words stay on this TV.")}
                onPress={() => void run(subling.sync.disconnect)}
              />
            </>
          ) : (
            <SlRow
              id="sync-in"
              title={busy ? t("Getting a code…") : t("Sign in with GitHub")}
              detail={t("Pier shows a code that you type on your phone.")}
              autofocus
              onPress={() => void run(async () => setSignIn(await subling.sync.signIn()))}
            />
          )}
        </SlRows>
      )}
    </SlPage>
  );
}
