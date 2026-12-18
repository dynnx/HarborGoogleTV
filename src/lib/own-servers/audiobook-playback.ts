import type { PlayerSrc } from "@/lib/view";
import {
  isFinished,
  makeAudiobookshelfClient,
  type AbsEpisode,
  type AbsItem,
  type AbsSession,
  type AudiobookshelfClient,
} from "./audiobookshelf";
import { OwnServerError } from "./errors";
import type { OwnServer } from "./store";

export const audiobookTitle = (item: AbsItem): string => item.media.metadata.title?.trim() || "?";

export const audiobookAuthor = (item: AbsItem): string =>
  item.media.metadata.authorName ||
  item.media.metadata.author ||
  item.media.metadata.authors?.map((author) => author.name).join(", ") ||
  "";

export const episodeSeconds = (episode: AbsEpisode): number =>
  episode.duration || episode.audioFile?.duration || episode.audioTrack?.duration || 0;

/** The server says where the sound is. Only its path is used, so the sign-in stays on the server. */
export function trackAddress(server: OwnServer, contentUrl: string): string {
  const base = new URL(server.baseUrl);
  let path: string;
  try {
    const given = new URL(contentUrl, base.origin);
    path = given.pathname + given.search;
  } catch {
    throw new OwnServerError("not-found");
  }
  const folder = base.pathname.replace(/\/+$/, "");
  const inside = !folder || path === folder || path.startsWith(`${folder}/`);
  return `${base.origin}${inside ? path : folder + path}`;
}

/** Asks the server to open a book or an episode and gives back what the player needs. */
export async function openAudiobook(
  server: OwnServer,
  item: AbsItem,
  episode?: AbsEpisode,
  client: AudiobookshelfClient = makeAudiobookshelfClient(server),
): Promise<PlayerSrc> {
  let files = 1;
  if (!episode) {
    const whole = await client.item(item.id);
    files = whole.media.tracks?.length ?? whole.media.numTracks ?? 1;
    if (files === 0) throw new OwnServerError("not-found");
  }
  // The player takes one address, so a book made of many files is joined by the server.
  const session = await client.play(item.id, episode?.id, files > 1);
  const track = session.audioTracks?.[0];
  if (!track?.contentUrl) throw new OwnServerError("not-found");
  if (files > 1 && session.audioTracks.length > 1) throw new OwnServerError("server-error");
  let url = trackAddress(server, track.contentUrl);
  // Harbor Server keeps these for the player, and a long book may start just before they end.
  let headers: Record<string, string> | undefined = await client.freshHeaders();
  // 2 means the server converts it, and then there is no such address.
  if (files === 1 && session.playMethod !== 2 && client.renews()) {
    // This sign-in runs out while a long book plays. The session's own address does not.
    const open = `public/session/${encodeURIComponent(session.id)}/track/${track.index}`;
    if (await client.answers(open)) {
      url = `${server.baseUrl}/${open}`;
      headers = undefined;
    }
  }
  const total = session.duration || track.duration || 0;
  const position = isFinished(session.currentTime, total) ? 0 : Math.max(0, session.currentTime);
  const title = episode?.title || session.displayTitle || audiobookTitle(item);
  return {
    meta: {
      id: `local:own:${server.id}:${item.id}${episode ? `:${episode.id}` : ""}`,
      type: "movie",
      name: title,
      poster: client.cover(item),
    },
    url,
    headers,
    title,
    subtitle: episode ? audiobookTitle(item) : session.displayAuthor || audiobookAuthor(item),
    notWebReady: true,
    suppressCloudSync: true,
    resume: position > 0,
    startPositionMs: Math.round(position * 1000),
    ownServer: {
      serverId: server.id,
      itemId: item.id,
      episodeId: episode?.id,
      sessionId: session.id,
      durationSec: total,
      chapters: chaptersOf(session),
    },
  };
}

function chaptersOf(session: AbsSession): { title: string; startSec: number }[] {
  return (session.chapters ?? [])
    .filter((chapter) => Number.isFinite(chapter.start) && chapter.start >= 0)
    .map((chapter) => ({ title: chapter.title ?? "", startSec: chapter.start }))
    .sort((a, b) => a.startSec - b.startSec);
}

type Listening = NonNullable<PlayerSrc["ownServer"]>;

/**
 * Tells the server where the person is. The session also counts the time listened, so only time
 * that really played is added to it.
 */
export function makeListeningReport(
  listening: Listening,
  client: Pick<AudiobookshelfClient, "sync" | "close" | "saveProgress">,
  now: () => number = Date.now,
) {
  let listened = 0;
  let playingSince: number | null = null;
  let sent = -1;
  let hasSession = !!listening.sessionId;
  let queue: Promise<void> = Promise.resolve();

  const collect = () => {
    if (playingSince === null) return;
    const at = now();
    listened += Math.max(0, at - playingSince) / 1000;
    playingSince = at;
  };

  const send = async (position: number, duration: number, close: boolean) => {
    const seconds = listened;
    listened = 0;
    try {
      if (hasSession && listening.sessionId) {
        if (await client.sync(listening.sessionId, position, seconds, duration, close)) {
          sent = position;
          return;
        }
        // The server was restarted and forgot the session. The place can still be saved.
        hasSession = false;
      }
      await client.saveProgress(listening.itemId, listening.episodeId, position, duration);
      sent = position;
    } catch {
      listened += seconds;
    }
  };

  return {
    playing(active: boolean) {
      collect();
      playingSince = active ? now() : null;
    },
    /** Saves the place. The last one also ends the session. */
    save(position: number, duration: number, last = false): Promise<void> {
      const total = duration || listening.durationSec || 0;
      queue = queue.then(() => {
        collect();
        if (last) playingSince = null;
        if (!(position > 0)) {
          if (!last || !hasSession || !listening.sessionId) return;
          return client.close(listening.sessionId).catch(() => undefined);
        }
        if (!last && position === sent) return;
        return send(position, total, last);
      });
      return queue;
    },
  };
}
