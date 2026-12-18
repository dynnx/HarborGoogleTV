import type { LocalProfileLike, RosterApply } from "@/lib/profile-sync/types";
import { canonical, type Json, type SyncItems } from "@/lib/tv-link/sync";

/** The person whose Harbor this is has the same name in the sync file on every device. */
export const MAIN = "main";
const PREFIX = "profile|";
const COLOR = /^#[0-9a-f]{6}$/i;
const PLACEHOLDERS = new Set(["", "me", "you", "profile", "profile 1", "primary", "guest"]);

/** What a profile looks like on every device. PINs and sign-ins are not part of it. */
export type CloudProfile = {
  name: string;
  color: string;
  avatar: string | null;
  kid: { age: number } | null;
};

export type RosterBook = {
  /** This device's profile ids, and the names they have in the sync file. */
  ids: Record<string, string>;
  items: SyncItems;
  /** How each profile looked here at the last round; only a difference from this is a change. */
  marks: Record<string, CloudProfile>;
  /** Profiles somebody deleted here. One that is only missing comes back instead. */
  gone: string[];
};

export type RosterRound = {
  /** Null when the profiles here are as they should be. */
  apply: RosterApply | null;
  /** The registers newer here than in the file. */
  news: SyncItems;
  changed: boolean;
};

export const emptyRoster = (): RosterBook => ({ ids: {}, items: {}, marks: {}, gone: [] });

export function readRoster(raw: string | null): RosterBook {
  try {
    const parsed = JSON.parse(raw ?? "") as Partial<RosterBook>;
    const plain = (value: unknown) =>
      value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return {
      ids: plain(parsed.ids) as RosterBook["ids"],
      items: plain(parsed.items) as SyncItems,
      marks: plain(parsed.marks) as RosterBook["marks"],
      gone: Array.isArray(parsed.gone) ? parsed.gone.filter((id) => typeof id === "string") : [],
    };
  } catch {
    return emptyRoster();
  }
}

const isPlaceholder = (name: string): boolean => {
  const plain = name.trim().toLowerCase();
  return PLACEHOLDERS.has(plain) || /^guest \d+$/.test(plain);
};
const same = (a: unknown, b: unknown): boolean => canonical(a as Json) === canonical(b as Json);

/** A picture other devices can fetch too, or an emoji. */
function portableAvatar(avatar: string | null): string | null {
  if (!avatar) return null;
  if (/^https:\/\//i.test(avatar)) return avatar.length <= 2000 ? avatar : null;
  return isEmoji(avatar) ? avatar : null;
}

const isEmoji = (value: string): boolean =>
  value.length <= 24 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value);

export function portable(profile: LocalProfileLike, id: string): CloudProfile {
  return {
    name: profile.name.trim().slice(0, 32),
    color: COLOR.test(profile.color) ? profile.color.toLowerCase() : "#7dd3fc",
    avatar: portableAvatar(profile.avatar),
    kid: id === MAIN || profile.isPrimary || !profile.kid ? null : { age: profile.kid.age },
  };
}

/** A register as this app can show it; null when it is not a profile. */
function shown(value: Json): CloudProfile | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const name = typeof value.name === "string" ? value.name.trim().slice(0, 32) : "";
  if (!name) return null;
  const kid = value.kid as { age?: unknown } | null | undefined;
  const age = Number(kid?.age);
  return {
    name,
    color:
      typeof value.color === "string" && COLOR.test(value.color)
        ? value.color.toLowerCase()
        : "#7dd3fc",
    avatar: typeof value.avatar === "string" ? portableAvatar(value.avatar) : null,
    kid:
      kid && typeof kid === "object" && value.main !== true
        ? { age: Number.isFinite(age) ? Math.max(0, Math.min(17, Math.round(age))) : 7 }
        : null,
  };
}

const placeOf = (value: Json): number => {
  const n = value && typeof value === "object" && !Array.isArray(value) ? value.n : null;
  return typeof n === "number" && Number.isFinite(n) ? n : 1000;
};

/** One round for the list of profiles. Changes `book`; the caller keeps it once all is done. */
export function syncRoster(
  book: RosterBook,
  local: readonly LocalProfileLike[],
  remote: SyncItems,
  opts: { now: number; activeId: string | null; newId: () => string },
): RosterRound {
  // Profiles that can't be read say nothing about what anyone did to them.
  if (local.length === 0) return { apply: null, news: {}, changed: false };
  const { now, activeId, newId } = opts;
  const before = JSON.stringify(book);
  const theirs = new Map(
    Object.entries(remote)
      .filter(([key]) => key.startsWith(PREFIX) && key.length > PREFIX.length)
      .map(([key, item]) => [key.slice(PREFIX.length), item]),
  );
  const primary = local.find((profile) => profile.isPrimary) ?? local[0];
  const register = (id: string) => book.items[PREFIX + id];
  const after = (id: string): number => Math.max(now, (register(id)?.at ?? 0) + 1);

  // Who is who. Someone with the same name on two devices is one person.
  const fresh = new Set<string>();
  const here = new Set(local.map((profile) => profile.id));
  for (const [localId, id] of Object.entries(book.ids)) {
    if (here.has(localId)) continue;
    delete book.ids[localId];
    delete book.marks[id];
    if (id !== MAIN && book.gone.includes(localId) && register(id)?.v !== null)
      book.items[PREFIX + id] = { at: after(id), v: null };
  }
  book.gone = [];
  // It stays with whoever had it first, also when another profile is made the main one here.
  if (!book.ids[primary.id] && !Object.values(book.ids).includes(MAIN)) {
    book.ids[primary.id] = MAIN;
    fresh.add(primary.id);
  }
  const taken = new Set(Object.values(book.ids));
  for (const profile of local) {
    if (book.ids[profile.id]) continue;
    const wanted = profile.name.trim().toLowerCase();
    const match = [...theirs].find(([id, item]) => {
      const look = id === MAIN || taken.has(id) ? null : shown(item.v);
      return look?.name.toLowerCase() === wanted && (look.kid === null) === (profile.kid === null);
    });
    const id = match?.[0] ?? newId().toLowerCase();
    book.ids[profile.id] = id;
    taken.add(id);
    fresh.add(profile.id);
  }

  // What was changed here since the last round.
  const places = [...theirs.values(), ...Object.values(book.items)]
    .filter((item) => item.v !== null)
    .map((item) => placeOf(item.v))
    .filter((n) => n < 1000);
  let place = places.length > 0 ? Math.max(...places) + 1 : 0;
  for (const profile of local) {
    const id = book.ids[profile.id];
    const own = portable(profile, id);
    const known = register(id);
    if (fresh.has(profile.id)) {
      const there = theirs.get(id);
      const look = there ? shown(there.v) : null;
      if (there && look) {
        const better = id === MAIN && isPlaceholder(look.name) && !isPlaceholder(own.name);
        book.items[PREFIX + id] = better
          ? { at: Math.max(now, there.at + 1), v: { ...(there.v as object), name: own.name } }
          : { at: there.at, v: there.v };
      } else {
        const value: Json = { ...own, main: id === MAIN, n: id === MAIN ? 0 : Math.max(1, place++) };
        book.items[PREFIX + id] = { at: Math.max(now, (there?.at ?? 0) + 1), v: value };
      }
      book.marks[id] = own;
      continue;
    }
    const mark = book.marks[id];
    // Harbor gives an unnamed profile a new guest number at every start. Nobody chose that.
    if (mark && isPlaceholder(own.name)) own.name = mark.name;
    if (mark && same(mark, own)) continue;
    const value: Record<string, Json> = {
      ...(known?.v && typeof known.v === "object" && !Array.isArray(known.v)
        ? known.v
        : { ...own, main: id === MAIN, n: Math.max(1, place++) }),
    };
    for (const field of ["name", "color", "avatar", "kid"] as const)
      if (!mark || !same(mark[field], own[field])) value[field] = own[field];
    book.items[PREFIX + id] = { at: after(id), v: value };
    book.marks[id] = own;
  }

  // What was changed elsewhere.
  for (const [id, item] of theirs) {
    const own = register(id);
    if (own && own.at >= item.at) continue;
    if (id === MAIN && item.v === null) continue;
    book.items[PREFIX + id] = item;
  }

  const apply = settleHere(book, local, activeId, newId);
  const news = Object.fromEntries(
    Object.entries(book.items).filter(
      ([key, item]) => item.at > (theirs.get(key.slice(PREFIX.length))?.at ?? 0),
    ),
  );
  return { apply, news, changed: JSON.stringify(book) !== before };
}

/** Makes the profiles here look like the registers. */
function settleHere(
  book: RosterBook,
  local: readonly LocalProfileLike[],
  activeId: string | null,
  newId: () => string,
): RosterApply | null {
  const drop: string[] = [];
  const next: LocalProfileLike[] = [];
  let touched = false;
  for (const profile of local) {
    const id = book.ids[profile.id];
    const value = book.items[PREFIX + id]?.v;
    // The one that is open goes at the next switch instead of from under somebody's hands.
    if (value === null && id !== MAIN && !profile.isPrimary && profile.id !== activeId) {
      drop.push(profile.id);
      delete book.ids[profile.id];
      delete book.marks[id];
      touched = true;
      continue;
    }
    const own = portable(profile, id);
    const there = value ? shown(value) : null;
    // Limits for a child are never taken off, or put on, through the main profile.
    const fixed = id === MAIN || profile.isPrimary;
    const look = there && fixed ? { ...there, kid: own.kid } : there;
    if (!look || same(look, own)) {
      next.push(profile);
      continue;
    }
    touched = true;
    const changed: LocalProfileLike = {
      ...profile,
      name: look.name,
      color: same(look.color, own.color) ? profile.color : look.color,
      // A picture kept only on this device stays until another one is chosen elsewhere.
      avatar: same(look.avatar, own.avatar) ? profile.avatar : look.avatar,
      kid: fixed
        ? profile.kid
        : look.kid
          ? {
              curfewMinutes: profile.kid?.curfewMinutes ?? null,
              parentPinHash: profile.kid?.parentPinHash ?? null,
              age: look.kid.age,
            }
          : null,
    };
    book.marks[id] = portable(changed, id);
    next.push(changed);
  }
  const held = new Set(Object.values(book.ids));
  for (const [key, item] of Object.entries(book.items)) {
    const id = key.slice(PREFIX.length);
    const look = item.v === null || held.has(id) || id === MAIN ? null : shown(item.v);
    if (!look) continue;
    const created: LocalProfileLike = {
      id: newId(),
      ...look,
      kid: look.kid ? { ...look.kid, curfewMinutes: null, parentPinHash: null } : null,
      isPrimary: false,
      hideContent: null,
      lockedTabs: null,
      // Its choices are its own, as they were where it came from.
      settingsLinked: false,
      createdAt: item.at,
    };
    book.ids[created.id] = id;
    book.marks[id] = portable(created, id);
    next.push(created);
    touched = true;
  }
  if (!touched) return null;
  const order = (profile: LocalProfileLike): number =>
    profile.isPrimary ? -1 : placeOf(book.items[PREFIX + book.ids[profile.id]]?.v ?? null);
  next.sort((a, b) => order(a) - order(b));
  return { replaceWith: next, dropLocalIds: drop, syncIdByLocalId: { ...book.ids } };
}
