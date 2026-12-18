import { useState, useSyncExternalStore } from "react";
import { copyText } from "@/lib/clipboard-text";
import { canReachGitHub } from "@/lib/cloud/send";
import { lockSeal, passphraseLongEnough, startSealOver, unlockSeal } from "@/lib/cloud/sealed";
import { signOutOfGitHub } from "@/lib/cloud/session";
import {
  cloudLine,
  KEYS_LOCKED,
  SEAL_ABOUT,
  sealLine,
  signInWords,
  useCloudState,
  useGitHubSignIn,
  useSealState,
} from "@/lib/cloud/use-github-account";
import { useT } from "@/lib/i18n";
import { setThemeFollows, subscribeThemeFollows, themeFollows } from "@/lib/tv-link/theme-host";
import { openUrl } from "@/lib/window";
import { syncWithGitHubNow } from "@/views/big-picture/phone/sync-host";
import {
  ModalButton,
  ROW_ACTION,
  ROW_ACTION_PRIMARY,
  ROW_DESC,
  SettingGroup,
  SettingsModal,
} from "@/views/settings/kit";
import { ToggleRow } from "@/views/settings/shared";

const PASS_FIELD =
  "h-11 w-full max-w-[360px] min-w-0 rounded-[10px] border border-edge-soft bg-elevated px-4 text-[16.5px] text-ink outline-none placeholder:text-ink-subtle/55 focus-visible:border-edge focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** The account that keeps all Harbors of one person alike. In Settings and in its own window. */
export function GitHubAccount() {
  const state = useCloudState();
  return state.user && state.trouble !== "signin" ? <SignedIn /> : <SignedOut />;
}

function SignedOut() {
  const t = useT();
  const { step, start, cancel } = useGitHubSignIn();
  const { user } = useCloudState();
  const [copied, setCopied] = useState(false);

  if (step.kind === "code")
    return (
      <div className="flex flex-col items-start gap-5" role="status">
        <p className="text-[16px] leading-[25px] text-ink-muted">
          {t("Enter this code at github.com/login/device")}
        </p>
        <p className="select-all font-mono text-[40px] font-semibold leading-none tracking-[0.12em] text-ink">
          {step.code}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={ROW_ACTION_PRIMARY}
            onClick={() => {
              // Copied first: a page that has lost the focus to GitHub's may not copy any more.
              void copyText(step.code).then((done) => {
                setCopied(done);
                openUrl(step.page);
              });
            }}
          >
            {t("Copy code and open GitHub")}
          </button>
          <button type="button" className={ROW_ACTION} onClick={cancel}>
            {t("Cancel")}
          </button>
        </div>
        <p className={ROW_DESC}>
          {copied
            ? t("Copied. Paste it on GitHub; Harbor goes on by itself.")
            : t("Harbor goes on by itself once GitHub has said yes.")}
        </p>
      </div>
    );

  const reachable = canReachGitHub();
  return (
    <div className="flex flex-col items-start gap-5">
      <p className="max-w-[56ch] text-[16px] leading-[25px] text-ink-muted">
        {user
          ? t("GitHub wants you to sign in again.")
          : t(
              "Sign in once on each device and your profiles, settings, themes, teams and lists stay the same on all of them.",
            )}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={ROW_ACTION_PRIMARY}
          disabled={step.kind === "starting" || !reachable}
          onClick={() => void start()}
        >
          {step.kind === "starting" ? t("Getting a code…") : t("Sign in with GitHub")}
        </button>
        {user && (
          <button type="button" className={ROW_ACTION} onClick={signOutOfGitHub}>
            {t("Sign out")}
          </button>
        )}
      </div>
      {step.kind === "failed" && (
        <p role="alert" className="text-[15px] leading-[22px] text-danger">
          {t(signInWords[step.why])}
        </p>
      )}
      <p className={`max-w-[62ch] ${ROW_DESC}`}>
        {reachable
          ? `${t("Everything is kept in a secret gist of your own GitHub account.")} ${t(KEYS_LOCKED)}`
          : t("Signing in works in the Harbor app, not on this web page.")}
      </p>
    </div>
  );
}

function SignedIn() {
  const t = useT();
  const state = useCloudState();
  const follows = useSyncExternalStore(subscribeThemeFollows, themeFollows, themeFollows);
  const [asking, setAsking] = useState(false);
  const user = state.user!;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-4">
        {user.picture ? (
          <img
            src={user.picture}
            alt=""
            referrerPolicy="no-referrer"
            className="h-14 w-14 shrink-0 rounded-full bg-elevated object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-elevated text-[22px] font-semibold uppercase text-ink"
          >
            {user.login.slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[18px] font-semibold text-ink">{user.name ?? user.login}</p>
          <p role="status" className={`${ROW_DESC} ${state.trouble ? "!text-danger" : ""}`}>
            {cloudLine(state, t)}
          </p>
        </div>
        <button
          type="button"
          className={ROW_ACTION}
          disabled={state.working}
          onClick={() => void syncWithGitHubNow()}
        >
          {state.working ? t("Syncing…") : t("Sync now")}
        </button>
        <button type="button" className={ROW_ACTION} onClick={() => setAsking(true)}>
          {t("Sign out")}
        </button>
      </div>
      <SettingGroup>
        <ToggleRow
          label={t("Use the same theme on all devices")}
          sub={t("Turn it off here to give this device a look of its own.")}
          value={follows}
          onChange={setThemeFollows}
        />
      </SettingGroup>
      <SealSection />
      {asking && (
        <SettingsModal
          open
          onClose={() => setAsking(false)}
          title={t("Sign out of GitHub?")}
          sub={t("Everything stays on this device. It just stops following your other ones.")}
          actions={
            <div className="flex items-center gap-2">
              <ModalButton ghost onClick={() => setAsking(false)}>
                {t("Cancel")}
              </ModalButton>
              <ModalButton
                onClick={() => {
                  setAsking(false);
                  signOutOfGitHub();
                }}
              >
                {t("Sign out")}
              </ModalButton>
            </div>
          }
        >
          {null}
        </SettingsModal>
      )}
    </div>
  );
}

/** The sync passphrase: keys and sign-ins go to GitHub only inside a box it locks. */
function SealSection() {
  const t = useT();
  const seal = useSealState();
  const [words, setWords] = useState("");
  const [changing, setChanging] = useState(false);
  const [next, setNext] = useState("");
  const ready = seal.kind === "ready";
  const trouble =
    seal.trouble === "unavailable" || seal.trouble === "offline" || seal.kind === "wrong";
  const unlock = () => {
    if (!passphraseLongEnough(words)) return;
    void unlockSeal(words, syncWithGitHubNow);
    setWords("");
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-[16px] font-semibold text-ink">{t("Sync passphrase")}</p>
      <p
        role="status"
        className={`max-w-[62ch] ${ROW_DESC} ${trouble || seal.trouble === "unopenable" ? "!text-danger" : ""}`}
      >
        {sealLine(seal, t)}
      </p>
      {ready ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={ROW_ACTION} onClick={() => setChanging(true)}>
            {t("Change passphrase")}
          </button>
          <button type="button" className={ROW_ACTION} onClick={lockSeal}>
            {t("Lock")}
          </button>
        </div>
      ) : (
        <form
          className="flex w-full flex-wrap items-center gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            unlock();
          }}
        >
          <input
            type="password"
            value={words}
            onChange={(event) => setWords(event.target.value)}
            placeholder={t("At least 8 characters")}
            aria-label={t("Sync passphrase")}
            autoComplete="off"
            spellCheck={false}
            className={PASS_FIELD}
          />
          <button
            type="submit"
            className={ROW_ACTION_PRIMARY}
            disabled={
              seal.unlocking || seal.trouble === "unavailable" || !passphraseLongEnough(words)
            }
          >
            {seal.unlocking ? t("Checking the passphrase…") : t("Unlock")}
          </button>
        </form>
      )}
      <p className={`max-w-[62ch] ${ROW_DESC}`}>
        {ready ? t(KEYS_LOCKED) : `${t(KEYS_LOCKED)} ${t(SEAL_ABOUT)}`}
      </p>
      {changing && (
        <SettingsModal
          open
          onClose={() => setChanging(false)}
          title={t("Change the sync passphrase?")}
          sub={t(
            "Your other devices ask for the new one before they bring keys and sign-ins again.",
          )}
          actions={
            <div className="flex items-center gap-2">
              <ModalButton ghost onClick={() => setChanging(false)}>
                {t("Cancel")}
              </ModalButton>
              <ModalButton
                onClick={() => {
                  if (!passphraseLongEnough(next)) return;
                  void startSealOver(next, syncWithGitHubNow);
                  setNext("");
                  setChanging(false);
                }}
              >
                {t("Change passphrase")}
              </ModalButton>
            </div>
          }
        >
          <input
            type="password"
            value={next}
            onChange={(event) => setNext(event.target.value)}
            placeholder={t("At least 8 characters")}
            aria-label={t("New sync passphrase")}
            autoComplete="off"
            spellCheck={false}
            className={PASS_FIELD}
          />
        </SettingsModal>
      )}
    </div>
  );
}
