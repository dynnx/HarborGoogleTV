import { CloudError, type DeviceCode, type GitHub, type GitHubUser } from "./github";

export type SignInTrouble = "expired" | "denied" | "offline" | "failed" | "stopped";

export class SignInError extends Error {
  readonly why: SignInTrouble;
  constructor(why: SignInTrouble) {
    super(`GitHub sign-in: ${why}`);
    this.name = "SignInError";
    this.why = why;
  }
}

type Options = {
  onCode: (code: DeviceCode) => void;
  stopped: () => boolean;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

const pause = (ms: number) => new Promise<void>((done) => window.setTimeout(done, ms));

/** Shows a code, then waits until somebody has typed it in on GitHub's own page. */
export async function signInWithGitHub(
  github: Pick<GitHub, "start" | "token" | "user">,
  { onCode, stopped, sleep = pause, now = Date.now }: Options,
): Promise<{ user: GitHubUser; token: string }> {
  const go = () => {
    if (stopped()) throw new SignInError("stopped");
  };
  const why = (error: unknown): SignInTrouble =>
    error instanceof CloudError && error.kind === "offline" ? "offline" : "failed";

  let code: DeviceCode;
  try {
    code = await github.start(now());
  } catch (error) {
    throw new SignInError(why(error));
  }
  go();
  onCode(code);

  let wait = code.intervalMs;
  let token = "";
  while (!token) {
    await sleep(wait);
    go();
    if (now() >= code.expiresAt) throw new SignInError("expired");
    const answer = await github.token(code.deviceCode).catch((error: unknown) => {
      const passing = error instanceof CloudError && ["offline", "busy"].includes(error.kind);
      if (!passing) throw new SignInError("failed");
      return { kind: "slower" } as const;
    });
    go();
    if (answer.kind === "token") token = answer.token;
    else if (answer.kind === "slower") wait += 5000;
    else if (answer.kind !== "wait") throw new SignInError(answer.kind);
  }

  // The code is used up now, so a hiccup here should not cost a whole new sign-in.
  for (let tries = 0; ; tries++) {
    try {
      const user = await github.user(token);
      go();
      return { user, token };
    } catch (error) {
      if (error instanceof SignInError) throw error;
      if (tries >= 3) throw new SignInError(why(error));
      await sleep(2000);
      go();
    }
  }
}
