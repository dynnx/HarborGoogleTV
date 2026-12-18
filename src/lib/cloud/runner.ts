import { gitHubHosts } from "./config";
import { CloudError, GitHub } from "./github";
import { cloudRound, type CloudProfileHost } from "./round";
import { currentSeal, forgetSeal, noteSealTrouble } from "./sealed";
import { sendToGitHub } from "./send";
import { cloudSession, cloudState, noteCloudWork, rememberGist } from "./session";

const FIRST_MS = 3_000;
const AFTER_CHANGE_MS = 20_000;
const EVERY_MS = 15 * 60_000;
const OFFLINE_MS = 2 * 60_000;

type Host = {
  profile: CloudProfileHost | null;
  activeId: () => string | null;
  newId: () => string;
};

export type CloudRunner = {
  /** Something was changed here. */
  changed: () => void;
  /** Just started, signed in or switched profile. */
  soon: () => void;
  now: () => Promise<void>;
  stop: () => void;
};

async function sealFor() {
  const seal = await currentSeal();
  if (!seal) return null;
  return {
    seal,
    onChanged: () => forgetSeal("changed"),
    onProblem: (problem: "unopenable" | null) => noteSealTrouble(problem),
  };
}

/** Decides when; a round itself is in round.ts. One at a time, and never more than one waiting. */
export function startCloudRunner(host: () => Host): CloudRunner {
  const github = new GitHub(sendToGitHub, gitHubHosts());
  let timer = 0;
  let due = Infinity;
  let running: Promise<void> | null = null;
  let again = false;
  let quietUntil = 0;
  let stopped = false;

  const at = (ms: number): void => {
    if (stopped) return;
    const when = Math.max(Date.now() + ms, quietUntil);
    if (when >= due) return;
    window.clearTimeout(timer);
    due = when;
    timer = window.setTimeout(() => void run(), when - Date.now());
  };

  const round = async (): Promise<void> => {
    const session = cloudSession();
    // Asking again with a sign-in GitHub has refused would only be refused again.
    if (!session || cloudState().trouble === "signin") return;
    const { profile, activeId, newId } = host();
    const wanted = () => !stopped && cloudSession()?.token === session.token;
    noteCloudWork({ working: true });
    let next = EVERY_MS;
    try {
      await cloudRound({
        github,
        token: session.token,
        gist: session.gist,
        onGist: rememberGist,
        profile,
        activeId,
        newId,
        now: Date.now,
        wanted,
        seal: await sealFor(),
      });
      if (wanted()) noteCloudWork({ working: false, trouble: null, syncedAt: Date.now() });
    } catch (error) {
      const trouble = error instanceof CloudError ? error : new CloudError("failed", String(error));
      if (trouble.kind === "busy") quietUntil = trouble.until;
      if (trouble.kind === "offline") next = OFFLINE_MS;
      if (trouble.kind === "signin") next = Infinity;
      if (trouble.kind === "failed") console.warn("[cloud]", trouble.message);
      if (wanted())
        noteCloudWork({
          working: false,
          ...(trouble.kind === "offline" ? {} : { trouble: trouble.kind }),
        });
    }
    if (Number.isFinite(next)) at(next);
  };

  const run = async (): Promise<void> => {
    window.clearTimeout(timer);
    due = Infinity;
    if (stopped) return;
    if (Date.now() < quietUntil) return at(0);
    if (running) {
      again = true;
      return running;
    }
    running = round().finally(() => {
      running = null;
      if (again) {
        again = false;
        at(FIRST_MS);
      }
    });
    return running;
  };

  const online = (): void => at(FIRST_MS);
  // Leaving is the last chance for a while, so what is waiting goes now.
  const hidden = (): void => {
    if (document.visibilityState === "hidden" && due - Date.now() <= AFTER_CHANGE_MS) void run();
  };
  window.addEventListener("online", online);
  document.addEventListener("visibilitychange", hidden);

  return {
    changed: () => at(AFTER_CHANGE_MS),
    soon: () => at(FIRST_MS),
    now: () => run(),
    stop: () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hidden);
    },
  };
}
