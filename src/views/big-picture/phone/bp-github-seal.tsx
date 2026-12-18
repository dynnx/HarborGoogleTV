import { useCallback, useRef, useState } from "react";
import { isAndroid } from "@/lib/platform";
import { lockSeal, passphraseLongEnough, startSealOver, unlockSeal } from "@/lib/cloud/sealed";
import { sealLine, useSealState } from "@/lib/cloud/use-github-account";
import { BpActionRow } from "../bp-action-row";
import { BpKeyboardSheet } from "../bp-keyboard-sheet";
import { useBpT } from "../bp-i18n";
import { setBpFocus } from "../use-bp-focus";
import { syncWithGitHubNow } from "./sync-host";

type Typing = "unlock" | "change" | null;

/**
 * The sync passphrase on a TV. Android brings up its own keyboard for the hidden field; elsewhere
 * the on-screen one types into it. Done hands it over.
 */
export function BpGitHubSeal({ first }: { first: number }) {
  const t = useBpT();
  const seal = useSealState();
  const [typing, setTyping] = useState<Typing>(null);
  const [words, setWords] = useState("");
  const field = useRef<HTMLInputElement | null>(null);
  const row = useRef<HTMLDivElement | null>(null);

  const start = (mode: Exclude<Typing, null>) => {
    setWords("");
    setTyping(mode);
    if (isAndroid()) field.current?.focus();
  };
  const done = useCallback(() => {
    const mode = typing;
    setTyping(null);
    setWords("");
    field.current?.blur();
    const target = row.current?.querySelector<HTMLElement>("[data-bp-focusable]");
    if (target) setBpFocus(target, { silent: true });
    if (!mode || !passphraseLongEnough(words)) return;
    void (mode === "change" ? startSealOver : unlockSeal)(words, syncWithGitHubNow);
  }, [typing, words]);

  const dots = words ? "•".repeat(words.length) : t("At least 8 characters");
  const ready = seal.kind === "ready";
  return (
    <div ref={row} className="contents">
      <input
        ref={field}
        type="password"
        tabIndex={-1}
        aria-label={t("Sync passphrase")}
        autoComplete="off"
        spellCheck={false}
        value={words}
        onChange={(event) => setWords(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") done();
        }}
        className="sr-only"
      />
      {ready && typing !== "change" ? (
        <>
          <BpActionRow
            index={first}
            restoreKey="github:seal"
            name={t("Sync passphrase")}
            note={sealLine(seal, t)}
            action={t("Lock")}
            onPress={lockSeal}
          />
          <BpActionRow
            index={first + 1}
            restoreKey="github:seal-change"
            name={t("Change passphrase")}
            note={t(
              "Your other devices ask for the new one before they bring keys and sign-ins again.",
            )}
            action={t("Change")}
            onPress={() => start("change")}
          />
        </>
      ) : (
        <BpActionRow
          index={first}
          restoreKey="github:seal"
          name={typing === "change" ? t("New sync passphrase") : t("Sync passphrase")}
          note={typing ? dots : sealLine(seal, t)}
          action={
            typing
              ? t("Done")
              : seal.unlocking
                ? t("Checking the passphrase…")
                : t("Enter passphrase")
          }
          busy={!typing && (seal.unlocking || seal.trouble === "unavailable")}
          onPress={() => (typing ? done() : start("unlock"))}
        />
      )}
      {!isAndroid() && (
        <BpKeyboardSheet
          open={typing !== null}
          onChar={(c) => setWords((held) => held + c)}
          onBackspace={() => setWords((held) => held.slice(0, -1))}
          onClear={() => setWords("")}
          onDone={done}
        />
      )}
    </div>
  );
}
