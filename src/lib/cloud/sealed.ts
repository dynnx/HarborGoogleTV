import { getSecret, setSecret, subscribeSecretsReady } from "@/lib/secret-store";
import { gitHubHosts } from "./config";
import { CloudError, GitHub, type Gist } from "./github";
import {
  canSeal,
  CloudSeal,
  newSalt,
  passphraseLength,
  readEnvelope,
  SEAL_CHECK_FILE,
  SHORTEST_PASSPHRASE,
  STANDARD_ROUNDS,
} from "./seal";
import { sendToGitHub } from "./send";
import { cloudSession, rememberGist, SEAL_KEY, subscribeCloud } from "./session";

/** The sync passphrase on this device. */
export type SealKind =
  /** Not entered here: keys, sign-ins, PINs and addons stay on this device. */
  | "locked"
  /** The one entered doesn't open what is on GitHub. */
  | "wrong"
  /** It was changed on another device; this one needs the new one. */
  | "changed"
  | "ready";

export type SealTrouble =
  /** A sealed file on GitHub can't be opened with this passphrase, so it is left alone. */
  | "unopenable"
  /** GitHub couldn't be asked. */
  | "offline"
  /** This page can't do the sums, such as one served over plain http. */
  | "unavailable";

export type SealState = { kind: SealKind; unlocking: boolean; trouble: SealTrouble | null };

let why: Exclude<SealKind, "ready"> = "locked";
let unlocking = false;
let trouble: SealTrouble | null = null;
let state: SealState = { kind: "locked", unlocking, trouble };
let cache: { text: string; seal: CloudSeal } | null = null;
const watchers = new Set<() => void>();

function tell(): void {
  const kind: SealKind = cloudSession() && getSecret(SEAL_KEY) ? "ready" : why;
  const next = { kind, unlocking, trouble };
  if (
    next.kind === state.kind &&
    next.unlocking === state.unlocking &&
    next.trouble === state.trouble
  )
    return;
  state = next;
  watchers.forEach((notify) => notify());
}

export function sealState(): SealState {
  return state;
}

let listening = false;
export function subscribeSeal(notify: () => void): () => void {
  watchers.add(notify);
  if (!listening) {
    listening = true;
    subscribeSecretsReady(tell);
    subscribeCloud(tell);
    tell();
  }
  return () => void watchers.delete(notify);
}

/** The key this device keeps, or null while the passphrase hasn't been entered here. */
export async function currentSeal(): Promise<CloudSeal | null> {
  const text = cloudSession() ? getSecret(SEAL_KEY) : null;
  if (!text) return null;
  if (cache?.text === text) return cache.seal;
  const seal = await CloudSeal.fromKept(text);
  cache = seal ? { text, seal } : null;
  return seal;
}

function take(made: CloudSeal): void {
  cache = null;
  setSecret(SEAL_KEY, made.kept());
  why = "locked";
  trouble = null;
  tell();
}

/** Keys, sign-ins and the rest stay on this device from now on, and keep going nowhere. */
export function lockSeal(): void {
  forgetSeal("locked");
}

export function forgetSeal(reason: Exclude<SealKind, "ready">): void {
  cache = null;
  setSecret(SEAL_KEY, null);
  why = reason;
  trouble = null;
  tell();
}

export function noteSealTrouble(next: SealTrouble | null): void {
  trouble = next;
  tell();
}

export function passphraseLongEnough(passphrase: string): boolean {
  return passphraseLength(passphrase) >= SHORTEST_PASSPHRASE;
}

async function openGist(github: GitHub, token: string, id: string | null): Promise<Gist | null> {
  const held = id ? await github.read(token, id) : null;
  if (held) return held;
  const found = await github.find(token);
  return found ? github.read(token, found) : null;
}

/**
 * The gist this passphrase goes with; the first round makes one when there is none yet. Null when
 * someone signed out or in as someone else meanwhile.
 */
async function gistFor(
  round: () => Promise<void>,
): Promise<{ github: GitHub; token: string; gist: Gist } | null> {
  const session = cloudSession();
  if (!session) return null;
  const github = new GitHub(sendToGitHub, gitHubHosts());
  let gist = await openGist(github, session.token, session.gist);
  if (!gist) {
    await round();
    gist = await openGist(github, session.token, cloudSession()?.gist ?? null);
  }
  if (cloudSession()?.token !== session.token) return null;
  if (!gist) throw new CloudError("failed", "There is no sync file on GitHub yet");
  rememberGist(gist.id);
  return { github, token: session.token, gist };
}

async function work(passphrase: string, job: (words: string) => Promise<void>): Promise<void> {
  if (unlocking || !cloudSession() || !passphraseLongEnough(passphrase)) return;
  if (!canSeal()) return noteSealTrouble("unavailable");
  unlocking = true;
  trouble = null;
  tell();
  try {
    await job(passphrase);
  } catch (error) {
    console.warn("[cloud] the sync passphrase could not be checked", String(error));
    trouble = "offline";
  } finally {
    unlocking = false;
    tell();
  }
}

/** Checks the passphrase against what is on GitHub, or makes it the one when there is none yet. */
export function unlockSeal(passphrase: string, round: () => Promise<void>): Promise<void> {
  return work(passphrase, async (words) => {
    const found = await gistFor(round);
    if (!found) return;
    const held = found.gist.files.get(SEAL_CHECK_FILE)?.text;
    if (held !== undefined) {
      const envelope = readEnvelope(held);
      if (!envelope)
        throw new CloudError("damaged", "The passphrase check on GitHub can't be read");
      const made = await CloudSeal.derive(words, envelope.salt, envelope.rounds);
      if (!made || !(await made.opensCheck(held))) {
        why = "wrong";
        return;
      }
      take(made);
    } else {
      const made = await CloudSeal.derive(words, newSalt(), STANDARD_ROUNDS);
      if (!made) return;
      await found.github.write(found.token, found.gist.id, {
        [SEAL_CHECK_FILE]: await made.checkText(),
      });
      take(made);
    }
    void round();
  });
}

/**
 * A new passphrase for the account. Other devices forget the old key and ask for the new one;
 * what only the old passphrase could open is written over with what this device has.
 */
export function startSealOver(passphrase: string, round: () => Promise<void>): Promise<void> {
  return work(passphrase, async (words) => {
    const found = await gistFor(round);
    if (!found) return;
    const made = await CloudSeal.derive(words, newSalt(), STANDARD_ROUNDS);
    if (!made) return;
    await found.github.write(found.token, found.gist.id, {
      [SEAL_CHECK_FILE]: await made.checkText(),
    });
    take(made);
    void round();
  });
}
