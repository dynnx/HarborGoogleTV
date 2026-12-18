import type { InstalledAddon } from "@/lib/addon-store";
import type { Settings } from "@/lib/settings/types";
import { canonical, type Json, type SyncLine } from "@/lib/tv-link/sync";

// How Home is arranged, the same on every Harbor: the iPhone, the Apple TV, the Mac, Google TV and
// the server. Each app names its rows its own way, so the keys under `key|home|` name them one way
// for all: the web's names for Harbor's own rows, and `addon:<manifest id>:<type>:<catalog id>` for
// an addon's. It travels sealed with the addons, like them.
//
// Every row's switches are keys of their own (`key|home|hidden|<row>`, `name|`, `top|`, `shown|`),
// and the order is one more (`key|home|order`), so two devices that change different rows at the
// same moment both keep their change.
//
// CloudSync.swift (`CloudLayout`) does exactly the same, down to the order of every list: the
// same value must come out of every app, or two of them would pass it back and forth forever.

export const HOME_FAMILY = "key|home|";
export const HOME_ORDER = "key|home|order";
const HIDDEN = "hidden|";
const NAME = "name|";
/** `true` for a numbered Top 10, `false` for a Top 10 turned back into an ordinary row. */
const TOP = "top|";
const SHOWN = "shown|";

/** Rows by their shared names. The lists other than `order` are sets, kept sorted. */
export type SharedHome = {
  order: string[];
  hidden: string[];
  names: Record<string, string>;
  /** Shown as a numbered Top 10. */
  ranked: string[];
  /** A Top 10 turned back into an ordinary row. */
  plain: string[];
  /** Rows that wait switched off until someone switches them on. */
  shown: string[];
};

const MAX_ROWS = 500;
const MAX_KNOWN = 1000;
const MAX_ID = 200;
const MAX_NAME = 200;

export const emptyHome = (): SharedHome => ({
  order: [],
  hidden: [],
  names: {},
  ranked: [],
  plain: [],
  shown: [],
});

const esc = (part: string): string => part.replace(/%/g, "%25").replace(/:/g, "%3A");
/** An addon catalog's row, by what it is rather than where it is fetched from. */
export const addonRow = (manifestId: string, type: string, catalogId: string): string =>
  `addon:${esc(manifestId)}:${esc(type)}:${esc(catalogId)}`;

/** An address can hold a key, so nothing that looks like one leaves. */
const sendable = (id: unknown): id is string =>
  typeof id === "string" && id.length > 0 && id.length <= MAX_ID && !id.includes("://");
/** UTF-16 code units, as Swift's `utf16.lexicographicallyPrecedes`. */
const byUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const unique = (ids: readonly string[]): string[] => [...new Set(ids)];
const asSet = (ids: readonly string[]): string[] =>
  unique(ids.filter(sendable)).sort(byUnits).slice(0, MAX_ROWS);

/** The order's rows first, then the others heard of before, as long as there is room. */
function knownOf(order: readonly string[], more: readonly string[]): string[] {
  const now = unique(order.filter(sendable)).sort(byUnits);
  const held = new Set(now);
  const rest = unique(more.filter(sendable))
    .filter((id) => !held.has(id))
    .sort(byUnits);
  return [...now, ...rest].slice(0, MAX_KNOWN).sort(byUnits);
}

function namesOf(entries: [string, unknown][]): Record<string, string> {
  const out: Record<string, string> = {};
  let count = 0;
  for (const [id, name] of entries.sort((a, b) => byUnits(a[0], b[0]))) {
    if (count >= MAX_ROWS) break;
    if (!sendable(id) || Object.prototype.hasOwnProperty.call(out, id)) continue;
    if (typeof name !== "string" || name.length === 0 || name.length > MAX_NAME) continue;
    Object.defineProperty(out, id, {
      value: name,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    count += 1;
  }
  return out;
}

/** The first of each name, in the order given. */
function dedupe(entries: [string, unknown][]): [string, unknown][] {
  const seen = new Set<string>();
  return entries.filter(([id]) => (seen.has(id) ? false : (seen.add(id), true)));
}

/** This device's rows under their shared names. `name` gives null for a row that can't leave. */
export function shareHome(local: SharedHome, name: (id: string) => string | null): SharedHome {
  const ids = (list: readonly string[]): string[] =>
    list.map(name).filter((id): id is string => sendable(id));
  const named: [string, unknown][] = [];
  for (const id of Object.keys(local.names).sort(byUnits)) {
    const shared = name(id);
    if (shared !== null) named.push([shared, local.names[id]]);
  }
  return {
    order: unique(ids(local.order)).slice(0, MAX_ROWS),
    hidden: asSet(ids(local.hidden)),
    names: namesOf(dedupe(named)),
    ranked: asSet(ids(local.ranked)),
    plain: asSet(ids(local.plain)),
    shown: asSet(ids(local.shown)),
  };
}

/** The keys for a Home. `known` goes with the order: the rows the order has ever held here. */
export function homeItems(home: SharedHome, known: readonly string[]): Record<string, Json> {
  const out: Record<string, Json> = {};
  if (home.order.length > 0 || known.length > 0)
    out[HOME_ORDER] = { order: home.order, known: [...known] };
  for (const id of home.hidden) out[HOME_FAMILY + HIDDEN + id] = true;
  for (const [id, title] of Object.entries(home.names)) out[HOME_FAMILY + NAME + id] = title;
  for (const id of home.plain) out[HOME_FAMILY + TOP + id] = false;
  for (const id of home.ranked) out[HOME_FAMILY + TOP + id] = true;
  for (const id of home.shown) out[HOME_FAMILY + SHOWN + id] = true;
  return out;
}

/** The row a key is about, and which of its switches. */
function rowOf(key: string): { kind: string; id: string } | null {
  if (!key.startsWith(HOME_FAMILY)) return null;
  const rest = key.slice(HOME_FAMILY.length);
  const cut = rest.indexOf("|");
  if (cut < 0) return null;
  const id = rest.slice(cut + 1);
  return sendable(id) ? { kind: rest.slice(0, cut + 1), id } : null;
}

const list = (value: Json | undefined): string[] =>
  Array.isArray(value) ? value.filter(sendable) : [];

/** `next`, with the rows of `held` it never heard of after the ones they followed. */
function joinOrder(next: string[], held: string[], keep: (id: string) => boolean): string[] {
  const out = unique(next);
  held.forEach((id, index) => {
    if (!keep(id) || out.includes(id)) return;
    let before: string | undefined;
    for (let j = index - 1; j >= 0; j--)
      if (out.includes(held[j])) {
        before = held[j];
        break;
      }
    const at = before !== undefined ? out.indexOf(before) + 1 : index === 0 ? 0 : out.length;
    out.splice(at, 0, id);
  });
  return out.slice(0, MAX_ROWS);
}

/** `held` with what changed elsewhere, and the rows the order has now heard of. */
export function takeItems(
  changes: Record<string, Json>,
  held: SharedHome,
  known: readonly string[],
): { home: SharedHome; known: string[] } {
  let order = held.order;
  let heardOf = [...known];
  const hidden = new Set(held.hidden);
  const ranked = new Set(held.ranked);
  const plain = new Set(held.plain);
  const shown = new Set(held.shown);
  const names = new Map(Object.entries(held.names));
  const flag = (set: Set<string>, id: string, value: Json): void => {
    if (value === true) set.add(id);
    else if (value === null) set.delete(id);
  };
  for (const key of Object.keys(changes).sort(byUnits)) {
    const value = changes[key];
    if (key === HOME_ORDER) {
      const came = value && typeof value === "object" && !Array.isArray(value) ? value : {};
      const next = unique(list(came.order)).slice(0, MAX_ROWS);
      const theirs = list(came.known);
      // A row the other device never heard of keeps its place here.
      const heard = new Set([...theirs, ...next]);
      order = joinOrder(next, order, (id) => !heard.has(id));
      heardOf = [...theirs, ...heardOf];
      continue;
    }
    const row = rowOf(key);
    if (!row) continue;
    const { kind, id } = row;
    if (kind === HIDDEN) flag(hidden, id, value);
    else if (kind === SHOWN) flag(shown, id, value);
    else if (kind === NAME) {
      if (value === null) names.delete(id);
      else if (typeof value === "string" && value.length > 0 && value.length <= MAX_NAME)
        names.set(id, value);
    } else if (kind === TOP) {
      if (value === true || value === false || value === null) {
        ranked.delete(id);
        plain.delete(id);
      }
      if (value === true) ranked.add(id);
      if (value === false) plain.add(id);
    }
  }
  const home: SharedHome = {
    order,
    hidden: asSet([...hidden]),
    names: namesOf([...names]),
    ranked: asSet([...ranked]),
    plain: asSet([...plain].filter((id) => !ranked.has(id))),
    shown: asSet([...shown]),
  };
  return { home, known: knownOf(order, heardOf) };
}

/** Shared rows under this device's names. `name` gives null for a row that has no place here. */
export function localHome(home: SharedHome, name: (id: string) => string | null): SharedHome {
  const ids = (list: readonly string[]): string[] =>
    unique(list.map(name).filter((id): id is string => id !== null));
  const names: Record<string, string> = {};
  for (const id of Object.keys(home.names).sort(byUnits)) {
    const own = name(id);
    if (own !== null && !Object.prototype.hasOwnProperty.call(names, own))
      Object.defineProperty(names, own, {
        value: home.names[id],
        enumerable: true,
        writable: true,
        configurable: true,
      });
  }
  return {
    order: ids(home.order),
    hidden: ids(home.hidden),
    names,
    ranked: ids(home.ranked),
    plain: ids(home.plain),
    shown: ids(home.shown),
  };
}

/** What a device keeps for the shared Home: rows its order has heard of, and the parts it has no use for. */
export type HomeCarry = { known: string[]; plain: string[] };
const CARRY_KEY = "harbor.home.shared.v1.";

export function readHomeCarry(pid: string): HomeCarry {
  try {
    const raw = JSON.parse(localStorage.getItem(CARRY_KEY + pid) ?? "null") as Partial<HomeCarry>;
    return { known: list(raw?.known as Json), plain: list(raw?.plain as Json) };
  } catch {
    return { known: [], plain: [] };
  }
}

export function saveHomeCarry(pid: string, carry: HomeCarry): void {
  try {
    localStorage.setItem(CARRY_KEY + pid, JSON.stringify(carry));
  } catch {
    // Full or blocked: the next look tries again.
  }
}

/** The web's own row keys for an addon's catalogs are `<manifest id>-<type>-<catalog id>`. */
function addonNames(addons: readonly InstalledAddon[]) {
  const out = new Map<string, string>();
  const back = new Map<string, string>();
  for (const addon of addons) {
    const manifest = addon.manifest;
    if (!manifest?.id || !Array.isArray(manifest.catalogs)) continue;
    for (const catalog of manifest.catalogs) {
      if (typeof catalog?.type !== "string" || typeof catalog?.id !== "string") continue;
      const own = `${manifest.id}-${catalog.type}-${catalog.id}`;
      const shared = addonRow(manifest.id, catalog.type, catalog.id);
      if (!out.has(own)) out.set(own, shared);
      if (!back.has(shared)) back.set(shared, own);
    }
  }
  return { out, back };
}

type Rows = Settings["homeRows"];

export type HomeHost = {
  settings: () => Settings;
  update: (patch: Partial<Settings>) => void;
  addons: () => readonly InstalledAddon[] | null;
  carry: () => HomeCarry;
  saveCarry: (carry: HomeCarry) => void;
};

/** The web's Home as it is shared. */
function webHome(
  host: HomeHost,
): { home: SharedHome; carry: HomeCarry; back: Map<string, string> } | null {
  const addons = host.addons();
  if (!addons) return null;
  const rows: Rows = host.settings().homeRows;
  const carry = host.carry();
  const { out, back } = addonNames(addons);
  const local: SharedHome = {
    order: rows.order ?? [],
    hidden: rows.hidden ?? [],
    names: rows.renamed ?? {},
    ranked: rows.numerals ?? [],
    plain: carry.plain,
    shown: rows.shown ?? [],
  };
  return { home: shareHome(local, (id) => out.get(id) ?? id), carry, back };
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id, i) => id === b[i]);

function keep(host: HomeHost, carry: HomeCarry, known: string[], plain: string[]): void {
  if (!sameList(carry.known, known) || !sameList(carry.plain, plain))
    host.saveCarry({ known, plain });
}

/** `key|home|` for the web apps. */
export function homeLine(host: HomeHost): SyncLine {
  let back = new Map<string, string>();
  return {
    key: HOME_FAMILY,
    read: () => {
      const held = webHome(host);
      if (!held) return null;
      back = held.back;
      // Rows taken out of the order are still rows this device has heard of.
      const known = knownOf(held.home.order, held.carry.known);
      keep(host, held.carry, known, held.carry.plain);
      return homeItems(held.home, known);
    },
    write: (changes) => {
      const held = webHome(host);
      if (!held) return;
      back = held.back;
      const next = takeItems(changes, held.home, knownOf(held.home.order, held.carry.known));
      keep(host, held.carry, next.known, next.home.plain);
      const local = localHome(next.home, (id) => held.back.get(id) ?? id);
      const rows = host.settings().homeRows;
      const changed: Partial<Rows> = {
        order: local.order,
        hidden: local.hidden,
        renamed: local.names,
        numerals: local.ranked,
        shown: local.shown,
      };
      const before: Partial<Rows> = {
        order: rows.order,
        hidden: rows.hidden,
        renamed: rows.renamed,
        numerals: rows.numerals,
        shown: rows.shown ?? [],
      };
      if (canonical(changed as unknown as Json) !== canonical(before as unknown as Json))
        host.update({ homeRows: { ...rows, ...changed } });
    },
    // An addon row whose addon isn't installed here can't be read back, which says nothing.
    away: (key) => {
      const row = rowOf(key);
      return row !== null && row.id.startsWith("addon:") && !back.has(row.id);
    },
  };
}
