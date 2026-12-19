import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import "./_localstorage-stub.ts";
import {
  CHECK_EVERY_MS,
  autoCheckDue,
  compareVersions,
  formatVersion,
  parseReleases,
  parseVersion,
  pickAsset,
  pickUpdate,
} from "@/lib/tv-update/version";
import { fetchTvReleases } from "@/lib/tv-update/store";

function v(text: string) {
  const parsed = parseVersion(text);
  assert.ok(parsed, text);
  return parsed;
}

function release(tag: string, prerelease = tag.includes("-beta."), extra: object = {}) {
  return {
    tag_name: tag,
    draft: false,
    prerelease,
    body: `notes for ${tag}`,
    html_url: `https://github.com/dynnx/pier-google-tv/releases/tag/${tag}`,
    assets: [
      { name: "Pier-GoogleTV.apk", size: 10, digest: "sha256:aa", browser_download_url: "u32" },
      { name: "Pier-GoogleTV-64bit.apk", size: 12, digest: null, browser_download_url: "u64" },
    ],
    ...extra,
  };
}

test("versions order as the spec says, betas before their release", () => {
  const order = [
    "1.2.9",
    "1.3.0-beta.1",
    "1.3.0-beta.2",
    "1.3.0-beta.10",
    "1.3.0",
    "1.3.1-beta.1",
    "2.0.0",
  ];
  for (let i = 0; i < order.length - 1; i++) {
    assert.ok(compareVersions(v(order[i]), v(order[i + 1])) < 0, `${order[i]} < ${order[i + 1]}`);
    assert.ok(compareVersions(v(order[i + 1]), v(order[i])) > 0);
  }
  assert.equal(compareVersions(v("1.3.0-beta.2"), v("1.3.0-beta.2")), 0);
  assert.equal(formatVersion(v("1.3.0-beta.2")), "1.3.0-beta.2");
});

test("tags need the v and only the -beta.N suffix counts", () => {
  assert.deepEqual(parseVersion("v1.3.0-beta.2", true), { major: 1, minor: 3, patch: 0, beta: 2 });
  assert.equal(parseVersion("1.3.0", true), null);
  assert.equal(parseVersion("v1.0.4-beta", true), null);
  assert.equal(parseVersion("v1.3.0-rc.1", true), null);
  assert.equal(parseVersion("v1.3", true), null);
  assert.equal(parseVersion("v1.3.0-beta.1+build", true), null);
});

test("parseReleases skips drafts, odd tags and mislabelled releases", () => {
  const list = parseReleases([
    release("v1.2.0"),
    release("v1.3.0-beta.1"),
    release("v1.4.0", false, { draft: true }),
    release("v1.0.4-beta", true),
    release("v1.5.0-beta.1", false),
    release("v1.6.0", true),
    { nonsense: true },
  ]);
  assert.deepEqual(
    list.map((r) => r.tag),
    ["v1.2.0", "v1.3.0-beta.1"],
  );
  assert.equal(list[0].assets[0].digest, "sha256:aa");
  assert.equal(list[0].assets[1].digest, null);
  assert.equal(list[0].notes, "notes for v1.2.0");
  assert.deepEqual(parseReleases({ message: "rate limited" }), []);
});

const feed = parseReleases([
  release("v1.1.0"),
  release("v1.2.0-beta.1"),
  release("v1.2.0-beta.2"),
  release("v1.1.1"),
]);

test("public sees only public releases", () => {
  assert.equal(pickUpdate(feed, "public", "1.1.0")?.tag, "v1.1.1");
  assert.equal(pickUpdate(feed, "public", "1.1.1"), null);
});

test("beta sees the newest of beta and public", () => {
  assert.equal(pickUpdate(feed, "beta", "1.1.0")?.tag, "v1.2.0-beta.2");
  assert.equal(pickUpdate(feed, "beta", "1.2.0-beta.2"), null);
  const withFinal = [...feed, ...parseReleases([release("v1.2.0")])];
  assert.equal(pickUpdate(withFinal, "beta", "1.2.0-beta.2")?.tag, "v1.2.0");
});

test("leaving beta waits for a public release newer than the installed beta", () => {
  assert.equal(pickUpdate(feed, "public", "1.2.0-beta.2"), null);
  const withFinal = [...feed, ...parseReleases([release("v1.2.0")])];
  assert.equal(pickUpdate(withFinal, "public", "1.2.0-beta.2")?.tag, "v1.2.0");
});

test("Later hides that version until a newer one appears", () => {
  assert.equal(pickUpdate(feed, "beta", "1.1.0", "1.2.0-beta.2"), null);
  assert.equal(pickUpdate(feed, "beta", "1.1.0", "1.2.0-beta.1")?.tag, "v1.2.0-beta.2");
  assert.equal(pickUpdate(feed, "public", "1.1.0", "garbage")?.tag, "v1.1.1");
});

test("an unreadable installed version offers nothing", () => {
  assert.equal(pickUpdate(feed, "beta", "dev"), null);
});

test("launch checks run at most every 6 hours", () => {
  const now = 1_000_000_000_000;
  assert.equal(autoCheckDue(now, 0), true);
  assert.equal(autoCheckDue(now, now - CHECK_EVERY_MS + 1), false);
  assert.equal(autoCheckDue(now, now - CHECK_EVERY_MS), true);
  assert.equal(autoCheckDue(now, now + 60_000), true);
});

test("the feed is this app's own repo, never upstream Harbor", async () => {
  const asked: string[] = [];
  const fake = (async (url: string | URL | Request) => {
    asked.push(String(url));
    return new Response(JSON.stringify([release("v9.0.0")]), { status: 200 });
  }) as typeof fetch;
  const list = await fetchTvReleases(fake);
  assert.deepEqual(asked, [
    "https://api.github.com/repos/dynnx/pier-google-tv/releases?per_page=20",
  ]);
  assert.equal(list[0].tag, "v9.0.0");
  const failing = (async () => new Response("{}", { status: 403 })) as typeof fetch;
  await assert.rejects(fetchTvReleases(failing));
});

test("the new file names win and the old ones still work, per chip", () => {
  const file = (name: string) => ({ name, size: 1, digest: null, url: "" });
  const old = [file("HarborGoogleTV-64bit.apk"), file("HarborGoogleTV.apk")];
  const both = [...old, file("Pier-GoogleTV-64bit.apk"), file("Pier-GoogleTV.apk")];
  for (const chip of ["", "-64bit"]) {
    const name = `Pier-GoogleTV${chip}.apk`;
    assert.equal(pickAsset(both, name)?.name, name);
    assert.equal(pickAsset(old, name)?.name, `HarborGoogleTV${chip}.apk`);
  }
  assert.equal(pickAsset([file("HarborGoogleTV-64bit.apk")], "Pier-GoogleTV.apk"), null);
  assert.equal(pickAsset([file("notes.txt")], "Pier-GoogleTV.apk"), null);
  assert.equal(pickAsset(both, null), null);
});

test("the Android side allows exactly the four release files", () => {
  const kotlin = readFileSync("android-tv/java/HarborUpdate.kt", "utf8");
  const names = new Set(kotlin.match(/"[\w.-]+\.apk"/g)?.filter((n) => n !== '"base.apk"'));
  assert.deepEqual(
    [...names].sort(),
    [
      '"HarborGoogleTV-64bit.apk"',
      '"HarborGoogleTV.apk"',
      '"Pier-GoogleTV-64bit.apk"',
      '"Pier-GoogleTV.apk"',
    ],
  );
});
