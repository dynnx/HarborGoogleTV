import assert from "node:assert/strict";
import { test } from "node:test";
import { CloudError, type TokenAnswer } from "@/lib/cloud/github";
import { signInWithGitHub, SignInError } from "@/lib/cloud/sign-in";

const CODE = {
  deviceCode: "d",
  userCode: "ABCD-1234",
  page: "https://github.com/login/device",
  intervalMs: 5000,
  expiresAt: 900_000,
};
const SAM = { login: "sam", name: "Sam", picture: null };

/** Runs a sign-in against these answers; time only passes while it waits. */
function run(answers: (TokenAnswer | Error)[], more: { stopAt?: number; badUser?: number } = {}) {
  let now = 0;
  let bad = more.badUser ?? 0;
  const waits: number[] = [];
  const shown: string[] = [];
  const result = signInWithGitHub(
    {
      start: async () => CODE as never,
      token: async () => {
        const answer = answers.length > 1 ? answers.shift()! : answers[0];
        if (answer instanceof Error) throw answer;
        return answer;
      },
      user: async () => {
        if (bad-- > 0) throw new CloudError("offline", "no network");
        return SAM as never;
      },
    },
    {
      onCode: (code) => void shown.push(code.userCode),
      stopped: () => now >= (more.stopAt ?? Infinity),
      now: () => now,
      sleep: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    },
  );
  return { result, waits, shown };
}
const because = (why: string) => (error: unknown) =>
  error instanceof SignInError && error.why === why;

test("waits for the code to be typed in, slower when GitHub asks for it", async () => {
  const { result, waits, shown } = run([
    { kind: "wait" },
    { kind: "slower" },
    { kind: "token", token: "t" },
  ]);
  assert.deepEqual(await result, { user: SAM, token: "t" });
  assert.deepEqual(shown, ["ABCD-1234"]);
  assert.deepEqual(waits, [5000, 5000, 10_000]);
});

test("each way it can end has its own reason", async () => {
  await assert.rejects(run([{ kind: "denied" }]).result, because("denied"));
  await assert.rejects(run([{ kind: "expired" }]).result, because("expired"));
  await assert.rejects(run([{ kind: "wait" }]).result, because("expired"));
  await assert.rejects(run([{ kind: "wait" }], { stopAt: 12_000 }).result, because("stopped"));
  await assert.rejects(run([new CloudError("failed", "?")]).result, because("failed"));
});

test("a short loss of connection costs no new code", async () => {
  const lost = new CloudError("offline", "no network");
  const { result } = run([lost, { kind: "token", token: "t" }], { badUser: 2 });
  assert.equal((await result).token, "t");
  await assert.rejects(
    run([{ kind: "token", token: "t" }], { badUser: 9 }).result,
    because("offline"),
  );
});
