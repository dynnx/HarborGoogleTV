import { applyRoster, readLocalRoster } from "@/lib/profile-sync/roster-store";
import {
  canonical,
  look,
  merge,
  ownerOf,
  pick,
  readItems,
  type SyncBook,
  type SyncItems,
  type SyncLine,
} from "@/lib/tv-link/sync";
import {
  incoming,
  momentsOf,
  parseFile,
  secretKey,
  withNews,
  writeFile,
  type CloudFile,
} from "./document";
import { ROSTER_FILE, type GitHub, type GistFile } from "./github";
import { CloudSeal, readEnvelope, SEAL_CHECK_FILE, sealedFileName } from "./seal";
import { syncRoster } from "./roster";
import { loadRosterBook, saveRosterBook } from "./roster-shelf";

/** The choices of the profile that is open, kept in the same book as for a paired iPhone. */
export type CloudProfileHost = {
  pid: () => string;
  /** False for a child, while nobody is chosen, and while a profile is still opening. */
  steady: () => boolean;
  lines: readonly SyncLine[];
  book: () => SyncBook;
  save: (book: SyncBook) => void;
  /** Keys, sign-ins, PINs and addons. Absent where there are none. */
  sealed?: SealedHost;
};

/** The sealed half, the same book a paired iPhone gets its keys from. */
export type SealedHost = {
  /** False until the stored keys have been read, when a missing key would look removed. */
  ready: () => boolean;
  lines: readonly SyncLine[];
  book: () => SyncBook;
  save: (book: SyncBook) => void;
};

/** The sync passphrase's key, when it has been entered on this device. */
export type SealOptions = {
  seal: CloudSeal;
  /** The passphrase was changed on another device: this key opens nothing any more. */
  onChanged: () => void;
  /** Null when all is well. */
  onProblem: (problem: "unopenable" | null) => void;
};

export type RoundOptions = {
  github: GitHub;
  token: string;
  gist: string | null;
  onGist: (id: string | null) => void;
  profile: CloudProfileHost | null;
  activeId: () => string | null;
  now: () => number;
  newId: () => string;
  /** False once this round no longer matters, such as after signing out. */
  wanted: () => boolean;
  seal?: SealOptions | null;
};

const ART = "theme.art|";
const ROUNDS_MAX = 3;

/** Reads, adds up and writes back. True when all of the open profile went along. */
export async function cloudRound(options: RoundOptions): Promise<boolean> {
  const { github, token, onGist, wanted } = options;
  let id = options.gist;
  for (let round = 0; round < ROUNDS_MAX; round++) {
    let gist = id ? await github.read(token, id) : null;
    if (!gist) {
      id = await github.find(token);
      gist = id ? await github.read(token, id) : null;
    }
    if (!wanted()) return false;
    onGist(gist?.id ?? null);
    const read = gist?.files ?? new Map<string, GistFile>();
    const { files, whole, syncId } = addUp(read, options);
    const { seal, profile } = options;
    if (seal && whole && syncId && profile?.sealed?.ready())
      Object.assign(files, await sealedRound(read, seal, syncId, profile, options));
    if (!wanted()) return false;
    if (gist && Object.keys(files).length === 0) return whole;
    if (!gist) {
      // Found again by this name, so never made without it.
      const made = await github.create(token, { [ROSTER_FILE]: emptyFile(), ...files });
      if (wanted()) onGist(made);
      return whole;
    }
    if (await github.write(token, gist.id, files)) return whole;
    id = null;
  }
  return false;
}

const emptyFile = (): string => writeFile({ rest: {}, items: {} });

/** Everything between reading and writing, in one go, so nothing can change in between. */
function addUp(
  files: Map<string, GistFile>,
  options: RoundOptions,
): { files: Record<string, string>; whole: boolean; syncId: string | null } {
  const now = options.now();
  const read = (name: string) => parseFile(files.get(name)?.text);
  const out: Record<string, string> = {};
  const put = (name: string, file: ReturnType<typeof parseFile>, news: SyncItems): void => {
    const next = withNews(file, news, now);
    if (next) out[name] = writeFile(next);
  };

  const rosterFile = read(ROSTER_FILE);
  const people = loadRosterBook();
  const roster = syncRoster(people, readLocalRoster(), incoming(rosterFile, now), {
    now,
    activeId: options.activeId(),
    newId: options.newId,
  });
  put(ROSTER_FILE, rosterFile, roster.news);

  const { profile } = options;
  const syncId = profile?.steady() ? people.ids[profile.pid()] : undefined;
  const removed = syncId !== undefined && people.items[`profile|${syncId}`]?.v === null;
  let given: (() => void) | null = null;
  if (profile && syncId && !removed) {
    const choices = { name: `profile.${syncId}.json`, file: read(`profile.${syncId}.json`) };
    const art = { name: `art.${syncId}.json`, file: read(`art.${syncId}.json`) };
    given = () => {
      const theirs = {
        ...keep(incoming(choices.file, now), (key) => !key.startsWith(ART)),
        ...keep(incoming(art.file, now), (key) => key.startsWith(ART)),
      };
      const news = syncChoices(profile, theirs, now, {
        ...momentsOf(art.file),
        ...momentsOf(choices.file),
      });
      put(
        choices.name,
        choices.file,
        keep(news, (key) => !key.startsWith(ART)),
      );
      put(
        art.name,
        art.file,
        keep(news, (key) => key.startsWith(ART)),
      );
    };
  }

  // Only now that every file could be read does anything change on this device.
  if (roster.changed) saveRosterBook(people);
  if (roster.apply) applyRoster(roster.apply);
  given?.();
  return { files: out, whole: given !== null, syncId: given && syncId ? syncId : null };
}

/**
 * The open profile's sealed file: opened before adding up and sealed again after. Nothing is
 * written over that this key can't open, except a box sealed under a passphrase given up since.
 */
async function sealedRound(
  files: Map<string, GistFile>,
  options: SealOptions,
  syncId: string,
  profile: CloudProfileHost,
  round: RoundOptions,
): Promise<Record<string, string>> {
  const { seal } = options;
  const out: Record<string, string> = {};
  const check = files.get(SEAL_CHECK_FILE)?.text;
  if (check !== undefined) {
    if (!(await seal.opensCheck(check))) {
      options.onChanged();
      return out;
    }
  } else {
    // Nobody has one yet, or it was taken away: this one counts.
    out[SEAL_CHECK_FILE] = await seal.checkText();
  }

  const name = sealedFileName(syncId);
  const text = files.get(name)?.text;
  let file: CloudFile = { rest: {}, items: {} };
  const envelope = text === undefined ? null : readEnvelope(text);
  if (text !== undefined && (!envelope || seal.madeLike(envelope))) {
    const plain = await seal.open(text, name);
    try {
      if (!plain) throw new Error("unopenable");
      file = parseFile(new TextDecoder().decode(plain));
    } catch {
      options.onProblem("unopenable");
      return out;
    }
  }

  // Opening took a moment, in which someone may have switched profile or signed out.
  const pid = profile.pid();
  const host = profile.sealed;
  if (!host?.ready() || !profile.steady() || !round.wanted()) return {};
  if (loadRosterBook().ids[pid] !== syncId) return {};
  const now = round.now();
  const owned = (key: string) => ownerOf(host.lines, key) !== undefined;
  const theirs = keep(readItems(file.items, now), owned);
  const news = syncChoices(
    { pid: profile.pid, steady: profile.steady, ...host },
    theirs,
    now,
    momentsOf(file),
    owned,
  );
  options.onProblem(null);
  const next = withNews(file, news, now, true);
  if (next) out[name] = await seal.seal(writeFile(next), name);
  return out;
}

const keep = (items: SyncItems, wanted: (key: string) => boolean): SyncItems =>
  Object.fromEntries(Object.entries(items).filter(([key]) => wanted(key)));

function syncChoices(
  profile: CloudProfileHost,
  theirs: SyncItems,
  now: number,
  moments: Record<string, number>,
  allowed: (key: string) => boolean = (key) => !secretKey(key),
): SyncItems {
  const { lines } = profile;
  const book = profile.book();
  look(book, lines, now);
  // Two devices that had a choice before they ever met say "long ago" for both. What is on
  // GitHub then wins, so that all of them end up with the same.
  for (const [key, item] of Object.entries(theirs)) {
    const held = book.items[key];
    if (!held || held.at !== item.at || ownerOf(lines, key)?.load) continue;
    if (canonical(held.v) !== canonical(item.v)) held.at = item.at - 1;
  }
  merge(book, lines, theirs, now);
  profile.save(book);

  const news: SyncItems = {};
  const known = { ...moments };
  for (let more = true; more;) {
    const part = pick(book, lines, known, allowed);
    for (const [key, item] of Object.entries(part.items)) {
      news[key] = item;
      known[key] = item.at;
    }
    more = part.more && Object.keys(part.items).length > 0;
  }
  return news;
}
