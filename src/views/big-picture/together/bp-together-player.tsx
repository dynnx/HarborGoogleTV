import { memo, useEffect, useLayoutEffect, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { UsersRound } from "lucide-react";
import { Avatar } from "@/components/together-modal/avatar";
import { useUiLanguage } from "@/lib/i18n";
import { openLeaveConfirm } from "@/lib/player/leave-confirm";
import { useTogether } from "@/lib/together/provider";
import { personColor } from "@/lib/together/room-view";
import { formatNames } from "@/views/player/player-utils";
import type { RoomLayer } from "@/views/player/room-layer";
import { useSecondsUntil } from "@/views/player/room-sync-pill";
import { useBpT } from "../bp-i18n";
import { ensureBigPictureTokens } from "../bp-tokens";
import { PlayerDialog, type PlayerDialogAction } from "./bp-together-player-dialog";
import { activityText, holdText } from "./bp-together-player-text";

type Props = ComponentProps<typeof RoomLayer>;

const CHAT_MS = 6_000;
const FOREIGN_MS = 8_000;
const LOST_MS = 10_000;
const PILL =
  "flex max-w-[min(62vw,900px)] items-center gap-[clamp(10px,1vw,20px)] rounded-full bg-[rgba(0,0,0,0.74)] px-[clamp(18px,1.7vw,34px)] py-[clamp(9px,1.3vh,18px)] text-[clamp(15px,2.1vh,24px)] font-semibold text-white";
const HEAD =
  "font-display text-[clamp(30px,4.4vh,52px)] font-semibold leading-[1.1] text-ink [[data-bp-studio]_&]:text-[clamp(26px,4vh,46px)]";
const SUB = "max-w-[44ch] text-[clamp(16px,2.2vh,25px)] leading-snug text-ink-muted";

/**
 * Watch together over the ten-foot player: the wait before a room starts, why
 * the picture is holding, who did what, and the newest message. It takes the
 * same props as the desktop RoomLayer, which is built for a mouse.
 */
export const BpTogetherPlayer = memo(function BpTogetherPlayer(p: Props) {
  useLayoutEffect(() => ensureBigPictureTokens(), []);
  if (!p.inRoom || p.pipMode) return <RoomDropped />;
  // The loading screen has the floor until there is a picture to start.
  const selfReady = p.participants.some((x) => x.id === p.clientId && x.ready);
  const holding = p.syncNotice?.kind === "host-away" && p.onKeepWatching && !p.isHost;
  return (
    <>
      {p.showWaiting ? (
        selfReady && <Lobby {...p} />
      ) : holding ? (
        <HostAway {...p} />
      ) : (
        <HostLeft onLeave={p.onLeave} />
      )}
      {!p.showWaiting && <Corner {...p} />}
    </>
  );
});

function Lobby(p: Props) {
  const t = useBpT();
  const language = useUiLanguage();
  const startsIn = useSecondsUntil(p.autoStartAt);
  const face = Math.max(54, Math.round(window.innerHeight * 0.09));
  const waitingOn = p.participants.filter((x) => !x.ready);
  const leave = { key: "leave", label: t("Leave"), run: p.onLeave };
  const actions: PlayerDialogAction[] = p.isHost
    ? [
        {
          key: "start",
          label:
            waitingOn.length === 0
              ? t("Start watching")
              : t("Start anyway ({n} still loading)", { n: waitingOn.length }),
          run: p.onStart,
        },
        ...(p.autoStartAt != null
          ? [
              {
                key: "auto",
                label: t("Starting in {n}… Cancel", { n: startsIn }),
                run: p.onCancelAutoStart,
              },
            ]
          : []),
        leave,
      ]
    : [
        ...(p.guestEscapeReady
          ? [{ key: "alone", label: t("Play without sync"), run: p.onPlayWithoutSync }]
          : []),
        leave,
      ];
  const head = p.isHost ? t("Ready when you are") : t("Waiting for the host to start");
  return (
    <PlayerDialog label={head} actions={actions} onBack={() => openLeaveConfirm(() => p.onLeave())}>
      <div className="flex flex-col items-center gap-[clamp(8px,1.1vh,16px)]">
        <h2 className={HEAD}>{head}</h2>
        <p role="status" className={SUB}>
          {!p.isHost
            ? t("The host starts playback for the whole room.")
            : waitingOn.length > 0
              ? t("Loading on {names}…", {
                  names: formatNames(
                    waitingOn.map((x) => x.name),
                    language,
                  ),
                })
              : t("Everyone is loaded in. Press play to start watching.")}
        </p>
      </div>
      <ul className="flex flex-wrap justify-center gap-[clamp(10px,1.2vw,22px)]">
        {p.participants.map((x) => (
          <li
            key={x.id}
            className="flex w-[clamp(120px,11vw,200px)] flex-col items-center gap-[6px]"
          >
            <span className={x.ready ? undefined : "opacity-45"}>
              <Avatar
                name={x.name}
                src={x.avatar}
                color={personColor(x.name, x.color)}
                size={face}
              />
            </span>
            <span className="w-full truncate text-[clamp(14px,1.9vh,21px)] font-semibold text-ink">
              {x.name}
            </span>
            <span className="text-[clamp(12px,1.6vh,18px)] text-ink-subtle">
              {x.ready ? t("Ready") : p.staleIds.has(x.id) ? t("Still loading") : t("Loading")}
            </span>
          </li>
        ))}
      </ul>
    </PlayerDialog>
  );
}

/** The host dropped out and the room is holding for them. */
function HostAway(p: Props) {
  const t = useBpT();
  const host = p.syncNotice?.kind === "host-away" ? p.syncNotice.host : "";
  const head = t("{name} lost connection", { name: host });
  return (
    <PlayerDialog
      label={head}
      onBack={() => openLeaveConfirm(() => p.onLeave())}
      actions={[
        { key: "keep", label: t("Keep watching"), run: () => p.onKeepWatching?.() },
        { key: "leave", label: t("Leave"), run: p.onLeave },
      ]}
    >
      <h2 className={HEAD}>{head}</h2>
      <p className={SUB}>
        {t("The room is waiting for them to come back. Keep watching and you take over as host.")}
      </p>
    </PlayerDialog>
  );
}

/** The host closed the title. The room goes on either way. */
function HostLeft({ onLeave }: { onLeave: () => void }) {
  const t = useBpT();
  const { incomingHostLeaving, dismissHostLeaving, clientId } = useTogether();
  if (!incomingHostLeaving || incomingHostLeaving.from === clientId) return null;
  const head = t("{name} left the video", { name: incomingHostLeaving.name });
  return (
    <PlayerDialog
      label={head}
      onBack={dismissHostLeaving}
      actions={[
        { key: "keep", label: t("Keep watching"), run: dismissHostLeaving },
        {
          key: "leave",
          label: t("Leave the video"),
          run: () => {
            dismissHostLeaving();
            onLeave();
          },
        },
      ]}
    >
      <h2 className={HEAD}>{head}</h2>
      <p className={SUB}>{t("You stay in the room either way.")}</p>
    </PlayerDialog>
  );
}

/** Display only: nothing here ever takes the ring from the player. */
function Corner(p: Props) {
  const t = useBpT();
  const language = useUiLanguage();
  const notice = p.syncNotice;
  const seconds = useSecondsUntil(notice?.kind === "countdown" ? notice.at : null);
  const foreign = useForeign(p.foreignNotice, p.onDismissForeign);
  const line = p.activityNotice
    ? activityText(p.activityNotice, t)
    : notice && !(notice.kind === "host-away" && p.onKeepWatching)
      ? holdText(notice, seconds, language, t)
      : foreign
        ? t("The room is watching {title}", { title: foreign.title ?? t("something else") })
        : null;
  // Pressing play is how a host stops waiting; say so where the wait is shown.
  const hint =
    p.isHost && p.onKeepWatching && !p.activityNotice ? t("Press OK to play anyway") : null;
  const message = useNewest(p.chatHidden ? [] : p.chat, p.clientId);
  return createPortal(
    <div
      data-bp-together-corner
      dir="auto"
      className="pointer-events-none fixed end-[clamp(28px,4vw,76px)] top-[clamp(28px,5vh,60px)] z-[930] flex flex-col items-end gap-[clamp(8px,1.2vh,16px)]"
    >
      {line && (
        <div role="status" className={PILL}>
          <span className="truncate">{line}</span>
          {hint && (
            <span className="shrink-0 font-medium text-[rgba(255,255,255,0.7)]">{hint}</span>
          )}
          <span className="flex shrink-0 items-center gap-[7px] text-[rgba(255,255,255,0.7)]">
            <UsersRound size={18} strokeWidth={2.2} />
            {p.participants.length}
          </span>
        </div>
      )}
      {message && (
        <div className="max-w-[min(46vw,700px)] rounded-[20px] bg-[rgba(0,0,0,0.74)] px-[clamp(16px,1.5vw,30px)] py-[clamp(10px,1.4vh,18px)] text-[clamp(15px,2.1vh,24px)] leading-snug text-white">
          <span
            className="me-[0.6em] font-bold"
            style={{
              color: personColor(
                message.name,
                p.participants.find((x) => x.id === message.from)?.color,
              ),
            }}
          >
            {message.name}
          </span>
          <span className="[overflow-wrap:anywhere]">{message.text.slice(0, 220)}</span>
        </div>
      )}
      {p.reactions.length > 0 && (
        <div className="flex gap-[10px] rounded-full bg-[rgba(0,0,0,0.6)] px-[20px] py-[8px] text-[clamp(26px,4vh,46px)] leading-none">
          {p.reactions.slice(-6).map((r) => (
            <span key={r.id}>{r.emoji}</span>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}

/** In the middle of a film the player stops counting as "in a room" the moment the relay drops. */
function RoomDropped() {
  const t = useBpT();
  const { snapshot } = useTogether();
  const dropped =
    !snapshot.listenSessionId && (snapshot.state === "connecting" || snapshot.state === "error");
  const lost = dropped && snapshot.state === "error";
  const [told, setTold] = useState(false);
  useEffect(() => {
    if (!lost) return;
    const timer = window.setTimeout(() => setTold(true), LOST_MS);
    return () => {
      window.clearTimeout(timer);
      setTold(false);
    };
  }, [lost]);
  if (!dropped || told) return null;
  return createPortal(
    <div
      role="status"
      className={`${PILL} pointer-events-none fixed end-[clamp(28px,4vw,76px)] top-[clamp(28px,5vh,60px)] z-[930]`}
    >
      {lost ? t("Lost the room. It plays on just for you.") : t("Reconnecting to the room…")}
    </div>,
    document.body,
  );
}

function useNewest(chat: Props["chat"], selfId: string) {
  const last = chat[chat.length - 1];
  const key = last && last.from !== selfId ? `${last.at}:${last.from}:${chat.length}` : null;
  const [shown, setShown] = useState<{ key: string; message: typeof last } | null>(null);
  const [seen, setSeen] = useState(key);
  // Only what arrives while watching: the backlog was read in the room.
  if (key !== seen) {
    setSeen(key);
    if (key && last) setShown({ key, message: last });
  }
  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(null), CHAT_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return shown?.message ?? null;
}

function useForeign(notice: Props["foreignNotice"], dismiss: () => void) {
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(dismiss, FOREIGN_MS);
    return () => window.clearTimeout(timer);
  }, [notice, dismiss]);
  return notice;
}
