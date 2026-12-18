import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import test from "node:test";
import {
  addressAllowed,
  missingPackages,
  parseConfig,
  parseListing,
} from "../src/lib/addon-formats/grayjay/config.ts";
import type { SiteDetails, SiteStream } from "../src/lib/addon-formats/grayjay/answers.ts";
import { siteHttp, type SiteFetch } from "../src/lib/video-sites/http.ts";
import {
  cleanLink,
  InstallError,
  listedVersion,
  readLink,
  siteFromOffer,
} from "../src/lib/video-sites/install.ts";
import { checkSignature } from "../src/lib/video-sites/signature.ts";
import {
  joinedAddress,
  siteChoices,
  whyNotPlayable,
} from "../src/lib/video-sites/streams.ts";

const HOME = "https://plugins.example/a/config.json";
const keys = () => generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicText = (k: ReturnType<typeof keys>) =>
  k.publicKey.export({ type: "spki", format: "der" }).toString("base64");
const sign = (k: ReturnType<typeof keys>, text: string) =>
  createSign("RSA-SHA512").update(text).sign(k.privateKey).toString("base64");

const base = {
  id: "site-1",
  name: "Example",
  author: "Someone",
  version: 3,
  scriptUrl: "./script.js",
  iconUrl: "../icon.png",
  allowUrls: ["example.com", ".cdn.example"],
  packages: ["Http"],
};

type Answer = { status?: number; headers?: Record<string, string>; body?: string };
function web(pages: Record<string, Answer>): SiteFetch & { asked: string[]; sent: Record<string, string>[] } {
  const asked: string[] = [];
  const sent: Record<string, string>[] = [];
  const get: SiteFetch = async (request) => {
    asked.push(request.url);
    sent.push(request.headers);
    const page = pages[request.url];
    if (!page) throw new Error(`no page ${request.url}`);
    return {
      status: page.status ?? 200,
      headers: page.headers ?? {},
      bodyBase64: Buffer.from(page.body ?? "").toString("base64"),
    };
  };
  return Object.assign(get, { asked, sent });
}

const failsWith = (problem: string) => (error: unknown) =>
  error instanceof InstallError && error.problem === problem;

test("a config is read with its links made whole", () => {
  const config = parseConfig(
    {
      ...base,
      authentication: { loginUrl: "https://example.com" },
      settings: [
        { type: "Header", name: "Look" },
        { variable: "hd", name: "HD", type: "Boolean", default: "true" },
        { variable: "lang", name: "Language", type: "Dropdown", options: ["English", "French"] },
        { name: "no key", type: "Boolean" },
      ],
    },
    HOME,
  );
  assert.equal(config.scriptUrl, "https://plugins.example/a/script.js");
  assert.equal(config.icon, "https://plugins.example/icon.png");
  assert.equal(config.usesSignIn, true);
  assert.deepEqual(
    config.settings.map((s) => [s.kind, s.key, s.fallback]),
    [
      ["heading", "", ""],
      ["toggle", "hd", "true"],
      ["choice", "lang", "0"],
    ],
  );
  assert.throws(() => parseConfig({ name: "x" }, HOME));
  assert.throws(() => parseConfig({ ...base, scriptUrl: "file:///etc/passwd" }, HOME));
  assert.deepEqual(missingPackages({ ...config, packages: ["Http", "Browser"] }), ["Browser"]);
});

test("a list is told apart from a config", () => {
  const list = parseListing(
    JSON.stringify([
      { name: "One", sourceUrl: "https://one.example/c.json", scriptUrl: "https://one.example/s.js" },
      { name: "Again", sourceUrl: "https://one.example/c.json" },
      { name: "No link" },
    ]),
    HOME,
  );
  assert.equal(list.kind, "list");
  assert.deepEqual(list.kind === "list" && list.entries.map((e) => e.configUrl), [
    "https://one.example/c.json",
  ]);
  assert.throws(() => parseListing("<html>", HOME));
  assert.throws(() => parseListing("[]", HOME));
});

test("only the listed addresses are allowed", () => {
  const rules = ["example.com", ".cdn.example"];
  for (const [url, ok] of [
    ["https://example.com/a", true],
    ["https://www.example.com/a", false],
    ["https://cdn.example/a", true],
    ["https://a.b.cdn.example/a", true],
    ["https://evilcdn.example/a", false],
    ["https://example.com.evil.net/a", false],
    ["https://example.com@evil.net/a", false],
    ["https://evil.net/?example.com", false],
    ["ftp://example.com/a", false],
  ] as const)
    assert.equal(addressAllowed(url, rules), ok, url);
  assert.equal(addressAllowed("https://any.where/", ["everywhere"]), true);
  assert.equal(addressAllowed("https://any.where/", []), false);
});

test("the bridge refuses other addresses, also behind a redirect", async () => {
  const net = web({
    "https://example.com/ok": { body: "fine" },
    "https://example.com/away": { status: 302, headers: { location: "https://evil.net/x" } },
    "https://example.com/cdn": {
      status: 301,
      headers: { Location: "https://a.cdn.example/x", "Set-Cookie": "a=1" },
    },
    "https://a.cdn.example/x": { body: "moved", headers: { "set-cookie": "b=2" } },
    "https://evil.net/x": { body: "never" },
  });
  const http = siteHttp(base.allowUrls, net);
  assert.equal((await http("https://example.com/ok", {})).body, "fine");
  await assert.rejects(http("https://evil.net/x", {}), /^Error: not-allowed/);
  await assert.rejects(http("https://example.com/away", {}), /^Error: not-allowed/);
  const moved = await http("https://example.com/cdn", {
    headers: { Cookie: "secret=1", "X-Own": "y", "x-harbor-public": "0", Host: "evil.net" },
  });
  assert.equal(moved.body, "moved");
  assert.equal(moved.headers["set-cookie"], "a=1\nb=2");
  assert.ok(!net.asked.includes("https://evil.net/x"));
  assert.equal(net.sent.at(-1)?.Cookie, undefined, "a cookie does not follow to another host");
  assert.equal(net.sent.at(-1)?.["X-Own"], "y");
  assert.ok(!Object.keys(net.sent.at(-1)!).some((name) => /^(host|x-harbor)/i.test(name)));
});

test("a signature is checked against the script's own key", async () => {
  const mine = keys();
  const script = "source.enable = function () {};";
  const mark = sign(mine, script);
  assert.equal(await checkSignature(script, mark, publicText(mine)), "valid");
  assert.equal(await checkSignature(`${script}\n`, mark, publicText(mine)), "valid");
  assert.equal(await checkSignature(`${script} `, mark, publicText(mine)), "invalid");
  assert.equal(await checkSignature(script, mark, publicText(keys())), "invalid");
  assert.equal(await checkSignature(script, mark, ""), "invalid");
  assert.equal(await checkSignature(script, "", ""), "unsigned");
});

test("a link becomes an offer, and nothing that fails its checks does", async () => {
  const mine = keys();
  const script = "var x = new Function('return 1');";
  const signed = { ...base, scriptSignature: sign(mine, script), scriptPublicKey: publicText(mine) };
  const site = (config: object, code = script) =>
    web({
      [HOME]: { body: JSON.stringify(config) },
      "https://plugins.example/a/script.js": { body: code },
    });
  const got = await readLink(`grayjay://plugin/${HOME}`, [], site(signed));
  assert.equal(got.kind, "offer");
  if (got.kind !== "offer") return;
  assert.equal(got.offer.signature, "valid");
  assert.equal(got.offer.runsFetchedCode, true);
  assert.deepEqual(got.offer.newAddresses, base.allowUrls);
  await assert.rejects(readLink(HOME, [], site(signed, `${script}//x`)), failsWith("bad-signature"));
  await assert.rejects(
    readLink(HOME, [], site({ ...signed, packages: ["Http", "JSDOM"] })),
    failsWith("missing-package"),
  );
  await assert.rejects(readLink(HOME, [], web({ [HOME]: { body: "<p>" } })), failsWith("not-a-config"));
  await assert.rejects(readLink(HOME, [], web({ [HOME]: { status: 404 } })), failsWith("no-answer"));
  await assert.rejects(readLink("not a link", [], web({})), failsWith("bad-link"));

  const installed = { ...siteFromOffer(got.offer, 5), settings: { hd: "false" } };
  const newer = { ...signed, version: 4, allowUrls: [...base.allowUrls, "new.example"] };
  const update = await readLink(HOME, [installed], site(newer));
  assert.equal(update.kind, "offer");
  if (update.kind !== "offer") return;
  assert.deepEqual(update.offer.newAddresses, ["new.example"]);
  const kept = siteFromOffer(update.offer, 9);
  assert.deepEqual([kept.addedAt, kept.checkedAt, kept.settings], [5, 9, { hd: "false" }]);
  assert.equal(await listedVersion(installed, site(newer)), 4);
  assert.equal(await listedVersion(installed, web({})), null);

  const other = keys();
  const taken = { ...signed, scriptSignature: sign(other, script), scriptPublicKey: publicText(other) };
  await assert.rejects(readLink(HOME, [installed], site(taken)), failsWith("other-author"));
  await assert.rejects(readLink(HOME, [installed], site(base)), failsWith("other-author"));
});

test("pasted links are cleaned", () => {
  assert.equal(cleanLink(" plugins.example/c.json "), "https://plugins.example/c.json");
  assert.equal(cleanLink("http://plugins.example/c.json"), "https://plugins.example/c.json");
  assert.equal(cleanLink("grayjay://plugin/https%3A%2F%2Fa.example%2Fc.json"), "https://a.example/c.json");
  for (const bad of ["", "file:///etc/passwd", "javascript:alert(1)", "https://localhost/x"])
    assert.equal(cleanLink(bad), "", bad);
});

const stream = (over: Partial<SiteStream>): SiteStream => ({
  kind: "video",
  url: "https://v.example/v.mp4",
  name: "",
  width: 0,
  height: 0,
  bitrate: 0,
  container: "video/mp4",
  codec: "",
  duration: 0,
  language: "",
  priority: false,
  original: false,
  headers: {},
  throughPlugin: false,
  needsBrowser: false,
  ...over,
});
const details = (streams: SiteStream[], audio: SiteStream[] = []) =>
  ({ streams, audio }) as unknown as SiteDetails;

test("the best source the player can open comes first", () => {
  const choices = siteChoices(
    details([
      stream({ kind: "dash", height: 2160 }),
      stream({ height: 480 }),
      stream({ height: 720, container: "video/webm", url: "https://v.example/v.webm" }),
      stream({ height: 720 }),
      stream({ height: 1080, needsBrowser: true }),
    ]),
  );
  assert.deepEqual(choices.map((c) => c.label), ["720p", "480p"]);
  assert.equal(choices[0].stream.container, "video/mp4");
  assert.equal(choices[0].sound, null);
  assert.equal(siteChoices(details([stream({ height: 720 }), stream({ kind: "hls" })]))[0].label, "Auto");
  const live = siteChoices(details([stream({ height: 2160 }), stream({ kind: "hls", live: true })]));
  assert.equal(live[0].stream.kind, "hls");
});

test("separate sound is paired, and sound alone can play", () => {
  const audio = [
    stream({ kind: "audio", container: "audio/webm", bitrate: 160, url: "https://v.example/a.webm" }),
    stream({ kind: "audio", container: "audio/mp4", bitrate: 128, url: "https://v.example/a.m4a" }),
  ];
  const [pair] = siteChoices(details([stream({ height: 1080 })], audio));
  assert.equal(pair.sound?.url, "https://v.example/a.m4a");
  const [alone] = siteChoices(details([], audio));
  assert.equal(alone.stream.kind, "audio");
});

test("what can't play says why", () => {
  assert.equal(whyNotPlayable(details([stream({ needsBrowser: true })])), "browser");
  assert.equal(whyNotPlayable(details([stream({ kind: "protected" })])), "protected");
  assert.equal(whyNotPlayable(details([stream({ kind: "dash" })])), "format");
  assert.equal(whyNotPlayable(details([])), "nothing");
});

test("a joined address can't be broken out of", () => {
  const tricky = "https://v.example/é;!new_stream;%3%x";
  const joined = joinedAddress(tricky, "https://v.example/a");
  const length = new TextEncoder().encode(tricky).length;
  assert.ok(joined.startsWith(`edl://!new_stream;!no_clip;!no_chapters;%${length}%${tricky};`));
  assert.ok(joined.endsWith("%19%https://v.example/a"));
});
