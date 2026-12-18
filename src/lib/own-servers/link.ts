import { sha256 } from "@noble/hashes/sha2";
import type { Json } from "@/lib/tv-link/sync";
import { cleanText } from "@/lib/tv-link/types";
import type { OwnServer, OwnServerKind } from "./store";

/**
 * Own servers on the sealed part of the link, so a password is typed once. Names and fields are
 * the iPhone's and the Apple TV's (OwnServerLink.swift): every Harbor finds the same server under
 * the same key.
 */
export const SERVER_PREFIX = "key|server|";

const KINDS: readonly OwnServerKind[] = ["komga", "kavita", "opds", "audiobookshelf"];
const NAMES: Record<OwnServerKind, string> = {
  komga: "Komga",
  kavita: "Kavita",
  opds: "OPDS feed",
  audiobookshelf: "Audiobookshelf",
};

/** How a server signs in, as the other Harbors pass it on. */
export type ServerLogin = { username: string; password: string; key: string; usesKey: boolean };

/** A server as the other Harbors send it. `address` is the whole feed address for OPDS. */
export type SharedServer = { kind: OwnServerKind; name: string; address: string } & ServerLogin;

/** One server held here, ready to be sent; null when its sign-in can't be passed on. */
export type HeldServer = { server: OwnServer; shared: SharedServer | null };

function hex(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}

/** The same server on two devices, whatever each calls it: the first 16 bytes of a SHA-256. */
export function serverKey(shared: Pick<SharedServer, "kind" | "address" | "username" | "usesKey">) {
  const parts = [shared.kind, shared.address, shared.usesKey ? "" : shared.username];
  return SERVER_PREFIX + hex(sha256(new TextEncoder().encode(parts.join("\n"))).slice(0, 16));
}

export function serverValue(shared: SharedServer): Json {
  return {
    kind: shared.kind,
    name: shared.name,
    address: shared.address,
    username: shared.usesKey ? "" : shared.username,
    password: shared.password,
    key: shared.key,
    usesKey: shared.usesKey,
  };
}

/** Nil when one can't be used here; it is then left as it is everywhere. */
export function readSharedServer(value: Json | undefined): SharedServer | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const kind = value.kind as OwnServerKind;
  if (typeof kind !== "string" || !KINDS.includes(kind)) return null;
  const address = cleanText(value.address, 2000);
  if (!address) return null;
  try {
    const url = new URL(address);
    if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password)
      return null;
  } catch {
    return null;
  }
  const usesKey = value.usesKey === true;
  const username = usesKey ? "" : (cleanText(value.username, 300) ?? "");
  const password = cleanText(value.password, 400) ?? "";
  const key = cleanText(value.key, 1000) ?? "";
  if (kind !== "opds" && !password && !key) return null;
  return {
    kind,
    name: cleanText(value.name, 120) ?? NAMES[kind],
    address,
    username,
    password,
    key,
    usesKey,
  };
}

export function serverValues(held: readonly HeldServer[]): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const { shared } of held) {
    if (!shared) continue;
    const key = serverKey(shared);
    if (!(key in out)) out[key] = serverValue(shared);
  }
  return out;
}

const sameLogin = (a: SharedServer, b: SharedServer): boolean =>
  a.usesKey === b.usesKey && (a.usesKey ? a.key === b.key : a.username === b.username);

/** What changes from another device mean here. */
export function planServers(
  changes: Record<string, Json>,
  held: readonly HeldServer[],
): { remove: string[]; save: { shared: SharedServer; id?: string }[] } {
  const known = new Map<string, HeldServer>();
  for (const item of held) if (item.shared) known.set(serverKey(item.shared), item);
  const names = Object.keys(changes).sort();
  const gone = names.flatMap((name) => {
    const item = changes[name] === null ? known.get(name) : undefined;
    return item ? [item] : [];
  });
  const save: { shared: SharedServer; id?: string }[] = [];
  for (const name of names) {
    const shared = readSharedServer(changes[name]);
    if (!shared || serverKey(shared) !== name) continue;
    let old = known.get(name);
    // Moved to another address: it stays the same server, with everything saved from it.
    if (!old) {
      const moved = gone.findIndex(
        (item) => item.shared && item.server.kind === shared.kind && sameLogin(item.shared, shared),
      );
      if (moved >= 0) old = gone.splice(moved, 1)[0];
    }
    if (
      old?.shared &&
      JSON.stringify(serverValue(old.shared)) === JSON.stringify(serverValue(shared))
    )
      continue;
    save.push(old ? { shared, id: old.server.id } : { shared });
  }
  return { remove: gone.map((item) => item.server.id), save };
}
