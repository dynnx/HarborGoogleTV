import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSettings } from "@/lib/settings";
import { emitTogetherInvite, type ParsedInvite } from "@/lib/together/invite";
import { useTogether } from "@/lib/together/provider";
import { relayHost } from "@/lib/together/room-entry";
import { pushBpBack } from "../bp-back";
import { BpConfirm } from "../bp-confirm";
import { useBpT } from "../bp-i18n";
import { setBpFocus } from "../use-bp-focus";
import { BpTogetherCode } from "./bp-together-code";
import { BpTogetherLobby } from "./bp-together-lobby";
import { BpTogetherRelay } from "./bp-together-relay";
import { BpTogetherRoom } from "./bp-together-room";

type Step = "lobby" | "code" | "relay";

/** Where the ring goes when a step closes: the tile that opened it. */
const OPENED_BY: Record<Step, string | null> = {
  lobby: null,
  code: "together:code",
  relay: "together:relay",
};

export function BpTogether() {
  const t = useBpT();
  const { settings } = useSettings();
  const { enabled, snapshot } = useTogether();
  const [step, setStep] = useState<Step>("lobby");
  const [asked, setAsked] = useState<ParsedInvite | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const inRoom = enabled && snapshot.state !== "disconnected" && !snapshot.listenSessionId;
  const screen = inRoom ? "room" : enabled ? step : "relay";

  // A step that is left while a room opens must not be waiting behind the room.
  useEffect(() => {
    if (inRoom) setStep("lobby");
  }, [inRoom]);

  // The shell seeds the ring once per route. These screens swap inside one route.
  const shown = useRef(screen);
  const openedBy = useRef<string | null>(null);
  useEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    const box = boxRef.current;
    const opener = openedBy.current;
    openedBy.current = null;
    const target =
      (opener && box?.querySelector<HTMLElement>(`[data-bp-restore-key="${opener}"]`)) ||
      box?.querySelector<HTMLElement>("[data-bp-autofocus='true']");
    if (target) setBpFocus(target, { silent: true });
  }, [screen]);

  const back = useCallback(() => {
    openedBy.current = OPENED_BY[step];
    setStep("lobby");
  }, [step]);

  const canStepBack = enabled && !inRoom && step !== "lobby";
  useEffect(() => {
    if (!canStepBack) return;
    return pushBpBack(() => {
      back();
      return true;
    });
  }, [canStepBack, back]);

  const onInvite = (invite: ParsedInvite) => {
    if (invite.relayUrl === settings.togetherRelayUrl) emitTogetherInvite(invite);
    else setAsked(invite);
  };

  const root = document.querySelector("[data-bp-root]");
  return (
    <div ref={boxRef} className="h-full">
      {screen === "room" ? (
        <BpTogetherRoom />
      ) : screen === "relay" ? (
        <BpTogetherRelay onInvite={onInvite} onDone={back} />
      ) : screen === "code" ? (
        <BpTogetherCode onInvite={onInvite} />
      ) : (
        <BpTogetherLobby onCode={() => setStep("code")} onRelay={() => setStep("relay")} />
      )}
      {asked &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Join room {code}?", { code: asked.roomCode })}
            body={t(
              "It runs on the relay at {host}. Joining saves that relay as yours. Only join rooms from people you know.",
              { host: relayHost(asked.relayUrl) },
            )}
            cancelLabel={t("Not now")}
            confirmLabel={t("Join")}
            onCancel={() => setAsked(null)}
            onConfirm={() => {
              const invite = asked;
              setAsked(null);
              emitTogetherInvite(invite);
            }}
          />,
          root,
        )}
    </div>
  );
}
