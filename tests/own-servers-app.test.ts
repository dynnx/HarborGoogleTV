import "./_localstorage-stub.ts";
import assert from "node:assert/strict";
import test from "node:test";

// The app talks through its native side, which also keeps the secrets in a file of their own.
const calls: { command: string; args: any }[] = [];
let answer: (args: any) => unknown = () => ({ status: 200, headers: {}, body: "{}" });
(globalThis as any).__TAURI_INTERNALS__ = {
  invoke: async (command: string, payload: any) => {
    calls.push({ command, args: payload?.args ?? payload });
    if (command === "secrets_read") return null;
    if (command === "media_server_request") return answer(payload.args);
    return null;
  },
  transformCallback: () => 0,
};

const { loadSecrets, flushSecrets } = await import("../src/lib/secret-store.ts");
const { saveTestedServer, testOwnServer } = await import("../src/lib/own-servers/connect.ts");
const { ownServerSecret } = await import("../src/lib/own-servers/store.ts");
const { problem } = await import("./_own-server-fake.ts");
await loadSecrets();

const draft = (secret: string) =>
  ({ kind: "komga", name: "K", address: "http://192.168.1.5:25600", auth: "key", secret }) as const;

test("in the app, requests stay on the server's own address and the key only goes to the secret file", async () => {
  answer = () => ({ status: 200, headers: {}, body: JSON.stringify({ id: "1", email: "a@b" }) });
  const server = saveTestedServer(await testOwnServer(draft("very-secret-key")));
  await flushSecrets();
  const request = calls.find((call) => call.command === "media_server_request")!.args;
  assert.equal(request.origin, "http://192.168.1.5:25600");
  assert.equal(request.url, "http://192.168.1.5:25600/api/v2/users/me");
  assert.equal(request.headers["X-API-Key"], "very-secret-key");
  assert.equal(ownServerSecret(server.id), "very-secret-key");
  const written = calls.filter((call) => call.command === "secrets_write").at(-1)!;
  assert.match(JSON.stringify(written.args), /very-secret-key/);
  for (let i = 0; i < localStorage.length; i++)
    assert.ok(!localStorage.getItem(localStorage.key(i)!)!.includes("very-secret-key"));
});

test("in the app, a redirect and a dead server are told apart", async () => {
  answer = () => Promise.reject("media server redirect blocked");
  await assert.rejects(testOwnServer(draft("k")), problem("moved"));
  answer = () => Promise.reject("connection refused");
  await assert.rejects(testOwnServer(draft("k")), problem("unreachable"));
});
