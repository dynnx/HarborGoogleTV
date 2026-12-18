import { useState } from "react";
import { createPortal } from "react-dom";
import { Compass, LogOut, Play, RotateCcw } from "lucide-react";
import { Avatar } from "@/components/together-modal/avatar";
import { goBigPictureTab } from "@/lib/big-picture";
import { useSettings } from "@/lib/settings";
import type { Participant } from "@/lib/together/protocol";
import { useTogether } from "@/lib/together/provider";
import {
  inviteFromState,
  inviteMeta,
  personColor,
  personStatus,
  relayProblem,
  roomEpisodeLabel,
  roomOrder,
} from "@/lib/together/room-view";
import { BpConfirm } from "../bp-confirm";
import { useBpT } from "../bp-i18n";
import { RoomInvite } from "./bp-together-aside";
import { TogetherChat } from "./bp-together-chat";
import { RoomName } from "./bp-together-name";
import { openRoomDetail, openRoomTitle } from "./bp-together-open";
import {
  ActionRow,
  HEADING,
  NOTE,
  PROBLEM,
  ROW_FLUSH,
  RoomArt,
  TogetherAction,
  TogetherPage,
} from "./bp-together-parts";

const ICON = { size: 20, strokeWidth: 2.2 } as const;

export function BpTogetherRoom() {
  const t = useBpT();
  const { settings } = useSettings();
  const { snapshot, clientId, leaveSession, retrySession, relayOutdated, incomingInvite } =
    useTogether();
  const [leaving, setLeaving] = useState(false);
  const code = snapshot.room ?? "";
  const { state, participants, hostClientId } = snapshot;
  const isHost = hostClientId === clientId;
  const watching = incomingInvite?.invite ?? inviteFromState(snapshot.syncState);
  const failed = state === "error";
  const problem = relayProblem(snapshot.lastError);
  // Once in, the people and the chat stay put through a dropped connection.
  const [met, setMet] = useState(state === "joined");
  if (state === "joined" && !met) setMet(true);
  const root = document.querySelector("[data-bp-root]");
  let rows = 0;
  const row = () => rows++;

  return (
    <TogetherPage aside={<RoomInvite relayUrl={settings.togetherRelayUrl} code={code} />}>
      <div className="flex flex-col">
        <div className="flex items-center gap-[clamp(12px,1.2vw,24px)]">
          <span className="bp-eyebrow text-[clamp(12px,1.6vh,18px)] font-bold uppercase tracking-[0.18em] text-ink-subtle">
            {t("Room code")}
          </span>
          <ConnectionBadge state={state} />
        </div>
        <span
          dir="ltr"
          aria-label={code.split("").join(" ")}
          className="font-mono text-[clamp(74px,15.5vh,168px)] font-bold leading-[1.1] tracking-[0.08em] text-ink [[data-bp-studio]_&]:text-[clamp(48px,9vh,98px)] [[data-bp-studio]_&]:font-semibold [[data-bp-studio]_&]:tracking-[0.06em]"
        >
          {code}
        </span>
      </div>

      {failed && (
        <p role="status" className={PROBLEM}>
          {problem === "limit"
            ? t(
                "The relay is over its daily limit. Try again later, or leave the room and pick another relay.",
              )
            : problem === "unreachable"
              ? t(
                  "Couldn't reach the relay. Check your connection, or leave the room and pick another relay.",
                )
              : t(snapshot.lastError ?? "")}
        </p>
      )}
      {relayOutdated && (
        <p className={NOTE}>
          {t(
            "This relay is out of date. Deploy it again from Harbor on your computer to keep everyone in step.",
          )}
        </p>
      )}

      <ActionRow index={row()}>
        {failed && (
          <TogetherAction
            primary
            icon={<RotateCcw {...ICON} />}
            label={t("Try again")}
            autofocus
            restoreKey="together:retry"
            onPress={retrySession}
          />
        )}
        <TogetherAction
          primary={!failed && !watching}
          icon={<Compass {...ICON} />}
          label={t("Find something to watch")}
          autofocus={!failed}
          restoreKey="together:browse"
          onPress={() => goBigPictureTab("home")}
        />
        <TogetherAction
          icon={<LogOut {...ICON} />}
          label={t("Leave room")}
          restoreKey="together:leave"
          onPress={() => setLeaving(true)}
        />
      </ActionRow>

      {watching ? (
        <div className="mt-[clamp(6px,1vh,14px)] flex items-center gap-[clamp(14px,1.5vw,30px)] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] p-[clamp(12px,1.7vh,24px)]">
          <RoomArt
            src={watching.posterUrl}
            className="aspect-[2/3] w-[clamp(74px,10.5vh,128px)] rounded-[var(--bp-r-xs)]"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-[clamp(3px,0.5vh,8px)]">
            <span className="bp-eyebrow text-[clamp(11px,1.5vh,17px)] font-bold uppercase tracking-[0.18em] text-ink-subtle">
              {incomingInvite || snapshot.syncState?.playing ? t("Now watching") : t("Paused on")}
            </span>
            <span className="line-clamp-1 text-[clamp(19px,2.8vh,32px)] font-semibold text-ink">
              {watching.mediaTitle || t("A title")}
            </span>
            {watching.episode && (
              <span className={`${NOTE} truncate`}>{roomEpisodeLabel(watching.episode)}</span>
            )}
            <ActionRow index={row()}>
              <TogetherAction
                primary={!failed}
                icon={<Play {...ICON} />}
                label={isHost ? t("Go back to it") : t("Join in")}
                restoreKey="together:join-in"
                onPress={() => openRoomTitle(watching)}
              />
              <TogetherAction
                label={t("Open title")}
                restoreKey="together:open-title"
                onPress={() => openRoomDetail(inviteMeta(watching))}
              />
            </ActionRow>
          </div>
        </div>
      ) : (
        state === "joined" && (
          <p className={NOTE}>
            {t(
              "Nothing is playing yet. Whoever starts a film or an episode invites the room to it.",
            )}
          </p>
        )
      )}

      {participants.length > 0 && (
        <h2 className={HEADING}>
          {participants.length > 1
            ? t("{n} people", { n: participants.length })
            : t("Only you so far")}
        </h2>
      )}
      {participants.length > 0 && (
        <div data-bp-row data-bp-rail-row={row()} style={ROW_FLUSH}>
          <div
            data-bp-scroll-x
            className="-my-[12px] -ms-[12px] flex gap-[clamp(9px,0.9vw,16px)] overflow-x-auto py-[12px] ps-[12px] [[data-bp-studio]_&]:-me-[12px] [[data-bp-studio]_&]:pe-[12px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {roomOrder(participants, hostClientId, clientId).map((p) => (
              <PersonTile key={p.id} person={p} />
            ))}
          </div>
        </div>
      )}
      {participants.length === 1 && state === "joined" && (
        <p className={NOTE}>
          {t(
            "Share the code so others can join. They can type it in Harbor on a TV, a phone or a computer. If you expected someone here, check the code.",
          )}
        </p>
      )}

      {met && (
        <>
          <TogetherChat firstRow={rows} />
          <div data-bp-rail-row={rows + 2} className="mt-[clamp(6px,1.2vh,16px)]">
            <RoomName />
          </div>
        </>
      )}

      {leaving &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Leave this room?")}
            body={
              isHost && participants.length > 1
                ? t("You are the host. Leaving hands the room to someone else.")
                : t("You can come back with the same code.")
            }
            cancelLabel={t("Stay")}
            confirmLabel={t("Leave room")}
            onCancel={() => setLeaving(false)}
            onConfirm={() => {
              setLeaving(false);
              leaveSession();
            }}
          />,
          root,
        )}
    </TogetherPage>
  );
}

function ConnectionBadge({ state }: { state: string }) {
  const t = useBpT();
  const dot =
    state === "joined"
      ? "bg-[#45c08f] [[data-bp-studio]_&]:bg-[var(--color-ink)]"
      : state === "connecting"
        ? "bg-[#e0a33e] [[data-bp-studio]_&]:bg-[var(--color-ink-subtle)]"
        : "bg-[#e5637f] [[data-bp-studio]_&]:bg-[var(--color-danger)]";
  return (
    <span
      role="status"
      className="flex items-center gap-[8px] text-[clamp(12px,1.6vh,18px)] font-semibold text-ink-muted"
    >
      <span aria-hidden className={`h-[10px] w-[10px] rounded-full ${dot}`} />
      {state === "joined"
        ? t("Connected")
        : state === "connecting"
          ? t("Connecting…")
          : t("Offline")}
    </span>
  );
}

/** A button only so the row can be walked with the remote; there is nothing to open. */
function PersonTile({ person }: { person: Participant }) {
  const t = useBpT();
  const { snapshot, clientId } = useTogether();
  const status = personStatus(person, snapshot);
  const role = [
    person.id === snapshot.hostClientId ? t("Host") : null,
    person.id === clientId ? t("You") : null,
  ].filter(Boolean);
  const doing =
    status.kind === "away"
      ? t("Lost connection")
      : status.kind === "loading"
        ? t("Loading")
        : status.kind === "behind"
          ? t("{n} s behind", { n: status.seconds })
          : status.kind === "ahead"
            ? t("{n} s ahead", { n: status.seconds })
            : status.kind === "ready"
              ? t("Ready")
              : null;
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-restore-key={`together-person:${person.id}`}
      className="group flex h-[clamp(70px,9.6vh,112px)] w-[clamp(220px,21vw,390px)] shrink-0 items-center gap-[clamp(10px,1vw,20px)] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] px-[clamp(12px,1.2vw,24px)] text-start text-ink"
    >
      <span className={person.away ? "opacity-45" : undefined}>
        <Avatar
          name={person.name}
          src={person.avatar}
          color={personColor(person.name, person.color)}
          size={Math.max(40, Math.round(window.innerHeight * 0.058))}
        />
      </span>
      <span className="flex min-w-0 flex-col gap-[2px]">
        <span className="truncate text-[clamp(15px,2.1vh,24px)] font-semibold">{person.name}</span>
        <span className="truncate text-[clamp(12px,1.6vh,18px)] text-ink-subtle group-data-[bp-focus=true]:text-ink">
          {[...role, doing].filter(Boolean).join(" · ") || t("In the room")}
        </span>
      </span>
    </button>
  );
}
