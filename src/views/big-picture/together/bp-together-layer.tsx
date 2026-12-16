import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, Play, Undo2 } from "lucide-react";
import { goBigPictureTab, pushBigPicture, useBigPictureRoute } from "@/lib/big-picture";
import type { Meta } from "@/lib/cinemeta";
import type { PlayInvite, SummonTarget } from "@/lib/together/protocol";
import { useTogether } from "@/lib/together/provider";
import type { SavedRoom } from "@/lib/together/rejoin";
import {
  inviteFromState,
  inviteKeyOf,
  inviteMeta,
  roomEpisodeLabel,
  summonMeta,
} from "@/lib/together/room-view";
import { useView, type PlayEpisode } from "@/lib/view";
import { useBpT } from "../bp-i18n";
import { openRoomDetail, setRoomTitleOpener } from "./bp-together-open";
import { BpTogetherPrompt } from "./bp-together-prompt";

const REJOIN_VISIBLE_MS = 20_000;
/** A guest who rejoins is invited again by the host; only a host has to reopen the title. */
const INVITE_GRACE_MS = 1500;

type OpenSources = (
  meta: Meta,
  episode: PlayEpisode | undefined,
  resume: boolean,
  auto: boolean,
  applyPreference: boolean,
) => void;

const SUMMON_PLACES: Partial<Record<NonNullable<SummonTarget["view"]>, () => void>> = {
  home: () => goBigPictureTab("home"),
  discover: () => goBigPictureTab("discover"),
  anime: () => goBigPictureTab("anime"),
  queue: () => goBigPictureTab("library"),
  addons: () => pushBigPicture({ kind: "more-addons" }),
};

/**
 * What the room asks of someone who is browsing: join a title, look at one, or
 * come back to the room this TV was in. Mounted by the shell, which owns the
 * source list; silent while something plays, where BpTogetherPlayer speaks.
 */
export function BpTogetherLayer({
  blocked,
  onSources,
}: {
  /** The splash, setup or the profile chooser is up. */
  blocked: boolean;
  onSources: OpenSources;
}) {
  const t = useBpT();
  const { player, picker } = useView();
  const route = useBigPictureRoute();
  const {
    snapshot,
    incomingInvite,
    dismissInvite,
    incomingSummon,
    dismissSummon,
    incomingHostLeaving,
    dismissHostLeaving,
    rejoinOffer,
    acceptRejoin,
    dismissRejoin,
  } = useTogether();
  const playing = Boolean(player || picker);

  const openTitle = useCallback(
    (invite: PlayInvite) => {
      // With a picked source the room wants the same file; otherwise everyone chooses.
      const auto = invite.guestPick !== true;
      onSources(inviteMeta(invite), invite.episode, false, auto, auto);
    },
    [onSources],
  );
  useEffect(() => setRoomTitleOpener(openTitle), [openTitle]);

  // The host repeats its invite for everyone who arrives. Answered once is answered.
  const answered = useRef<string | null>(null);
  const roomKey = (invite: PlayInvite) => `${snapshot.room}|${inviteKeyOf(invite)}`;
  const inviteKey = incomingInvite ? roomKey(incomingInvite.invite) : null;
  const somethingOn = Boolean(snapshot.syncState?.mediaId);
  useEffect(() => {
    if (!somethingOn) return;
    // Once the room stops watching it, the same title may be offered again.
    return () => {
      answered.current = null;
    };
  }, [somethingOn]);
  useEffect(() => {
    if (inviteKey && answered.current === inviteKey) dismissInvite();
  }, [inviteKey, incomingInvite, dismissInvite]);

  const answerInvite = (join: boolean) => {
    if (!incomingInvite) return;
    answered.current = inviteKey;
    const { invite } = incomingInvite;
    dismissInvite();
    if (join) openTitle(invite);
  };

  // The player asks about a host who left; with nothing playing there is nothing to leave.
  useEffect(() => {
    if (incomingHostLeaving && !playing) dismissHostLeaving();
  }, [incomingHostLeaving, playing, dismissHostLeaving]);

  const { expired, rejoin } = useRejoin({
    offer: rejoinOffer,
    accept: acceptRejoin,
    paused: blocked || playing,
    open: openTitle,
  });

  if (blocked || playing) return null;

  if (incomingInvite && answered.current !== inviteKey) {
    const { invite, name } = incomingInvite;
    return (
      <BpTogetherPrompt
        key={`invite:${incomingInvite.at}`}
        kicker={t("{name} is starting", { name })}
        title={invite.mediaTitle || t("A title")}
        note={roomEpisodeLabel(invite.episode)}
        poster={invite.posterUrl}
        acceptIcon={<Play size={20} strokeWidth={2.2} />}
        acceptLabel={invite.guestPick ? t("Pick a source") : t("Join in")}
        declineLabel={t("Not now")}
        onAccept={() => answerInvite(true)}
        onDecline={() => answerInvite(false)}
      />
    );
  }

  if (incomingSummon) {
    const { target, name } = incomingSummon;
    const meta = summonMeta(target);
    const place = target.view ? SUMMON_PLACES[target.view] : undefined;
    if (meta || place)
      return (
        <BpTogetherPrompt
          key={`summon:${incomingSummon.at}`}
          kicker={t("{name} wants you to look at", { name })}
          title={meta?.name ?? (target.label || t("Another screen"))}
          poster={meta?.poster}
          acceptIcon={<Eye size={20} strokeWidth={2.2} />}
          acceptLabel={t("Open")}
          declineLabel={t("Dismiss")}
          onAccept={() => {
            dismissSummon();
            if (meta) openRoomDetail(meta);
            else place?.();
          }}
          onDecline={dismissSummon}
        />
      );
  }

  // The Watch together screen has its own tile for this.
  if (rejoinOffer && !expired && route.kind !== "more-together") {
    return (
      <BpTogetherPrompt
        key="rejoin"
        kicker={t("You were in a room")}
        title={t("Rejoin {code}?", { code: rejoinOffer.room })}
        note={
          rejoinOffer.media
            ? t("You were watching {title} there.", { title: rejoinOffer.media.name })
            : null
        }
        poster={rejoinOffer.media?.poster}
        acceptIcon={<Undo2 size={20} strokeWidth={2.2} />}
        acceptLabel={t("Rejoin")}
        declineLabel={t("Not now")}
        onAccept={rejoin}
        onDecline={dismissRejoin}
      />
    );
  }
  return null;
}

/** The offer fades by itself; saying yes also brings back what the room was watching. */
function useRejoin({
  offer,
  accept,
  paused,
  open,
}: {
  offer: SavedRoom | null;
  accept: () => void;
  paused: boolean;
  open: (invite: PlayInvite) => void;
}) {
  const { snapshot, clientId, incomingInvite } = useTogether();
  const [expired, setExpired] = useState(false);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!offer || paused) return;
    const timer = window.setTimeout(() => setExpired(true), REJOIN_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [offer, paused]);

  const hosting = snapshot.hostClientId === clientId;
  const roomState = useRef(snapshot.syncState);
  roomState.current = snapshot.syncState;
  useEffect(() => {
    if (!joining) return;
    if (incomingInvite || snapshot.state === "error") {
      setJoining(false);
      return;
    }
    if (snapshot.state !== "joined") return;
    const timer = window.setTimeout(() => {
      setJoining(false);
      const invite = hosting ? inviteFromState(roomState.current) : null;
      if (invite) open(invite);
    }, INVITE_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [joining, snapshot.state, hosting, incomingInvite, open]);

  return {
    expired,
    rejoin: () => {
      setJoining(true);
      accept();
      pushBigPicture({ kind: "more-together" });
    },
  };
}
