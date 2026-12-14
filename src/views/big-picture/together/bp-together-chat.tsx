import { useRef, useState } from "react";
import { useTogether } from "@/lib/together/provider";
import { personColor } from "@/lib/together/room-view";
import { useBpT } from "../bp-i18n";
import { BpOnboardField } from "../onboarding/bp-onboard-field";
import { setBpFocus } from "../use-bp-focus";
import { ActionRow, HEADING, NOTE, TogetherAction } from "./bp-together-parts";

const SHOWN = 8;

/** Takes two rows, from `firstRow` on: the rows of a page must count up without a gap. */
export function TogetherChat({ firstRow }: { firstRow: number }) {
  const t = useBpT();
  const { chat, sendChat, snapshot } = useTogether();
  const [draft, setDraft] = useState("");
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const text = draft.trim();
  const online = snapshot.state === "joined";
  const send = () => {
    if (!text || !online) return;
    sendChat(text);
    setDraft("");
  };
  // Always back to the field: there is nothing left to do on Send once it has sent.
  const pressSend = () => {
    send();
    const input = fieldRef.current?.querySelector("input");
    if (input) setBpFocus(input, { silent: true });
  };
  const recent = chat.slice(-SHOWN);
  return (
    <>
      <h2 className={HEADING}>{t("Chat")}</h2>
      {recent.length === 0 ? (
        <p className={NOTE}>{t("No messages yet.")}</p>
      ) : (
        <ul className="flex flex-col gap-[clamp(5px,0.8vh,11px)] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] p-[clamp(14px,1.8vh,26px)]">
          {recent.map((m, i) => (
            <li
              key={`${m.at}:${m.from}:${i}`}
              className="text-[clamp(15px,2vh,23px)] leading-snug text-ink"
            >
              <span
                className="me-[0.6em] font-bold"
                style={{
                  color: personColor(
                    m.name,
                    snapshot.participants.find((p) => p.id === m.from)?.color,
                  ),
                }}
              >
                {m.name}
              </span>
              <span className="[overflow-wrap:anywhere]">{m.text}</span>
            </li>
          ))}
        </ul>
      )}
      {!online && (
        <p role="status" className={NOTE}>
          {t("You can send messages again once the room is back.")}
        </p>
      )}
      <div ref={fieldRef} data-bp-rail-row={firstRow}>
        <BpOnboardField
          label={t("Say something")}
          value={draft}
          placeholder={t("Message to the room")}
          onChange={setDraft}
          onSubmit={send}
        />
      </div>
      <ActionRow index={firstRow + 1}>
        <TogetherAction label={t("Send")} onPress={pressSend} />
      </ActionRow>
    </>
  );
}
