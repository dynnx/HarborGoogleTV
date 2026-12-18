import assert from "node:assert/strict";
import { createPublicKey, createVerify, generateKeyPairSync, createSign } from "node:crypto";
import test from "node:test";
import vm from "node:vm";
import { buildAddonFormats } from "../scripts/build-addon-formats.mjs";
import { bareContext } from "./addon-formats-harness.ts";

const context = bareContext();
vm.runInContext(await buildAddonFormats(), context);
const formats: any = vm.runInContext("HarborFormats", context);

const HOME = "https://a.example/p/Config.json";
const raw = { id: "one", name: "One", scriptUrl: "./s.js", version: 3, allowUrls: ["a.example", ".b.example"], packages: ["Http"], extra: { kept: true } };
const read = (value: unknown, url = HOME) => JSON.parse(formats.grayjayRead(JSON.stringify(value), url));

test("a bare context reads links, configs and lists of video sites", () => {
  assert.equal(formats.grayjayLink("grayjay://plugin/https%3A%2F%2Fa.example%2Fc.json"), "https://a.example/c.json");
  assert.equal(formats.grayjayLink("not a link"), "");
  assert.equal(formats.grayjayLink("%zz"), "");
  const one = read(raw);
  assert.equal(one.kind, "config");
  assert.equal(one.config.scriptUrl, "https://a.example/p/s.js");
  assert.deepEqual(one.missingPackages, []);
  assert.deepEqual(read({ ...raw, packages: ["Browser"] }).missingPackages, ["Browser"]);
  assert.equal(read([{ name: "One", sourceUrl: HOME }]).entries[0].configUrl, HOME);
  assert.throws(() => formats.grayjayRead("<html>", HOME), /not-a-config/);
  assert.equal(formats.formats.includes("grayjay"), false);
  assert.equal(formats.detect(JSON.stringify(raw), HOME).includes("grayjay"), false);
});

test("the key comes out the way Apple's Security framework takes it", () => {
  for (const bits of [1024, 2048, 4096]) {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: bits });
    const spki = publicKey.export({ type: "spki", format: "der" }).toString("base64");
    const mark = createSign("sha512").update("script").sign(privateKey).toString("base64");
    const { config } = read({ ...raw, scriptSignature: mark, scriptPublicKey: spki });
    const got = JSON.parse(formats.grayjaySignature(JSON.stringify(config)));
    assert.equal(got.state, "check");
    const key = createPublicKey({ key: Buffer.from(got.publicKey, "base64"), format: "der", type: "pkcs1" });
    assert.equal(createVerify("sha512").update("script").verify(key, got.signature, "base64"), true);
  }
  const state = (signature: string, publicKey: string) =>
    JSON.parse(formats.grayjaySignature(JSON.stringify({ signature, publicKey }))).state;
  const other = generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ type: "spki", format: "der" });
  assert.equal(state("", ""), "unsigned");
  assert.equal(state("AAAA", ""), "invalid");
  assert.equal(state("", "AAAA"), "invalid");
  for (const bad of ["AAAA", "MIIB", "???", "MA==", other.toString("base64")]) assert.equal(state("AAAA", bad), "invalid", bad);
});

test("addresses and updates are judged as on the Mac", () => {
  const list = JSON.stringify(raw.allowUrls);
  assert.equal(formats.grayjayAllowed("https://a.example/x", list), true);
  assert.equal(formats.grayjayAllowed("https://deep.b.example/x", list), true);
  assert.equal(formats.grayjayAllowed("https://a.example.evil.example/", list), false);
  assert.equal(formats.grayjayAllowed("https://a.example@evil.example/", list), false);
  assert.equal(formats.grayjayAllowed("file:///etc/hosts", list), false);
  const now = JSON.stringify(read({ ...raw, scriptPublicKey: "K" }).config);
  const compare = (change: object, url = HOME) =>
    JSON.parse(formats.grayjayCompare(now, HOME, JSON.stringify(read({ ...raw, scriptPublicKey: "K", ...change }).config), url));
  assert.deepEqual(compare({}), { samePlugin: true, sameAuthor: true, newer: false, newAddresses: [] });
  assert.deepEqual(compare({ version: 4, allowUrls: ["a.example", "c.example"] }, "https://z.example/"), {
    samePlugin: true, sameAuthor: true, newer: true, newAddresses: ["c.example"],
  });
  assert.equal(compare({ scriptPublicKey: "L" }).sameAuthor, false);
  assert.equal(formats.grayjayRunsFetchedCode(now, "eval(x)"), true);
  assert.equal(formats.grayjayRunsFetchedCode(now, "evaluate(x)"), false);
});

test("a composed site runs in a bare context and gets its config as it was written", async () => {
  const script = `
    source.enable = (conf, settings) => { source.kept = conf.extra.kept; };
    source.getHome = () => new VideoPager([new PlatformVideo({ id: new PlatformID("P", "1", "x"),
      name: http.GET("https://a.example/t", {}).body + source.kept, url: "https://a.example/v" })], false);`;
  const { config } = read(raw);
  let provider: any;
  const harbor = { register: (p: unknown) => (provider = p), log() {}, httpSync: (url: string) => ({ status: 200, headers: {}, body: "T", url }) };
  const run = vm.runInContext(`(function (harbor) {\n${formats.grayjayCompose(script, JSON.stringify({ config }))}\n})`, bareContext());
  run(harbor);
  const home = await provider.home({});
  assert.equal(home.ok, true, JSON.stringify(home));
  assert.equal(home.value.items[0].name, "Ttrue");
});
