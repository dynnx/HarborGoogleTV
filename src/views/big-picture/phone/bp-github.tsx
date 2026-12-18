import { useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Smartphone } from "lucide-react";
import { canReachGitHub } from "@/lib/cloud/send";
import { signOutOfGitHub } from "@/lib/cloud/session";
import {
  cloudLine,
  KEYS_LOCKED,
  signInWords,
  useCloudState,
  useGitHubSignIn,
} from "@/lib/cloud/use-github-account";
import { buildHandoffQr, QR_DARK, QR_LIGHT } from "@/lib/tv-handoff/handoff-qr";
import { setThemeFollows, subscribeThemeFollows, themeFollows } from "@/lib/tv-link/theme-host";
import { BpActionRow } from "../bp-action-row";
import { BpConfirm } from "../bp-confirm";
import { BODY, BpConnectQr, TITLE } from "../bp-connect-parts";
import { useBpT } from "../bp-i18n";
import { BpGitHubSeal } from "./bp-github-seal";
import { syncWithGitHubNow } from "./sync-host";

/** Signing in on a TV: the phone does the typing. */
export function BpGitHub() {
  const t = useBpT();
  const state = useCloudState();
  const { step, start, cancel } = useGitHubSignIn();
  const follows = useSyncExternalStore(subscribeThemeFollows, themeFollows, themeFollows);
  const [asking, setAsking] = useState(false);
  const root = document.querySelector("[data-bp-root]");
  const page = step.kind === "code" ? step.page : null;
  const qr = useMemo(() => (page ? buildHandoffQr(page) : null), [page]);
  const reachable = canReachGitHub();
  const signedIn = state.user && state.trouble !== "signin";

  return (
    <div className="relative flex h-full flex-col pt-[var(--bp-page-top)]">
      <div
        data-bp-scroll-y
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[calc(var(--bp-hint-h)+24px)] pt-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex flex-col gap-[clamp(8px,1.1vh,15px)]">
          <div className="flex flex-col gap-[6px] pb-[clamp(8px,1.2vh,16px)]">
            <h1 className={TITLE}>{t("Your Harbor account")}</h1>
            <p className={`${BODY} max-w-[72ch] text-ink-subtle`}>
              {t(
                "Your profiles, settings, themes, teams and lists stay the same on all your devices.",
              )}
            </p>
          </div>

          {signedIn ? (
            <>
              <BpActionRow
                index={0}
                restoreKey="github:now"
                name={state.user!.name ?? state.user!.login}
                note={cloudLine(state, t)}
                action={state.working ? t("Syncing…") : t("Sync now")}
                onPress={() => void syncWithGitHubNow()}
              />
              <BpActionRow
                index={1}
                restoreKey="github:theme"
                name={t("Use the same theme on all devices")}
                note={t("Turn it off here to give this device a look of its own.")}
                action={follows ? t("Turn off") : t("Turn on")}
                onPress={() => setThemeFollows(!follows)}
              />
              <BpGitHubSeal first={2} />
              <BpActionRow
                index={4}
                restoreKey="github:out"
                name={t("Sign out")}
                note={t(
                  "Everything stays on this device. It just stops following your other ones.",
                )}
                action={t("Sign out")}
                onPress={() => setAsking(true)}
              />
            </>
          ) : step.kind === "code" ? (
            <>
              <BpConnectQr
                qr={qr}
                codeDisplay={step.code}
                note={t("Scan this, or open github.com/login/device, and enter the code.")}
                idleLabel={t("Getting a code ready…")}
                icon={<Smartphone size={44} strokeWidth={1.6} className="text-ink-subtle" />}
                light={QR_LIGHT}
                dark={QR_DARK}
                qrLabel={t("Address of GitHub's sign-in page")}
              />
              <BpActionRow
                index={0}
                restoreKey="github:cancel"
                name={t("Waiting for GitHub")}
                note={t("Harbor goes on by itself once GitHub has said yes.")}
                action={t("Cancel")}
                onPress={cancel}
              />
            </>
          ) : (
            <>
              <BpActionRow
                index={0}
                restoreKey="github:in"
                name={t("Sign in with GitHub")}
                note={
                  !reachable
                    ? t("Signing in works in the Harbor app, not on this web page.")
                    : step.kind === "failed"
                      ? t(signInWords[step.why])
                      : state.user
                        ? t("GitHub wants you to sign in again.")
                        : t("Shows a code to enter on your phone.")
                }
                action={step.kind === "starting" ? t("Getting a code…") : t("Show code")}
                busy={!reachable || step.kind === "starting"}
                onPress={() => void start()}
              />
            </>
          )}
          <p className={`${BODY} max-w-[72ch] pt-[10px] text-ink-subtle`}>{t(KEYS_LOCKED)}</p>
        </div>
      </div>
      {asking &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Sign out of GitHub?")}
            body={t("Everything stays on this device. It just stops following your other ones.")}
            cancelLabel={t("Cancel")}
            confirmLabel={t("Sign out")}
            onCancel={() => setAsking(false)}
            onConfirm={() => {
              setAsking(false);
              signOutOfGitHub();
            }}
          />,
          root,
        )}
    </div>
  );
}
