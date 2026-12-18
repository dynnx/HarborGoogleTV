import { durableSetItem } from "@/lib/durable-store";
import { getSecret, setSecret } from "@/lib/secret-store";
import {
  clearServerImages,
  registerServerImages,
} from "@/lib/manga/sources/suwayomi/auth-registry";
import { normalizeServerOrigin } from "@/lib/media-server/transport";
import { OwnServerError } from "./errors";
import type { HeldServer, ServerLogin } from "./link";

export type OwnServerKind = "komga" | "kavita" | "opds" | "audiobookshelf";

/** "key" is an API key or token, "password" a user name and password, "none" an open feed. */
export type OwnServerAuth = "none" | "password" | "key";

export type OwnServer = {
  id: string;
  kind: OwnServerKind;
  name: string;
  baseUrl: string;
  auth: OwnServerAuth;
  username?: string;
};

export type OwnServerDraft = {
  kind: OwnServerKind;
  name: string;
  address: string;
  auth: OwnServerAuth;
  username?: string;
  secret?: string;
};

export const OWN_SERVERS_KEY = "harbor.own-servers.v1";
export const OWN_SERVER_SECRET = "harbor.own-server.token.v1";

/**
 * Some feeds carry the person's key inside the address, the way Kavita's does. The key is kept with
 * the other secrets and this word stands in for it everywhere an address is saved or shown.
 */
export const ADDRESS_KEY = "harbor-own-key";

const KINDS: readonly OwnServerKind[] = ["komga", "kavita", "opds", "audiobookshelf"];
const listeners = new Set<() => void>();
const registered = new Set<string>();

function read(): OwnServer[] {
  try {
    const value = JSON.parse(localStorage.getItem(OWN_SERVERS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(value)) return [];
    return value.filter(
      (server): server is OwnServer =>
        !!server &&
        typeof server.id === "string" &&
        typeof server.name === "string" &&
        typeof server.baseUrl === "string" &&
        KINDS.includes(server.kind),
    );
  } catch {
    return [];
  }
}

/** Where covers and pages of a server live, so the app can ask for them signed in. */
function imageBase(server: OwnServer): string {
  return server.kind === "opds" ? new URL(server.baseUrl).origin : `${server.baseUrl}/api`;
}

function basic(username: string, password: string): string {
  let raw = "";
  for (const byte of new TextEncoder().encode(`${username}:${password}`))
    raw += String.fromCharCode(byte);
  return `Basic ${btoa(raw)}`;
}

/** The headers that sign a request in. Kavita's short lived sign-in is added by its own client. */
export function ownServerHeaders(server: OwnServer, secret: string | null): Record<string, string> {
  if (server.auth === "none" || !secret) return {};
  if (server.auth === "password") return { Authorization: basic(server.username ?? "", secret) };
  if (server.kind === "komga") return { "X-API-Key": secret };
  if (server.kind === "kavita") return { "x-api-key": secret };
  return { Authorization: `Bearer ${audiobookshelfAccess(secret)}` };
}

/** Audiobookshelf may hand out a pair of tokens, which are kept together as one secret. */
export type TokenPair = { access: string; refresh: string };

export function readTokenPair(secret: string | null): TokenPair | null {
  if (!secret?.startsWith("{")) return null;
  try {
    const value = JSON.parse(secret) as Partial<TokenPair>;
    return typeof value.access === "string" && typeof value.refresh === "string"
      ? { access: value.access, refresh: value.refresh }
      : null;
  } catch {
    return null;
  }
}

function audiobookshelfAccess(secret: string): string {
  return readTokenPair(secret)?.access ?? secret;
}

function warmImages(): void {
  const wanted = new Set<string>();
  for (const server of read()) {
    let base: string;
    try {
      base = imageBase(server);
    } catch {
      continue;
    }
    wanted.add(base);
    registerServerImages(base, () => {
      const secret = ownServerSecret(server.id);
      return {
        headers: ownServerHeaders(server, secret),
        address: (url) => ownServerAddress(server, url),
        // Kavita before 0.9 only takes the key of a picture in its address. It is added when the
        // picture is asked for, so a saved cover never holds it.
        query: server.kind === "kavita" && secret ? { apiKey: secret } : undefined,
      };
    });
  }
  for (const base of registered) if (!wanted.has(base)) clearServerImages(base);
  registered.clear();
  for (const base of wanted) registered.add(base);
}

function write(servers: OwnServer[]): void {
  durableSetItem(OWN_SERVERS_KEY, JSON.stringify(servers));
  warmImages();
  for (const listener of listeners) listener();
}

export function ownServers(kind?: OwnServerKind): OwnServer[] {
  const all = read();
  return kind ? all.filter((server) => server.kind === kind) : all;
}

export function ownServer(id: string): OwnServer | undefined {
  return read().find((server) => server.id === id);
}

export function ownServerSecret(id: string): string | null {
  return getSecret(`${OWN_SERVER_SECRET}.${id}`);
}

function addressSecret(id: string): string {
  return `${OWN_SERVER_SECRET}.${id}.address`;
}

/** The sign-in as the person's other devices pass it on, kept when it isn't the one used here. */
function loginSecret(id: string): string {
  return `${OWN_SERVER_SECRET}.${id}.link`;
}

function readLogin(id: string): ServerLogin | null {
  try {
    const value = JSON.parse(getSecret(loginSecret(id)) ?? "null") as Partial<ServerLogin> | null;
    if (!value || typeof value !== "object") return null;
    const { username, password, key, usesKey } = value;
    return typeof username === "string" &&
      typeof password === "string" &&
      typeof key === "string" &&
      typeof usesKey === "boolean"
      ? { username, password, key, usesKey }
      : null;
  } catch {
    return null;
  }
}

/**
 * How each server signs in, for the person's other devices. Null when it can't be passed on: a
 * sign-in that isn't there right now, or an Audiobookshelf token that only works on this device.
 */
export function sharedOwnServers(): HeldServer[] {
  return read().map((server) => {
    const secret = ownServerSecret(server.id);
    const address =
      server.kind === "opds" ? ownServerAddress(server, server.baseUrl) : server.baseUrl;
    let login = readLogin(server.id);
    if (!login && server.auth === "none" && server.kind === "opds")
      login = { username: "", password: "", key: "", usesKey: false };
    else if (!login && secret && server.auth === "password")
      login = { username: server.username ?? "", password: secret, key: "", usesKey: false };
    else if (!login && secret && server.auth === "key" && !readTokenPair(secret))
      login = { username: "", password: "", key: secret, usesKey: true };
    return {
      server,
      shared: login ? { kind: server.kind, name: server.name, address, ...login } : null,
    };
  });
}

/** A server whose sign-in can't be read right now isn't one that was removed. */
export function ownServerSecretsMissing(): boolean {
  return read().some((server) => server.auth !== "none" && !ownServerSecret(server.id));
}

/** The address to really ask for. */
export function ownServerAddress(server: OwnServer, url: string): string {
  const key = url.includes(ADDRESS_KEY) ? getSecret(addressSecret(server.id)) : null;
  return key ? url.replaceAll(ADDRESS_KEY, key) : url;
}

/** The address as it may be saved, without the key. */
export function ownServerSafeAddress(server: OwnServer, url: string): string {
  const key = server.kind === "opds" ? getSecret(addressSecret(server.id)) : null;
  return key ? url.replaceAll(key, ADDRESS_KEY) : url;
}

/** The address as a person sees it in a list. */
export function shownAddress(url: string): string {
  return url.replaceAll(ADDRESS_KEY, "•••");
}

const KEY_SEGMENT = /\/opds\/([A-Za-z0-9_-]{16,})(?=\/|$)/;
const KEY_PARAMETER = /^(?:api[-_]?key|auth[-_]?key|key|token|access[-_]?token|password)$/i;

function splitAddressKey(url: URL): { url: string; key?: string } {
  let key = KEY_SEGMENT.exec(url.pathname)?.[1];
  for (const [name, value] of url.searchParams)
    if (!key && value.length >= 8 && KEY_PARAMETER.test(name)) key = value;
  return key && key !== ADDRESS_KEY
    ? { url: url.href.replaceAll(key, ADDRESS_KEY), key }
    : { url: url.href };
}

export function saveOwnServerSecret(id: string, secret: string | null): void {
  setSecret(`${OWN_SERVER_SECRET}.${id}`, secret);
}

export function subscribeOwnServers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function ownServerId(kind: OwnServerKind, baseUrl: string, username?: string): string {
  let hash = 2166136261;
  for (const char of `${baseUrl}\n${username ?? ""}`)
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return `own-${kind}-${(hash >>> 0).toString(36)}`;
}

/**
 * Reads what was typed in a form. A password inside the address is taken out of it, because the
 * address is kept in plain storage.
 */
export function ownServerFromDraft(
  draft: OwnServerDraft,
  existingId?: string,
): { server: OwnServer; secret: string | null; addressKey?: string } {
  const typed = draft.address.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `http://${typed}`);
    if (!typed || !/^https?:$/.test(url.protocol) || !url.hostname) throw new Error();
  } catch {
    throw new OwnServerError("bad-address");
  }
  let { auth, secret } = draft;
  let username = draft.username?.trim() || undefined;
  if (url.username && auth !== "key") {
    auth = "password";
    username ||= decodeURIComponent(url.username);
    secret ||= decodeURIComponent(url.password);
  }
  url.username = "";
  url.password = "";
  url.hash = "";
  let baseUrl: string;
  let addressKey: string | undefined;
  if (draft.kind === "opds") {
    const split = splitAddressKey(url);
    baseUrl = split.url;
    addressKey = split.key;
  } else {
    baseUrl = normalizeServerOrigin(url.href);
    // People paste the page they are looking at, not the root of the server.
    baseUrl = baseUrl.replace(
      /\/(?:login|libraries|library|dashboard|home|api|audiobookshelf\/login)(?:\/.*)?$/i,
      (part) => (part.toLowerCase().startsWith("/audiobookshelf") ? "/audiobookshelf" : ""),
    );
  }
  if (auth !== "password") username = undefined;
  const server: OwnServer = {
    id: existingId ?? ownServerId(draft.kind, baseUrl, username),
    kind: draft.kind,
    name: draft.name.trim() || url.hostname,
    baseUrl,
    auth,
    ...(username ? { username } : {}),
  };
  // A saved password or key belongs to one server. It is never sent to another address.
  const before = existingId ? ownServer(existingId) : undefined;
  const same = !!before && new URL(before.baseUrl).origin === url.origin;
  if (baseUrl.includes(ADDRESS_KEY) && !addressKey && !same)
    throw new OwnServerError("bad-address");
  const kept = existingId && !secret && same ? ownServerSecret(existingId) : null;
  return {
    server,
    secret: auth === "none" ? null : secret || kept,
    ...(addressKey ? { addressKey } : {}),
  };
}

/**
 * `login` is the sign-in as other devices pass it on, when it differs from the one used here.
 * Left out, it is kept while the secret stays the same.
 */
export function saveOwnServer(
  server: OwnServer,
  secret: string | null,
  addressKey?: string,
  login?: ServerLogin | null,
): void {
  if (login !== undefined) setSecret(loginSecret(server.id), login ? JSON.stringify(login) : null);
  else if (ownServerSecret(server.id) !== secret) setSecret(loginSecret(server.id), null);
  saveOwnServerSecret(server.id, secret);
  if (addressKey) setSecret(addressSecret(server.id), addressKey);
  else if (!server.baseUrl.includes(ADDRESS_KEY)) setSecret(addressSecret(server.id), null);
  const all = read();
  write(
    all.some((item) => item.id === server.id)
      ? all.map((item) => (item.id === server.id ? server : item))
      : [...all, server],
  );
}

export function removeOwnServer(id: string): void {
  saveOwnServerSecret(id, null);
  setSecret(addressSecret(id), null);
  setSecret(loginSecret(id), null);
  write(read().filter((server) => server.id !== id));
}

const SOURCE_LISTS = ["harbor.manga.sources.v1", "harbor.ebook.sources.v1"];

/** One server can be in both the manga and the eBook list. It goes when neither has it any more. */
export function releaseOwnServer(id: string): void {
  const used = SOURCE_LISTS.some((key) => localStorage.getItem(key)?.includes(JSON.stringify(id)));
  if (!used) removeOwnServer(id);
}

warmImages();
