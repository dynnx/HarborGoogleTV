import type { CastKind } from "./media";
import type { CastFound, CastWire } from "./port";
import { xmlTag } from "./text";

export type DlnaVendor = "samsung" | "sony" | "panasonic" | "other";

export type CastDevice = {
  id: string;
  name: string;
  model: string;
  kind: CastKind;
  host: string;
  /** Chromecast only: it is not always the same one. */
  port: number;
  /** DLNA: where it takes orders. Roku: where its control service starts. */
  control: string;
  /** DLNA: where it takes the volume, when it does. */
  volume: string | null;
  vendor: DlnaVendor;
  soundOnly: boolean;
};

const SPEAKER =
  /sonos|echo dot|echo studio|home ?pod|google home mini|nest (home )?mini|nest audio|chromecast audio|speaker|soundbar|playbar|play:[135]|era [13]00/;
const SCREEN = /nest hub|echo show|\btv\b|display/;

function looksSoundOnly(name: string, model: string): boolean {
  const both = `${name} ${model}`.toLowerCase();
  return !SCREEN.test(both) && SPEAKER.test(both);
}

function vendorOf(name: string, model: string, maker: string): DlnaVendor {
  const all = `${name} ${model} ${maker}`.toLowerCase();
  if (all.includes("samsung")) return "samsung";
  if (maker.toLowerCase().includes("sony") || /bravia|\b(kdl|kd|xbr)-/.test(all)) return "sony";
  if (/panasonic|viera/.test(all)) return "panasonic";
  return "other";
}

const fields = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const word = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const plainHost = (host: string): string => host.replace(/%.*$/, "").toLowerCase();

export function readChromecasts(casts: unknown): CastDevice[] {
  return list(casts).flatMap((one): CastDevice[] => {
    const row = fields(one);
    const host = word(row.host);
    const port = Number(row.port);
    const model = word(row.model);
    const name = word(row.name) || model || "Chromecast";
    if (!host || !Number.isInteger(port) || port <= 0) return [];
    const caps = word(row.caps);
    return [
      {
        id: `chromecast-${word(row.id) || `${host}:${port}`}`,
        name,
        model,
        kind: "chromecast",
        host,
        port,
        control: "",
        volume: null,
        vendor: "other",
        // The first bit says that it has a screen.
        soundOnly: /^\d+$/.test(caps) ? (Number(caps) & 1) === 0 : looksSoundOnly(name, model),
      },
    ];
  });
}

type Reply = { host: string; st: string; id: string; location: string };

/**
 * Anything on the Wi-Fi can answer, so only an address of the device that answered counts: a
 * forged one can't send Pier elsewhere.
 */
export function readReplies(replies: unknown): Reply[] {
  return list(replies).flatMap((one): Reply[] => {
    const from = word(fields(one).from);
    const said: Record<string, string> = {};
    for (const line of word(fields(one).text).split(/\r?\n/)) {
      const colon = line.indexOf(":");
      const key = line.slice(0, Math.max(0, colon)).trim().toLowerCase();
      if (key && !(key in said)) said[key] = line.slice(colon + 1).trim();
    }
    const { location = "", usn = "" } = said;
    const st = (said.st ?? said.nt ?? "").toLowerCase();
    let host = "";
    try {
      const url = new URL(location);
      if (url.protocol === "http:") host = url.hostname;
    } catch {
      return [];
    }
    if (!st || !usn || !host || host !== from) return [];
    return [{ host, st, id: /uuid:(.+?)(?:::|$)/i.exec(usn)?.[1] ?? location, location }];
  });
}

const RENDERER = /mediarenderer|avtransport|renderingcontrol|dial-multiscreen-org:service:dial/;

/** Where these TVs keep their player when they only tell of their app launcher. */
function samsungGuesses(host: string): string[] {
  const numbered = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20].map((n) => `http://${host}:7676/smp_${n}_`);
  return [...numbered, ...[9197, 9999, 9080, 7677].map((port) => `http://${host}:${port}/dmr`)];
}

function serviceUrl(xml: string, service: string, base: string): string | null {
  for (const block of xml.split("<service>").slice(1)) {
    const one = block.split("</service>")[0];
    if (!one.includes(`:${service}:`)) continue;
    const path = xmlTag(one, "controlURL");
    if (path) return new URL(path, new URL("/", base)).toString();
  }
  return null;
}

async function describe(wire: CastWire, id: string, location: string): Promise<CastDevice | null> {
  const { status, body } = await wire.http({ method: "GET", url: location, ms: 2000 });
  if (status !== 200) return null;
  const control = serviceUrl(body, "AVTransport", location);
  const host = new URL(location).hostname;
  // It may only take orders at its own address.
  if (!control || new URL(control).hostname !== host) return null;
  const volume = serviceUrl(body, "RenderingControl", location);
  const model = xmlTag(body, "modelName") ?? "";
  const name = xmlTag(body, "friendlyName") || xmlTag(body, "roomName") || model || "TV";
  return {
    id: `dlna-${id}`,
    name,
    model,
    kind: "dlna",
    host,
    port: 0,
    control,
    volume: volume && new URL(volume).hostname === host ? volume : null,
    vendor: vendorOf(name, model, xmlTag(body, "manufacturer") ?? ""),
    soundOnly: looksSoundOnly(name, model),
  };
}

async function firstOf(tries: Promise<CastDevice | null>[]): Promise<CastDevice | null> {
  const all = await Promise.all(tries.map((one) => one.catch(() => null)));
  return all.find((one) => one !== null) ?? null;
}

async function findDlna(wire: CastWire, replies: Reply[]): Promise<CastDevice[]> {
  const told = new Map<string, Set<string>>();
  for (const { id, st, location } of replies) {
    if (RENDERER.test(st)) told.set(id, (told.get(id) ?? new Set()).add(location));
  }
  const found = await Promise.all(
    [...told].map(async ([id, locations]) => {
      const known = await firstOf([...locations].map((at) => describe(wire, id, at)));
      if (known) return known;
      const { hostname } = new URL([...locations][0]);
      return firstOf(samsungGuesses(hostname).map((at) => describe(wire, id, at)));
    }),
  );
  return found.filter((one): one is CastDevice => one !== null);
}

async function findRokus(wire: CastWire, replies: Reply[]): Promise<CastDevice[]> {
  const bases = new Map<string, { base: string; host: string }>();
  for (const { id, st, host, location } of replies) {
    const { port, origin } = new URL(location);
    if (st.includes("roku:ecp") && port === "8060") bases.set(id, { base: `${origin}/`, host });
  }
  return Promise.all(
    [...bases].map(async ([id, { base, host }]): Promise<CastDevice> => {
      const url = `${base}query/device-info`;
      const { body } = await wire
        .http({ method: "GET", url, ms: 3000 })
        .catch(() => ({ body: "" }));
      const model = xmlTag(body, "model-name") ?? "";
      const name =
        xmlTag(body, "friendly-device-name") || xmlTag(body, "user-device-name") || model || "Roku";
      return {
        id: `roku-${id}`,
        name,
        model,
        kind: "roku",
        host,
        port: 8060,
        control: base,
        volume: null,
        vendor: "other",
        soundOnly: false,
      };
    }),
  );
}

/** One row per TV: what speaks several of these languages is kept once, in the best one. */
export function oneEach(devices: CastDevice[], own: string[]): CastDevice[] {
  const mine = new Set(own.map(plainHost));
  const others = devices.filter(({ host }) => !mine.has(plainHost(host)));
  const taken = new Set<string>();
  const kept: CastDevice[] = [];
  for (const kind of ["chromecast", "roku", "dlna"] as const) {
    const ofKind = others.filter((one) => one.kind === kind);
    const fresh = ofKind.filter(
      // A group of speakers shares the address of one of them, so Chromecasts are all kept.
      ({ host, name }) => kind === "chromecast" || !(taken.has(host) || taken.has(`=${name}`)),
    );
    for (const one of fresh) {
      if (kind !== "chromecast" && taken.has(one.host)) continue;
      taken.add(one.host);
      kept.push(one);
    }
    for (const { name } of fresh) taken.add(`=${name}`);
  }
  return kept.sort((a, b) => a.name.localeCompare(b.name));
}

export async function readFound(wire: CastWire, found: CastFound): Promise<CastDevice[]> {
  const own = list(found.own).map(word);
  const mine = new Set(own.map(plainHost));
  const replies = readReplies(found.replies).filter(({ host }) => !mine.has(host));
  const [dlna, rokus] = await Promise.all([findDlna(wire, replies), findRokus(wire, replies)]);
  return oneEach([...readChromecasts(found.casts), ...rokus, ...dlna], own);
}
