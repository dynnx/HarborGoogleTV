import { parseInviteParams, parseTogetherDeepLink, type ParsedInvite } from "./invite";
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from "./protocol";

/** What someone typed into a room, relay or invite field. */
export type RoomEntry =
  | { kind: "invite"; invite: ParsedInvite }
  | { kind: "relay"; url: string }
  | { kind: "code"; code: string }
  | { kind: "none" };

const HEALTH_TIMEOUT_MS = 8_000;

/** The keys of an on-screen code pad, in rows. The look-alikes I, O, 0 and 1 are never used. */
export function codeKeyRows(columns: number): string[][] {
  const keys = ROOM_CODE_ALPHABET.split("");
  const rows: string[][] = [];
  for (let i = 0; i < keys.length; i += columns) rows.push(keys.slice(i, i + columns));
  return rows;
}

export function addToCode(code: string, char: string): string {
  const c = char.toUpperCase();
  if (c.length !== 1 || !ROOM_CODE_ALPHABET.includes(c) || code.length >= ROOM_CODE_LENGTH)
    return code;
  return code + c;
}

/** The address people recognise a relay by: no scheme, no path. */
export function relayHost(url: string): string {
  return url
    .trim()
    .replace(/^[a-z]+:\/\//i, "")
    .replace(/[/?#].*$/, "");
}

/** A typed relay address as a WebSocket address, or null when it cannot be one. */
export function relayAddress(text: string): string | null {
  const raw = text.trim();
  if (!raw || /\s/.test(raw)) return null;
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `wss://${raw}`;
  let url: URL;
  try {
    url = new URL(full.replace(/^http(s?):/i, "ws$1:"));
  } catch {
    return null;
  }
  if (url.protocol !== "ws:" && url.protocol !== "wss:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  const name = url.hostname;
  if (!name.includes(".") && !name.startsWith("[") && name !== "localhost") return null;
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`;
}

function inviteIn(text: string): ParsedInvite | null {
  const deep = parseTogetherDeepLink(text);
  if (deep) return deep;
  try {
    return parseInviteParams(new URL(text).searchParams);
  } catch {
    return null;
  }
}

export function interpretRoomEntry(text: string): RoomEntry {
  const raw = text.trim();
  const invite = inviteIn(raw);
  // Listen rooms share the link format, and this screen has nowhere to play one.
  if (invite && invite.roomCode.length === ROOM_CODE_LENGTH) return { kind: "invite", invite };
  if (invite) return { kind: "none" };
  const compact = raw.replace(/[\s-]/g, "").toUpperCase();
  if (compact.length === ROOM_CODE_LENGTH && [...compact].every((c) => /[A-Z0-9]/.test(c)))
    return { kind: "code", code: compact };
  const url = relayAddress(raw);
  return url ? { kind: "relay", url } : { kind: "none" };
}

export type RelayCheck = { ok: true; version: number | null } | { ok: false };

/**
 * Asks the relay whether it is one. Plain fetch on purpose: rooms run over the
 * page's own WebSocket, so this must be refused wherever that would be.
 */
export async function checkRelay(url: string, get: typeof fetch = fetch): Promise<RelayCheck> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), HEALTH_TIMEOUT_MS);
  try {
    const res = await get(`${url.replace(/^ws/i, "http").replace(/\/+$/, "")}/health`, {
      signal: abort.signal,
    });
    if (!res.ok) return { ok: false };
    const body = (await res.json()) as { service?: unknown; version?: unknown } | null;
    const version = typeof body?.version === "number" ? body.version : null;
    const named = typeof body?.service === "string" && /relay/i.test(body.service);
    return named || version !== null ? { ok: true, version } : { ok: false };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}
