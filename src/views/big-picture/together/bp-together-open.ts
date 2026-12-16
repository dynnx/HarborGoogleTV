import { pushBigPicture } from "@/lib/big-picture";
import type { Meta } from "@/lib/cinemeta";
import type { PlayInvite } from "@/lib/together/protocol";
import { inviteMeta } from "@/lib/together/room-view";
import { forceBpMeta } from "../bp-focus-meta";

type Opener = (invite: PlayInvite) => void;

let opener: Opener | null = null;

/** The source list belongs to the shell, so the layer mounted there lends its way in. */
export function setRoomTitleOpener(next: Opener): () => void {
  opener = next;
  return () => {
    if (opener === next) opener = null;
  };
}

export function openRoomDetail(meta: Meta): void {
  forceBpMeta(meta);
  pushBigPicture({ kind: "detail", metaId: `${meta.type}:${meta.id}` });
}

/** Goes to the sources of what the room is watching. */
export function openRoomTitle(invite: PlayInvite): void {
  if (opener) opener(invite);
  else openRoomDetail(inviteMeta(invite));
}
