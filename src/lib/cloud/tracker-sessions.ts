import * as anilist from "@/lib/anilist/session";
import * as mal from "@/lib/mal/session";
import { ownAppId } from "@/lib/own-app-ids";
import * as simkl from "@/lib/simkl/session";
import { STREMIO_SYNCED_EVENT, stremioSessionKey, type StremioSynced } from "@/lib/stremio-session";
import * as trakt from "@/lib/trakt/session";
import type { Json } from "@/lib/tv-link/sync";
import type { SessionName } from "@/lib/tv-link/vault-lines";

type Fields = Record<string, Json>;

const text = (value: Json | undefined): string | null =>
  typeof value === "string" && value.length > 0 && value.length <= 4096 ? value : null;
const count = (value: Json | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
const drop = (fields: Record<string, Json | undefined>): Fields =>
  Object.fromEntries(
    Object.entries(fields).filter(([, v]) => v !== undefined && v !== null),
  ) as Fields;

type Store = { get: () => Json; set: (value: Json) => void };

/** The five sign-ins in the shapes every Harbor shares; one a device can't use is left alone. */
export function trackerSessions(
  profile: () => string,
  shared: () => boolean,
): Record<SessionName, Store> {
  return {
    // A sign-in from somebody's own Trakt app is used under that app's id. Calls work without its
    // secret, but a refresh needs it: this app never refreshes such a sign-in itself and waits for
    // the device with the secret to send the new pair.
    trakt: {
      get: () => {
        const held = trakt.getSession();
        if (!held) return null;
        return drop({
          accessToken: held.accessToken,
          refreshToken: held.refreshToken,
          createdAt: held.createdAt,
          expiresIn: held.expiresIn,
          username: held.username,
          ...(held.clientId ? { own: true, clientId: held.clientId } : {}),
        });
      },
      set: (value) => {
        const v = value as Fields;
        const accessToken = text(v.accessToken);
        const refreshToken = text(v.refreshToken);
        const createdAt = count(v.createdAt);
        const expiresIn = count(v.expiresIn);
        const clientId = v.own === true ? text(v.clientId) : null;
        if (!accessToken || !refreshToken || createdAt === null || expiresIn === null) return;
        if (v.own === true && !clientId) return;
        const held = trakt.getSession();
        if (held?.accessToken === accessToken && held.refreshToken === refreshToken) return;
        // An older pair than this device's own is spent already.
        if (held && createdAt < held.createdAt) return;
        trakt.setSession({
          accessToken,
          refreshToken,
          createdAt,
          expiresIn,
          username: text(v.username),
          ...(clientId ? { clientId } : {}),
        });
      },
    },
    simkl: {
      get: () => {
        const held = simkl.getSession();
        if (!held) return null;
        return drop({
          accessToken: held.accessToken,
          username: held.username,
          ...(held.clientId ? { own: true, clientId: held.clientId } : {}),
        });
      },
      // A Simkl sign-in never runs out, so one from somebody's own app works fully under its id.
      set: (value) => {
        const v = value as Fields;
        const accessToken = text(v.accessToken);
        const clientId = v.own === true ? text(v.clientId) : null;
        if (!accessToken || (v.own === true && !clientId)) return;
        const held = simkl.getSession();
        if (held?.accessToken === accessToken && (held.clientId ?? null) === clientId) return;
        simkl.setSession({
          accessToken,
          username: text(v.username),
          ...(clientId ? { clientId } : {}),
        });
      },
    },
    // An AniList token works whichever app asked for it.
    anilist: {
      get: () => {
        const held = anilist.getSession();
        if (!held) return null;
        const own = ownAppId("anilist");
        return drop({
          accessToken: held.accessToken,
          userId: held.userId,
          userName: held.userName,
          expiresAt: held.expiresAt,
          ...(own ? { own: true, clientId: own } : {}),
        });
      },
      set: (value) => {
        const v = value as Fields;
        const accessToken = text(v.accessToken);
        const userId = count(v.userId);
        const userName = text(v.userName);
        const expiresAt = count(v.expiresAt);
        if (!accessToken || userId === null || !userName || expiresAt === null) return;
        const held = anilist.getSession();
        if (held?.accessToken === accessToken) return;
        anilist.setSession({
          accessToken,
          createdAt: Date.now(),
          expiresAt,
          userId,
          userName,
          avatar: held?.userId === userId ? held.avatar : null,
        });
      },
    },
    // A MyAnimeList sign-in carries the app id it refreshes with, so any device can keep it.
    mal: {
      get: () => {
        const held = mal.getSession();
        if (!held) return null;
        return drop({
          accessToken: held.accessToken,
          refreshToken: held.refreshToken,
          expiresAt: held.expiresAt,
          userName: held.userName,
          ...(held.clientId ? { own: true, clientId: held.clientId } : {}),
        });
      },
      set: (value) => {
        const v = value as Fields;
        const accessToken = text(v.accessToken);
        const refreshToken = text(v.refreshToken);
        const expiresAt = count(v.expiresAt);
        const userName = text(v.userName);
        const clientId = text(v.clientId);
        if (!accessToken || !refreshToken || expiresAt === null || !userName) return;
        if (v.own === true && !clientId) return;
        const held = mal.getSession();
        if (held?.accessToken === accessToken && held.refreshToken === refreshToken) return;
        mal.setSession({
          accessToken,
          refreshToken,
          createdAt: Date.now(),
          expiresAt,
          userName,
          clientId: v.own === true && clientId ? clientId : undefined,
        });
      },
    },
    // A profile that uses another profile's Stremio account has none of its own to pass on.
    stremio: {
      get: () => {
        if (shared()) return null;
        try {
          const raw = localStorage.getItem(stremioSessionKey(profile()));
          const held = raw
            ? (JSON.parse(raw) as { authKey?: unknown; user?: { email?: unknown } })
            : null;
          if (typeof held?.authKey !== "string" || !held.authKey) return null;
          const email =
            typeof held.user?.email === "string" && held.user.email ? held.user.email : null;
          return drop({ authKey: held.authKey, email });
        } catch {
          return null;
        }
      },
      set: (value) => {
        const v = value as Fields;
        const authKey = text(v.authKey);
        if (!authKey || shared()) return;
        const detail: StremioSynced = { profile: profile(), authKey, email: text(v.email) };
        window.dispatchEvent(new CustomEvent(STREMIO_SYNCED_EVENT, { detail }));
      },
    },
  };
}

export function subscribeTrackerSessions(notify: () => void): () => void {
  const stops = [trakt, simkl, anilist, mal].map((store) => store.subscribeSession(notify));
  window.addEventListener("harbor:stremio-account-changed", notify);
  return () => {
    for (const stop of stops) stop();
    window.removeEventListener("harbor:stremio-account-changed", notify);
  };
}
