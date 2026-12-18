import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isNuvioProviderActive } from "@/lib/active-profile-id";
import { followThemesUnlessTold } from "@/lib/tv-link/theme-host";
import { GITHUB_DEVICE_PAGE, gitHubHosts } from "./config";
import { GitHub } from "./github";
import { sealState, subscribeSeal, type SealState } from "./sealed";
import { sendToGitHub } from "./send";
import { cloudState, signedIn, subscribeCloud, type CloudState } from "./session";
import { SignInError, signInWithGitHub, type SignInTrouble } from "./sign-in";

export type SignInStep =
  | { kind: "idle" }
  | { kind: "starting" }
  | { kind: "code"; code: string; page: string }
  | { kind: "failed"; why: SignInTrouble };

export function useCloudState(): CloudState {
  return useSyncExternalStore(subscribeCloud, cloudState, cloudState);
}

export function useGitHubSignIn() {
  const [step, setStep] = useState<SignInStep>({ kind: "idle" });
  const round = useRef(0);

  const cancel = useCallback(() => {
    round.current += 1;
    setStep({ kind: "idle" });
  }, []);
  useEffect(() => () => void (round.current += 1), []);

  const start = useCallback(async () => {
    const mine = ++round.current;
    const stopped = () => round.current !== mine;
    setStep({ kind: "starting" });
    try {
      const { user, token } = await signInWithGitHub(new GitHub(sendToGitHub, gitHubHosts()), {
        stopped,
        onCode: (code) => setStep({ kind: "code", code: code.userCode, page: GITHUB_DEVICE_PAGE }),
      });
      followThemesUnlessTold();
      signedIn(user, token);
      setStep({ kind: "idle" });
    } catch (error) {
      if (stopped()) return;
      setStep({ kind: "failed", why: error instanceof SignInError ? error.why : "failed" });
    }
  }, []);

  return { step, start, cancel };
}

export const signInWords: Record<SignInTrouble, string> = {
  expired: "That code has run out. Try again for a new one.",
  denied: "GitHub says the sign-in was turned down.",
  offline: "GitHub can't be reached. Check the connection and try again.",
  failed: "The sign-in didn't work. Try again.",
  stopped: "",
};

/** One line on how the sync is doing, in the words of `t`. */
export function cloudLine(
  state: CloudState,
  t: (text: string, values?: Record<string, string>) => string,
): string {
  if (state.trouble === "signin") return t("GitHub wants you to sign in again.");
  if (state.trouble === "damaged")
    return t("The sync file on GitHub can't be read, so it is left alone.");
  if (state.trouble === "busy") return t("GitHub asks for a break. Harbor tries again by itself.");
  if (state.trouble === "failed")
    return t("The last sync didn't work. Harbor tries again by itself.");
  if (isNuvioProviderActive())
    return t("Only profiles are synced while Nuvio is your account provider.");
  if (state.working && !state.syncedAt) return t("Syncing…");
  if (!state.syncedAt) return t("Not synced yet.");
  return t("Last synced {when}", {
    when: new Date(state.syncedAt).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }),
  });
}

export function useSealState(): SealState {
  return useSyncExternalStore(subscribeSeal, sealState, sealState);
}

/** One line on the sync passphrase on this device, in the words of `t`. */
export function sealLine(state: SealState, t: (text: string) => string): string {
  if (state.trouble === "unavailable")
    return t("This page can't lock keys. Use the Harbor app, or open this page over https.");
  if (state.unlocking) return t("Checking the passphrase…");
  if (state.trouble === "offline")
    return t("GitHub can't be reached. Check the connection and try again.");
  if (state.kind === "ready")
    return state.trouble === "unopenable"
      ? t("Something on GitHub doesn't open with this passphrase, so it is left alone.")
      : t("Keys, sign-ins, PINs and addons sync, locked with your passphrase.");
  if (state.kind === "wrong") return t("That passphrase doesn't open what is on GitHub.");
  if (state.kind === "changed")
    return t("The passphrase was changed on another device. Enter the new one.");
  return t("Enter your sync passphrase to bring keys and sign-ins.");
}

export const SEAL_ABOUT =
  "The first device you enter it on sets it. It never leaves your devices, and nobody can get it back for you.";
export const KEYS_LOCKED =
  "Addons, keys, sign-ins and PINs sync only between devices where you entered the same sync passphrase, your iPhone too. Enter it on each one.";
