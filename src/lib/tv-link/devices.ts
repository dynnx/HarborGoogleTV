import { hashToken, randomHex, sameSecret } from "@/lib/lan-trust-host";
import type { LinkDevice } from "./types";

const DEVICES_KEY = "harbor.tvlink.devices.v1";
const ON_KEY = "harbor.tvlink.on";
const ID_KEY = "harbor.tvlink.id";
const PORT_KEY = "harbor.tvlink.port";
const MAX_DEVICES = 10;

const listeners = new Set<() => void>();
let list: LinkDevice[] | null = null;

function emit(): void {
  for (const fn of listeners) fn();
}

function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* kept for this session */
  }
}

function held(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function clean(row: unknown): LinkDevice[] {
  const r = row as Partial<LinkDevice> | null;
  if (!r || typeof r.id !== "string" || typeof r.name !== "string") return [];
  if (typeof r.tokenHash !== "string" || !/^[0-9a-f]{64}$/.test(r.tokenHash)) return [];
  return [
    {
      id: r.id,
      name: r.name,
      tokenHash: r.tokenHash,
      pairedAt: typeof r.pairedAt === "number" ? r.pairedAt : 0,
      ...(typeof r.profile === "string" && r.profile ? { profile: r.profile } : {}),
      ...(r.sync === false ? { sync: false } : {}),
      ...(typeof r.key === "string" && r.key.length < 200 ? { key: r.key } : {}),
      ...(r.gives === true ? { gives: true } : {}),
      ...(r.met === true ? { met: true } : {}),
      ...(typeof r.syncedAt === "number" ? { syncedAt: r.syncedAt } : {}),
    },
  ];
}

export function subscribeLinkDevices(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** The paired iPhones, newest first. */
export function linkDevices(): LinkDevice[] {
  if (list) return list;
  try {
    const raw: unknown = JSON.parse(held(DEVICES_KEY) || "[]");
    list = Array.isArray(raw) ? raw.flatMap(clean) : [];
  } catch {
    list = [];
  }
  return list;
}

function save(next: LinkDevice[]): void {
  list = next;
  keep(DEVICES_KEY, JSON.stringify(next));
  emit();
}

/** Pairs a phone (again) and returns its new token. Only a digest of it is kept. */
export async function addLinkDevice(
  id: string,
  name: string,
  more: Pick<LinkDevice, "profile" | "key"> = {},
): Promise<string> {
  const token = randomHex(32);
  const tokenHash = await hashToken(token);
  const device: LinkDevice = { id, name, tokenHash, pairedAt: Date.now(), ...more };
  save([device, ...linkDevices().filter((d) => d.id !== id)].slice(0, MAX_DEVICES));
  return token;
}

export async function findLinkDevice(token: string): Promise<LinkDevice | null> {
  if (!token || token.length > 256) return null;
  const hash = await hashToken(token);
  return linkDevices().find((d) => sameSecret(hash, d.tokenHash)) ?? null;
}

export function updateLinkDevice(
  id: string,
  patch: Partial<Pick<LinkDevice, "profile" | "sync" | "syncedAt" | "gives" | "met">>,
): void {
  save(linkDevices().map((device) => (device.id === id ? { ...device, ...patch } : device)));
}

export function forgetLinkDevice(id: string): void {
  save(linkDevices().filter((d) => d.id !== id));
}

/** On from the start on a television. A computer opens the door only when asked to. */
export function linkEnabled(): boolean {
  const chosen = held(ON_KEY);
  return chosen ? chosen !== "0" : "HarborLink" in globalThis;
}

export function setLinkEnabled(on: boolean): void {
  keep(ON_KEY, on ? "1" : "0");
  emit();
}

/** Tells this television apart from others on the network. */
export function linkId(): string {
  const id = held(ID_KEY);
  if (id) return id;
  const fresh = randomHex(16);
  keep(ID_KEY, fresh);
  return fresh;
}

/** The same port each time, so a phone that remembers the address reconnects at once. */
export function linkPort(): number {
  return Number(held(PORT_KEY)) || 0;
}

export function setLinkPort(port: number): void {
  if (port !== linkPort()) keep(PORT_KEY, String(port));
}
