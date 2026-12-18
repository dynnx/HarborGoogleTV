import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  CloudSeal,
  normalizePassphrase,
  passphraseLength,
  readEnvelope,
  sealedFileName,
} from "../src/lib/cloud/seal";
import { addonKey } from "../src/lib/tv-link/vault-lines";

// Made by the Swift CloudSeal in Harbor for iPhone, so the two read each other.
const WORDS = "  Cafe\u0301 correct horse\n";
const SALT = Uint8Array.from({ length: 16 }, (_, i) => i * 7 + 3);
const KEY = "cRoxhX0kYpjDDa1qodDlLJlJBVXcsEI3QEbHZGEt6Zg=";
const CHECK =
  '{"box":"qAtoH6u2aMfrqQucwYj+oAGfPwCP+or9\\/hYXMhx9MM2AxhI=","format":"harbor-sealed","kdf":"pbkdf2-sha256","nonce":"+AuqszbBXhuK\\/dsy","rounds":600000,"salt":"AwoRGB8mLTQ7QklQV15lbA==","v":1}';
const FILE =
  '{"box":"HnDgdx+XRdCphsXu4\\/NMKiC25UWdCd9hNVStShDaFhRvCJw5Jo57+suK4n2oq1cVxGSGfpX1YS7eBU0Gs7n3ybYp6nYseOg08P1IOGk+Q4AwUKV8ORU=","format":"harbor-sealed","kdf":"pbkdf2-sha256","nonce":"IwsRnHJcXbJZvhBp","rounds":600000,"salt":"AwoRGB8mLTQ7QklQV15lbA==","v":1}';
const PLAIN = '{"format":"harbor-sync","v":1,"items":{"key|tmdb":{"at":5,"v":"abc"}}}';

const swiftKey = (() => {
  let made: Promise<CloudSeal> | null = null;
  return () => (made ??= CloudSeal.derive(WORDS, SALT, 600_000).then((seal) => seal!));
})();

test("the same key as Swift from the same passphrase", async () => {
  const seal = await swiftKey();
  assert.equal(JSON.parse(seal.kept()).key, KEY);
  const again = await CloudSeal.fromKept(seal.kept());
  assert.equal(again?.kept(), seal.kept());
});

test("boxes made by Swift open here, under their own name only", async () => {
  const seal = await swiftKey();
  assert.equal(await seal.opensCheck(CHECK), true);
  const name = sealedFileName("p1");
  const plain = await seal.open(FILE, name);
  assert.equal(new TextDecoder().decode(plain!), PLAIN);
  assert.equal(await seal.open(FILE, sealedFileName("p2")), null);
  assert.ok(seal.madeLike(readEnvelope(FILE)!));
  const wrong = await CloudSeal.derive("Cafe correct horse", SALT, 600_000);
  assert.equal(await wrong!.opensCheck(CHECK), false);
});

test("the passphrase is trimmed and normalized like Swift does", () => {
  assert.equal(normalizePassphrase(WORDS), "Caf\u00e9 correct horse");
  assert.equal(normalizePassphrase("\u2003 secret words \u00a0\t"), "secret words");
  assert.equal(passphraseLength("e\u0301e\u0301e\u0301e\u0301"), 4);
});

test("envelopes that aren't right are refused", () => {
  const good = JSON.parse(CHECK);
  for (const bad of [
    { ...good, v: 2 },
    { ...good, rounds: 99_999 },
    { ...good, rounds: 600_000.5 },
    { ...good, salt: "AAAA" },
    { ...good, nonce: "AAAAAAAA" },
    { ...good, box: "not base64!" },
    { ...good, kdf: "scrypt" },
  ])
    assert.equal(readEnvelope(JSON.stringify(bad)), null, JSON.stringify(bad));
  assert.equal(readEnvelope("not json"), null);
});

test("a box made here opens in Swift", async (t) => {
  const tool = process.env.HARBOR_SEAL_VEC;
  if (!tool || !existsSync(tool)) return t.skip("set HARBOR_SEAL_VEC to the Swift vector tool");
  const seal = await swiftKey();
  const name = sealedFileName("p9");
  const box = await seal.seal(PLAIN, name);
  const file = join(mkdtempSync(join(tmpdir(), "seal-")), "box.json");
  writeFileSync(file, box);
  assert.equal(execFileSync(tool, [name, file], { encoding: "utf8" }).trim(), `OPENED:${PLAIN}`);
});

test("an addon's name in the file is the same digest as in Swift", () => {
  assert.match(addonKey("https://a.test/manifest.json"), /^key\|addon\|[0-9a-f]{16}$/);
  assert.equal(addonKey(""), "key|addon|811c9dc51b873593");
  assert.equal(
    addonKey("https://torrentio.strem.fun/realdebrid=ABC/manifest.json"),
    "key|addon|ceef333658e0a654",
  );
});

/** As a page over plain http sees it: random numbers, but no crypto.subtle. */
async function withoutWebCrypto<T>(run: () => Promise<T>): Promise<T> {
  const real = globalThis.crypto;
  const plain = { getRandomValues: real.getRandomValues.bind(real) };
  Object.defineProperty(globalThis, "crypto", { value: plain, configurable: true, writable: true });
  try {
    return await run();
  } finally {
    Object.defineProperty(globalThis, "crypto", {
      value: real,
      configurable: true,
      writable: true,
    });
  }
}

test("without WebCrypto the same key and boxes, made in JavaScript", async () => {
  const native = await swiftKey();
  const name = sealedFileName("p1");
  const made = await withoutWebCrypto(async () => {
    assert.equal(typeof crypto.subtle, "undefined");
    const seal = (await CloudSeal.derive(WORDS, SALT, 600_000))!;
    assert.equal(JSON.parse(seal.kept()).key, KEY);
    assert.equal(await seal.opensCheck(CHECK), true);
    assert.equal(new TextDecoder().decode((await seal.open(FILE, name))!), PLAIN);
    assert.equal(await seal.open(FILE, sealedFileName("p2")), null);
    const kept = (await CloudSeal.fromKept(seal.kept()))!;
    assert.equal(await kept.opensCheck(CHECK), true);
    const box = await kept.seal(PLAIN, name);
    const tampered = box.replace(/"box":"(.)/, (_, c) => `"box":"${c === "A" ? "B" : "A"}`);
    assert.equal(await kept.open(tampered, name), null);
    return { box, check: await kept.checkText() };
  });
  assert.equal(new TextDecoder().decode((await native.open(made.box, name))!), PLAIN);
  assert.equal(await native.opensCheck(made.check), true);
  const fromNative = await native.seal(PLAIN, name);
  const opened = await withoutWebCrypto(async () =>
    (await CloudSeal.fromKept(native.kept()))!.open(fromNative, name),
  );
  assert.equal(new TextDecoder().decode(opened!), PLAIN);
});
