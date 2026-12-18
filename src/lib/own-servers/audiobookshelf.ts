import { exoAvailable } from "@/lib/player/exo-video";
import { OwnServerError } from "./errors";
import {
  ownServerSecret,
  readTokenPair,
  saveOwnServerSecret,
  type OwnServer,
  type TokenPair,
} from "./store";
import { readReply, serverRequest, type ServerReply, type ServerRequest } from "./transport";

export type AbsLibrary = { id: string; name: string; mediaType: "book" | "podcast" };

export type AbsProgress = {
  libraryItemId: string;
  episodeId?: string | null;
  duration: number;
  progress: number;
  currentTime: number;
  isFinished: boolean;
  lastUpdate?: number;
};

export type AbsEpisode = {
  id: string;
  title: string;
  description?: string | null;
  publishedAt?: number | null;
  duration?: number;
  audioFile?: { duration?: number };
  audioTrack?: { duration?: number };
};

export type AbsItem = {
  id: string;
  libraryId: string;
  mediaType: "book" | "podcast";
  isMissing?: boolean;
  media: {
    metadata: {
      title?: string | null;
      subtitle?: string | null;
      authorName?: string;
      author?: string | null;
      authors?: { name: string }[];
      narratorName?: string;
      narrators?: string[];
      seriesName?: string;
      description?: string | null;
      publishedYear?: string | null;
      genres?: string[];
    };
    coverPath?: string | null;
    duration?: number;
    numTracks?: number;
    numChapters?: number;
    numEpisodes?: number;
    tracks?: unknown[];
    episodes?: AbsEpisode[];
  };
};

export type AbsChapter = { id: number; start: number; end: number; title: string };
export type AbsTrack = {
  index: number;
  startOffset: number;
  duration: number;
  title: string;
  contentUrl: string;
  mimeType: string;
};
export type AbsSession = {
  id: string;
  libraryItemId: string;
  episodeId?: string | null;
  displayTitle: string;
  displayAuthor?: string | null;
  duration: number;
  playMethod: number;
  startTime?: number;
  currentTime: number;
  chapters?: AbsChapter[];
  audioTracks: AbsTrack[];
};

type AbsUser = {
  id: string;
  username: string;
  token?: string;
  accessToken?: string;
  refreshToken?: string;
  mediaProgress?: AbsProgress[];
};

// Harbor's player is mpv, which plays all of these without the server converting them.
const PLAYS = [
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/x-m4b",
  "audio/aac",
  "audio/ogg",
  "audio/opus",
  "audio/flac",
  "audio/x-flac",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/x-matroska",
  "audio/x-ms-wma",
  "audio/aiff",
  "audio/x-aiff",
];

// The TV's player does not know these, so the server turns them into something it does.
const NOT_ON_TV = new Set(["audio/x-ms-wma", "audio/aiff", "audio/x-aiff"]);

const readUser = (value: { user?: AbsUser } | null): AbsUser => {
  if (!value?.user || typeof value.user.id !== "string") throw new OwnServerError("wrong-server");
  return value.user;
};

const bearer = (secret: string | null): Record<string, string> => {
  const access = readTokenPair(secret)?.access ?? secret;
  return access ? { Authorization: `Bearer ${access}` } : {};
};

/**
 * Signs in with a user name and password and gives back the token to keep. The password itself is
 * never stored. Newer servers hand out a short lived token with one to renew it, older ones a
 * single token that lasts.
 */
export async function signInToAudiobookshelf(
  baseUrl: string,
  username: string,
  password: string,
): Promise<string> {
  const reply = await serverRequest(baseUrl, "login", {
    method: "POST",
    headers: { "x-return-tokens": "true" },
    body: { username, password },
  });
  if (reply.status === 401) {
    await assertAudiobookshelf(baseUrl);
    throw new OwnServerError("wrong-login", 401);
  }
  if (reply.status === 404 || reply.status === 405) throw new OwnServerError("wrong-server");
  const user = readUser(readReply(reply));
  if (user.accessToken && user.refreshToken)
    return JSON.stringify({ access: user.accessToken, refresh: user.refreshToken });
  const token = user.token || user.accessToken;
  if (!token) throw new OwnServerError("wrong-server");
  return token;
}

async function assertAudiobookshelf(baseUrl: string): Promise<void> {
  const reply = await serverRequest(baseUrl, "ping");
  let ok = false;
  try {
    ok = reply.status === 200 && (JSON.parse(reply.body) as { success?: unknown }).success === true;
  } catch {
    ok = false;
  }
  if (!ok) throw new OwnServerError("wrong-server");
}

const renewals = new Map<string, Promise<string>>();

const RENEW_EARLY_MS = 5 * 60_000;

/** True when the token says it ends within the next minutes. One that says nothing counts as good. */
function endsSoon(token: string, now = Date.now()): boolean {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(part)) as { exp?: unknown };
    return typeof exp === "number" && exp * 1000 - now < RENEW_EARLY_MS;
  } catch {
    return false;
  }
}

export function makeAudiobookshelfClient(
  server: OwnServer,
  access: { secret?: () => string | null; save?: (secret: string) => void } = {},
) {
  const secret = access.secret ?? (() => ownServerSecret(server.id));
  const save = access.save ?? ((next: string) => saveOwnServerSecret(server.id, next));

  const renew = (pair: TokenPair): Promise<string> => {
    const key = `${server.id}\n${pair.refresh}`;
    let pending = renewals.get(key);
    if (!pending) {
      pending = (async () => {
        const reply = await serverRequest(server.baseUrl, "auth/refresh", {
          method: "POST",
          headers: { "x-refresh-token": pair.refresh },
        });
        const user = readUser(readReply(reply));
        if (!user.accessToken) throw new OwnServerError("wrong-login", 401);
        const next = JSON.stringify({
          access: user.accessToken,
          refresh: user.refreshToken || pair.refresh,
        });
        save(next);
        return next;
      })();
      renewals.set(key, pending);
      pending.then(
        () => renewals.delete(key),
        () => renewals.delete(key),
      );
    }
    return pending;
  };

  const send = async (path: string, init: ServerRequest = {}): Promise<ServerReply> => {
    const used = secret();
    const attempt = (current: string | null) =>
      serverRequest(server.baseUrl, path, {
        ...init,
        headers: { ...bearer(current), ...init.headers },
      });
    const reply = await attempt(used);
    const pair = readTokenPair(used);
    if (reply.status !== 401 || !pair) return reply;
    // Somebody else may have renewed it while this request was on its way.
    const now = secret();
    return attempt(now && now !== used ? now : await renew(pair));
  };

  const request = async <T>(path: string, init?: ServerRequest): Promise<T> =>
    readReply<T>(await send(path, init));

  const progressPath = (itemId: string, episodeId?: string | null) =>
    `api/me/progress/${encodeURIComponent(itemId)}${
      episodeId ? `/${encodeURIComponent(episodeId)}` : ""
    }`;

  return {
    async test(): Promise<void> {
      await assertAudiobookshelf(server.baseUrl);
      readUser(await request("api/authorize", { method: "POST" }));
    },

    /** Where the person is in everything they have started. */
    async progress(): Promise<AbsProgress[]> {
      const answer = await request<{ user?: AbsUser }>("api/authorize", { method: "POST" });
      return readUser(answer).mediaProgress ?? [];
    },

    async itemProgress(itemId: string, episodeId?: string | null): Promise<AbsProgress | null> {
      const reply = await send(progressPath(itemId, episodeId));
      return reply.status === 404 ? null : readReply<AbsProgress>(reply);
    },

    async libraries(): Promise<AbsLibrary[]> {
      const answer = await request<{ libraries?: AbsLibrary[] }>("api/libraries");
      if (!Array.isArray(answer?.libraries)) throw new OwnServerError("wrong-server");
      return answer.libraries;
    },

    items(libraryId: string, page: number, size: number) {
      const query = new URLSearchParams({
        limit: String(size),
        page: String(page),
        sort: "media.metadata.title",
        minified: "1",
      });
      return request<{ results: AbsItem[]; total: number; limit: number; page: number }>(
        `api/libraries/${encodeURIComponent(libraryId)}/items?${query}`,
      );
    },

    async search(libraryId: string, text: string): Promise<AbsItem[]> {
      const query = new URLSearchParams({ q: text, limit: "50" });
      const answer = await request<{
        book?: { libraryItem: AbsItem }[];
        podcast?: { libraryItem: AbsItem }[];
      }>(`api/libraries/${encodeURIComponent(libraryId)}/search?${query}`);
      return [...(answer.book ?? []), ...(answer.podcast ?? [])].map((hit) => hit.libraryItem);
    },

    item: (id: string) => request<AbsItem>(`api/items/${encodeURIComponent(id)}?expanded=1`),

    /** Opens a session on the server, which is how it knows where listening stopped. */
    play(itemId: string, episodeId: string | undefined, join: boolean): Promise<AbsSession> {
      const onTv = exoAvailable();
      return request(
        `api/items/${encodeURIComponent(itemId)}/play${
          episodeId ? `/${encodeURIComponent(episodeId)}` : ""
        }`,
        {
          method: "POST",
          timeoutMs: 60_000,
          body: {
            deviceInfo: { clientName: "Harbor", clientVersion: "1" },
            supportedMimeTypes: onTv ? PLAYS.filter((type) => !NOT_ON_TV.has(type)) : PLAYS,
            mediaPlayer: onTv ? "ExoPlayer" : "mpv",
            forceDirectPlay: !join && !onTv,
            forceTranscode: join,
          },
        },
      );
    },

    /** False when the server has let go of the session, which happens after a restart. */
    async sync(
      sessionId: string,
      currentTime: number,
      timeListened: number,
      duration: number,
      close = false,
    ): Promise<boolean> {
      const reply = await send(
        `api/session/${encodeURIComponent(sessionId)}/${close ? "close" : "sync"}`,
        { method: "POST", body: { currentTime, timeListened, duration } },
      );
      if (reply.status === 404) return false;
      if (reply.status < 200 || reply.status >= 300) readReply(reply);
      return true;
    },

    /** Ends a session in which nothing was heard, so the saved place stays as it was. */
    async close(sessionId: string): Promise<void> {
      await send(`api/session/${encodeURIComponent(sessionId)}/close`, { method: "POST" });
    },

    async saveProgress(
      itemId: string,
      episodeId: string | null | undefined,
      currentTime: number,
      duration: number,
    ): Promise<void> {
      const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
      const reply = await send(progressPath(itemId, episodeId), {
        method: "PATCH",
        body: { duration, currentTime, progress, isFinished: isFinished(currentTime, duration) },
      });
      // The answer is the word OK, not data.
      if (reply.status < 200 || reply.status >= 300) readReply(reply);
    },

    /** Newer servers can stream a running session without a sign-in, so it never goes stale. */
    async answers(path: string): Promise<boolean> {
      const reply = await serverRequest(server.baseUrl, path, {
        method: "HEAD",
        timeoutMs: 8_000,
      }).catch(() => null);
      return reply?.status === 200;
    },

    cover: (item: AbsItem) =>
      item.media.coverPath
        ? `${server.baseUrl}/api/items/${encodeURIComponent(item.id)}/cover`
        : undefined,
    headers: () => bearer(secret()),
    /** The same, but renewed first when the sign-in is about to end. */
    async freshHeaders(): Promise<Record<string, string>> {
      const pair = readTokenPair(secret());
      if (pair && endsSoon(pair.access)) await renew(pair).catch(() => undefined);
      return bearer(secret());
    },
    renews: () => readTokenPair(secret()) !== null,
  };
}

/** The last stretch is usually credits, so being within it counts as done. */
export function isFinished(currentTime: number, duration: number): boolean {
  return duration > 0 && duration - currentTime <= Math.min(30, duration * 0.02);
}

export type AudiobookshelfClient = ReturnType<typeof makeAudiobookshelfClient>;
