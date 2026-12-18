import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Delete } from "lucide-react";
import { SFX } from "@/lib/sfx";
import type { ParsedInvite } from "@/lib/together/invite";
import { ROOM_CODE_LENGTH } from "@/lib/together/protocol";
import { useTogether } from "@/lib/together/provider";
import { addToCode, codeKeyRows, interpretRoomEntry } from "@/lib/together/room-entry";
import { BODY, TITLE } from "../bp-connect-parts";
import { useBpT } from "../bp-i18n";
import { BpOnboardField } from "../onboarding/bp-onboard-field";
import { setBpFocus } from "../use-bp-focus";
import { NOTE, PROBLEM } from "./bp-together-parts";

const COLUMNS = 8;
const KEY =
  "flex h-[clamp(50px,7.6vh,82px)] items-center justify-center rounded-[var(--bp-r-sm)] border border-[var(--bp-edge)] bg-[var(--bp-panel-2)] [[data-bp-studio]_&]:border-transparent text-[clamp(20px,3vh,36px)] font-semibold text-ink";

function Key({
  label,
  name,
  span = 1,
  disabled,
  autofocus,
  onPress,
  buttonRef,
}: {
  label: React.ReactNode;
  name: string;
  span?: number;
  disabled?: boolean;
  autofocus?: boolean;
  onPress: () => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      data-bp-focusable
      data-bp-key
      data-bp-autofocus={autofocus ? "true" : undefined}
      data-bp-restore-key={`together-key:${name}`}
      data-bp-disabled={disabled ? "true" : undefined}
      aria-disabled={disabled || undefined}
      aria-label={name}
      onClick={() => {
        if (disabled) return;
        SFX.click();
        onPress();
      }}
      className={`${KEY} ${disabled ? "opacity-45" : ""}`}
      style={{ gridColumn: `span ${span}` }}
    >
      {label}
    </button>
  );
}

export function BpTogetherCode({ onInvite }: { onInvite: (invite: ParsedInvite) => void }) {
  const t = useBpT();
  const { joinSession } = useTogether();
  const [code, setCode] = useState("");
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const joinRef = useRef<HTMLButtonElement | null>(null);
  const firstKeyRef = useRef<HTMLButtonElement | null>(null);
  const full = code.length === ROOM_CODE_LENGTH;

  // The last letter hands the ring to Join, so the whole code is typed without hunting for it.
  useEffect(() => {
    if (full && joinRef.current) setBpFocus(joinRef.current, { silent: true });
  }, [full]);

  const press = useCallback((c: string) => {
    setProblem(null);
    setCode((cur) => addToCode(cur, c));
  }, []);
  const erase = useCallback(() => setCode((cur) => cur.slice(0, -1)), []);
  const clear = () => {
    setCode("");
    if (firstKeyRef.current) setBpFocus(firstKeyRef.current, { silent: true });
  };

  // A keyboard, or a phone typing for the TV, can enter the code directly.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.activeElement?.tagName === "INPUT") return;
      if (!/^[a-z0-9]$/i.test(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      press(e.key);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [press]);

  const openLink = () => {
    const entry = interpretRoomEntry(link);
    if (entry.kind === "invite") onInvite(entry.invite);
    else if (entry.kind === "code") joinSession(entry.code);
    else setProblem(t("That isn't an invite link. Ask for a new one, or type the code instead."));
  };

  const keys = useMemo(() => codeKeyRows(COLUMNS).flat(), []);

  return (
    <div className="relative flex h-full gap-[clamp(26px,3.6vw,76px)] px-[var(--bp-gutter)] pb-[calc(var(--bp-hint-h)+12px)] pt-[calc(var(--bp-page-top)+14px)]">
      <div className="flex min-w-0 flex-1 flex-col gap-[clamp(14px,2.4vh,34px)]">
        <div className="flex flex-col gap-[6px]">
          <h1 className={TITLE}>{t("Join a room")}</h1>
          <p className={`${BODY} text-ink-subtle`}>
            {t("Type the code shown on the screen of whoever started the room.")}
          </p>
        </div>
        <div dir="ltr" role="status" aria-label={code} className="flex gap-[clamp(6px,0.7vw,14px)]">
          {Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => (
            <span
              key={i}
              className={`grid h-[clamp(70px,12vh,132px)] min-w-0 flex-1 place-items-center rounded-[var(--bp-r-md)] border-2 bg-[var(--bp-panel)] font-mono text-[clamp(38px,6.6vh,74px)] font-bold leading-none text-ink [[data-bp-studio]_&]:bg-[var(--bp-panel-2)] [[data-bp-studio]_&]:text-[clamp(32px,5.4vh,60px)] [[data-bp-studio]_&]:font-semibold ${
                i === code.length
                  ? "border-[var(--bp-focus-stroke)]"
                  : "border-[var(--bp-edge-2)] [[data-bp-studio]_&]:border-transparent"
              }`}
            >
              {code[i] ?? ""}
            </span>
          ))}
        </div>
        <p role="status" className={problem ? PROBLEM : NOTE}>
          {problem ?? t("Codes never use I, O, 0 or 1, so nothing can be mixed up.")}
        </p>
      </div>

      <div className="flex w-[min(52%,900px)] shrink-0 flex-col gap-[clamp(14px,2.2vh,30px)]">
        <div
          dir="ltr"
          data-bp-grid
          className="grid gap-[clamp(6px,0.6vw,12px)]"
          style={{ gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))` }}
        >
          {keys.map((c, i) => (
            <Key
              key={c}
              label={c}
              name={c}
              autofocus={i === 0}
              buttonRef={i === 0 ? firstKeyRef : undefined}
              onPress={() => press(c)}
            />
          ))}
          <Key
            label={<Delete size={26} strokeWidth={2.1} />}
            name={t("Backspace")}
            span={2}
            onPress={erase}
          />
          <Key label={t("Clear")} name={t("Clear")} span={2} onPress={clear} />
          <Key
            label={t("Join")}
            name={t("Join")}
            span={4}
            disabled={!full}
            buttonRef={joinRef}
            onPress={() => joinSession(code)}
          />
        </div>
        <BpOnboardField
          label={t("Or an invite link")}
          value={link}
          placeholder="https://…"
          onChange={(next) => {
            setLink(next);
            setProblem(null);
          }}
          onSubmit={openLink}
        />
      </div>
    </div>
  );
}
