import { durableSetItem } from "@/lib/durable-store";
import { safeFetch } from "@/lib/safe-fetch";

// "Tell me when it goes live" for Twitch channels, checked while Harbor is open.

export type TwitchChannel = { login: string; name: string };

/** The organisers' own channels, offered to follow. Any other channel can be added by name. */
export const OFFICIAL_TWITCH_CHANNELS: readonly TwitchChannel[] = [
  { login: "valorant", name: "VALORANT" },
  { login: "valorant_americas", name: "VCT Americas" },
  { login: "valorant_emea", name: "VCT EMEA" },
  { login: "valorant_pacific", name: "VCT Pacific" },
  { login: "riotgames", name: "Riot Games" },
  { login: "lck", name: "LCK" },
  { login: "lec", name: "LEC" },
  { login: "lcs", name: "LCS" },
  { login: "eslcs", name: "ESL Counter-Strike" },
  { login: "blastpremier", name: "BLAST Premier" },
  { login: "pgl", name: "PGL" },
  { login: "starladder_cs_en", name: "StarLadder" },
  { login: "cct_cs", name: "CCT" },
  { login: "esl_dota2", name: "ESL Dota 2" },
  { login: "pgl_dota2", name: "PGL Dota 2" },
  { login: "dota2ti", name: "The International" },
];

export type LiveAlerts = {
  followed: TwitchChannel[];
  /** Followed channels that were on air at the last check, so each stream alerts once. */
  seen: string[];
};

const KEY = "harbor.sports.live-alerts.v1";
const MAX_CHANNELS = 50;
const LOGIN = /^[a-z0-9_]{3,25}$/;
const subscribers = new Set<() => void>();
let raw: string | null = null;
let cache: LiveAlerts = { followed: [], seen: [] };

/** A channel name, or its twitch.tv address, as Twitch writes it. */
export function twitchLogin(text: string): string | null {
  const login = text
    .trim()
    .toLowerCase()
    .replace(/^(?:https?:\/\/)?(?:www\.|m\.)?twitch\.tv\//, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "");
  return LOGIN.test(login) ? login : null;
}

export function parseLiveAlerts(text: string | null): LiveAlerts {
  let value: { followed?: unknown; seen?: unknown } | null;
  try {
    value = JSON.parse(text ?? "null");
  } catch {
    value = null;
  }
  const followed = (Array.isArray(value?.followed) ? value.followed : [])
    .filter((item) => !!item && typeof item.login === "string" && LOGIN.test(item.login))
    .slice(0, MAX_CHANNELS)
    .map((item) => ({
      login: item.login,
      name: typeof item.name === "string" && item.name ? item.name : item.login,
    }));
  const logins = new Set(followed.map((item) => item.login));
  const seen = (Array.isArray(value?.seen) ? value.seen : []).filter((login) => logins.has(login));
  return { followed, seen };
}

export function readLiveAlerts(): LiveAlerts {
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    return cache;
  }
  if (text !== raw) {
    raw = text;
    cache = parseLiveAlerts(text);
  }
  return cache;
}

function write(next: LiveAlerts): void {
  durableSetItem(KEY, JSON.stringify(next));
  subscribers.forEach((notify) => notify());
}

export function subscribeLiveAlerts(notify: () => void): () => void {
  subscribers.add(notify);
  return () => {
    subscribers.delete(notify);
  };
}

/** A channel already on air does not alert for the stream it is in. */
export function toggleLiveAlert(channel: TwitchChannel, liveNow = false): void {
  const { followed, seen } = readLiveAlerts();
  const rest = seen.filter((login) => login !== channel.login);
  write(
    followed.some((item) => item.login === channel.login)
      ? { followed: followed.filter((item) => item.login !== channel.login), seen: rest }
      : {
          followed: [...followed, channel].slice(-MAX_CHANNELS),
          seen: liveNow ? [...rest, channel.login] : rest,
        },
  );
}

/** What to announce after a check. A channel that did not answer keeps what was known about it. */
export function liveAlertStep(
  state: LiveAlerts,
  live: ReadonlyMap<string, boolean>,
): { announce: TwitchChannel[]; seen: string[] } {
  const on = (login: string) => live.get(login) ?? state.seen.includes(login);
  return {
    announce: state.followed.filter((item) => on(item.login) && !state.seen.includes(item.login)),
    seen: state.followed.filter((item) => on(item.login)).map((item) => item.login),
  };
}

export function recordSeenLive(seen: string[]): void {
  const state = readLiveAlerts();
  if (seen.join() !== state.seen.join()) write({ ...state, seen });
}

/** Twitch publishes a still for a channel on air, and redirects to a placeholder for any other. */
export async function fetchLiveChannels(
  logins: string[],
  signal: AbortSignal,
): Promise<Map<string, boolean>> {
  const bucket = Math.floor(Date.now() / 60_000);
  const live = new Map<string, boolean>();
  await Promise.all(
    logins.map(async (login) => {
      try {
        const response = await safeFetch(
          `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-80x45.jpg?t=${bucket}`,
          { redirect: "manual", signal },
        );
        if (response.ok) live.set(login, true);
        else if (response.type === "opaqueredirect" || [302, 404].includes(response.status))
          live.set(login, false);
      } catch {
        /* No answer is not "off air". */
      }
    }),
  );
  return live;
}
