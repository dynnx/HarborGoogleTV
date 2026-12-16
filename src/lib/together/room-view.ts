import type { Meta } from "@/lib/cinemeta";
import type { RoomSnapshot } from "./client-types";
import { nameHue } from "./colors";
import type { EpisodeRef, Participant, PlayInvite, SummonTarget, SyncState } from "./protocol";
import { syncHealth } from "./sync-health";

export type PersonStatus =
  | { kind: "away" | "loading" | "ready" | "none" }
  | { kind: "behind" | "ahead"; seconds: number };

/** One word for how someone in the room is doing, most urgent first. */
export function personStatus(
  person: Participant,
  snapshot: Pick<RoomSnapshot, "syncState" | "participantStatus" | "participantOffset">,
): PersonStatus {
  if (person.away) return { kind: "away" };
  const health = syncHealth(
    snapshot.participantStatus[person.id],
    snapshot.participantOffset[person.id],
  );
  if (health.kind !== "in-sync") return health;
  return { kind: person.ready && snapshot.syncState?.mediaId ? "ready" : "none" };
}

/** Host first, then you, then everyone in the order they came. */
export function roomOrder(
  people: Participant[],
  hostId: string | null,
  selfId: string,
): Participant[] {
  const rank = (p: Participant) => (p.id === hostId ? 0 : p.id === selfId ? 1 : 2);
  return [...people].sort((a, b) => rank(a) - rank(b) || a.joinedAt - b.joinedAt);
}

/** What Harbor sends for someone who never picked a colour, so it tells nobody apart. */
const UNPICKED = "#7dd3fc";

/** A colour for someone's name, in a form old TV WebViews can read (they know no oklch). */
export function personColor(name: string, color?: string | null): string {
  const picked = color && /^#[0-9a-f]{6}$/i.test(color) && color.toLowerCase() !== UNPICKED;
  // Names that differ by one letter hash one degree apart; the golden angle spreads them.
  return picked ? color : `hsl(${(nameHue(name) * 137) % 360}, 70%, 72%)`;
}

export function roomEpisodeLabel(episode: EpisodeRef | null | undefined): string | null {
  if (!episode) return null;
  const season = episode.imdbSeason ?? episode.season;
  const number = episode.imdbEpisode ?? episode.episode;
  return [`S${season} · E${number}`, episode.name].filter(Boolean).join(" — ");
}

/** What the room is watching, in the shape of an invite, so joining late works like being asked. */
export function inviteFromState(state: SyncState | null): PlayInvite | null {
  if (!state?.mediaId) return null;
  return {
    mediaId: state.mediaId,
    mediaType: state.episode ? "series" : "movie",
    mediaTitle: state.mediaTitle ?? "",
    posterUrl: state.posterUrl ?? undefined,
    episode: state.episode ?? undefined,
    guestPick: state.guestPick,
  };
}

/** Names the title an invite is for. The host sends it again whenever someone joins. */
export function inviteKeyOf(invite: PlayInvite): string {
  return `${invite.mediaId}|${invite.episode?.season ?? ""}|${invite.episode?.episode ?? ""}`;
}

export function inviteMeta(invite: PlayInvite): Meta {
  return {
    id: invite.mediaId,
    type: invite.mediaType,
    name: invite.mediaTitle,
    poster: invite.posterUrl,
    background: invite.backgroundUrl,
    logo: invite.logoUrl,
    releaseInfo: invite.releaseInfo,
  };
}

/** The title a "look at this" points to, or null when it points to a screen instead. */
export function summonMeta(target: SummonTarget): Meta | null {
  if (target.view || target.addonId) return null;
  if (!target.mediaId || !target.mediaType || !target.mediaTitle) return null;
  return {
    id: target.mediaId,
    type: target.mediaType,
    name: target.mediaTitle,
    poster: target.posterUrl,
    background: target.backgroundUrl,
    releaseInfo: target.releaseInfo,
  };
}

/**
 * What kept a room from opening. The engine's own sentences send people to
 * Settings, where the TV has no relay to change.
 */
export function relayProblem(lastError: string | null | undefined): "limit" | "unreachable" | null {
  if (!lastError || !/\brelay\b/i.test(lastError)) return lastError ? null : "unreachable";
  return /daily limit/i.test(lastError) ? "limit" : "unreachable";
}
