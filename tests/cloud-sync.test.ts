import assert from "node:assert/strict";
import test from "node:test";
import { CloudError, GitHub, ROSTER_FILE, type Fetch } from "../src/lib/cloud/github";
import { cloudRound, type CloudProfileHost, type SealOptions } from "../src/lib/cloud/round";
import { CloudSeal, SEAL_CHECK_FILE } from "../src/lib/cloud/seal";
import { loadRosterBook, noteCloudProfileDeleted } from "../src/lib/cloud/roster-shelf";
import { configureRosterStore } from "../src/lib/profile-sync/roster-store";
import type { LocalProfileLike } from "../src/lib/profile-sync/types";
import { emptyBook, look, type Json, type SyncBook, type SyncLine } from "../src/lib/tv-link/sync";

const HOSTS = { web: "https://web.test", api: "https://api.test", raw: "https://raw.test" };
const NOW = 1_800_000_000_000;

/** Just enough of GitHub, with the same manners. */
function pretendGitHub() {
  const gists = new Map<string, { at: number; files: Record<string, string> }>();
  const calls: string[] = [];
  const state = { status: 0, headers: {} as Record<string, string>, cut: Infinity, n: 0 };
  const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(status === 304 ? null : JSON.stringify(body), { status, headers });
  const view = (id: string) => {
    const gist = gists.get(id)!;
    const files = Object.entries(gist.files).map(([name, content]) => [
      name,
      {
        filename: name,
        content: content.slice(0, state.cut),
        truncated: content.length > state.cut,
        raw_url: `${HOSTS.raw}/${id}/${gist.at}/${name}`,
      },
    ]);
    return { id, updated_at: String(gist.at).padStart(9, "0"), files: Object.fromEntries(files) };
  };
  const send: Fetch = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const path = url.replace(/^https:\/\/\w+\.test/, "");
    const headers = new Headers(init.headers);
    calls.push(`${method} ${path}`);
    if (url.startsWith(HOSTS.raw)) {
      assert.equal(headers.get("authorization"), null, "no sign-in for the raw host");
      const [, id, , name] = path.split("/");
      return new Response(gists.get(id)!.files[name]);
    }
    if (state.status) return answer({}, state.status, state.headers);
    const body = init.body ? JSON.parse(String(init.body)) : null;
    const put = (id: string) => {
      const gist = gists.get(id)!;
      gist.at = ++state.n;
      for (const [name, file] of Object.entries(body.files as Record<string, { content: string }>))
        gist.files[name] = file.content;
    };
    if (path.startsWith("/gists?")) return answer([...gists.keys()].map(view));
    if (method === "POST") {
      assert.equal(body.public, false);
      const id = `abc${++state.n}`;
      gists.set(id, { at: 0, files: {} });
      put(id);
      return answer(view(id), 201);
    }
    const id = path.split("/")[2];
    if (!gists.has(id)) return answer({}, 404);
    if (method === "PATCH") {
      put(id);
      return answer(view(id));
    }
    const etag = `"${gists.get(id)!.at}"`;
    return headers.get("if-none-match") === etag
      ? answer(null, 304)
      : answer(view(id), 200, { etag });
  };
  const items = (name: string) => JSON.parse([...gists.values()][0].files[name]).items;
  return { send, gists, calls, state, items };
}

const person = (id: string, name: string, more: Partial<LocalProfileLike> = {}) =>
  ({
    id,
    name,
    avatar: null,
    color: "#112233",
    isPrimary: false,
    kid: null,
    hideContent: null,
    lockedTabs: null,
    settingsLinked: false,
    createdAt: 1,
    ...more,
  }) satisfies LocalProfileLike;

function ownStorage(): Storage {
  const held = new Map<string, string>();
  return {
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => void held.set(key, String(value)),
    removeItem: (key) => void held.delete(key),
    clear: () => held.clear(),
    key: (index) => [...held.keys()][index] ?? null,
    get length() {
      return held.size;
    },
  };
}

/** A Harbor with profiles, choices and storage of its own. */
function device(github: ReturnType<typeof pretendGitHub>, people: LocalProfileLike[]) {
  const storage = ownStorage();
  const books: Record<string, SyncBook> = {};
  const choices: Record<string, Record<string, Json>> = {};
  const vault: Record<string, Record<string, Json>> = {};
  const vaultBooks: Record<string, SyncBook> = {};
  const client = new GitHub(github.send, HOSTS);
  const self = {
    people,
    active: people[0].id,
    steady: true,
    gist: null as string | null,
    wanted: true,
    n: 0,
    seal: null as CloudSeal | null,
    sealChanged: 0,
    sealProblem: null as string | null,
    sealed: true,
    keep(key: string, value: Json, at: number) {
      const held = (vault[self.active] ??= {});
      if (value === null) delete held[key];
      else held[key] = value;
      look((vaultBooks[self.active] ??= emptyBook()), vaultLines, at);
    },
    kept: (key: string) => vault[self.active]?.[key],
    set(key: string, value: Json, at: number) {
      const held = (choices[self.active] ??= {});
      if (value === null) delete held[key];
      else held[key] = value;
      look((books[self.active] ??= emptyBook()), lines, at);
    },
    get: (key: string) => choices[self.active]?.[key],
    at<T>(work: () => T): T {
      globalThis.localStorage = storage;
      configureRosterStore({
        read: () => self.people,
        apply: (next) => {
          self.people = next.replaceWith;
        },
      });
      return work();
    },
    async round(now: number, token = "t") {
      return self.at(() =>
        cloudRound({
          github: client,
          token,
          gist: self.gist,
          onGist: (id) => void (self.gist = id),
          profile: host,
          activeId: () => self.active,
          now: () => now,
          newId: () => `${people[0].id}-${++self.n}`,
          wanted: () => self.wanted,
          seal: self.seal ? sealOptions(self.seal) : null,
        }),
      );
    },
  };
  const family = (key: string): SyncLine => ({
    key,
    read: () =>
      Object.fromEntries(
        Object.entries(choices[self.active] ?? {}).filter(([name]) => name.startsWith(key)),
      ),
    write: (changes) => {
      const held = (choices[self.active] ??= {});
      for (const [name, value] of Object.entries(changes))
        if (value === null) delete held[name];
        else held[name] = value;
    },
  });
  const sealOptions = (seal: CloudSeal): SealOptions => ({
    seal,
    onChanged: () => {
      self.seal = null;
      self.sealChanged += 1;
    },
    onProblem: (problem) => void (self.sealProblem = problem),
  });
  const lines = [family("team|"), family("theme.art|"), family("key|")];
  const vaultLines: SyncLine[] = [
    {
      key: "key|",
      read: () => ({ ...vault[self.active] }),
      write: (changes) => {
        const held = (vault[self.active] ??= {});
        for (const [name, value] of Object.entries(changes))
          if (value === null) delete held[name];
          else held[name] = value;
      },
    },
  ];
  const host: CloudProfileHost = {
    pid: () => self.active,
    steady: () => self.steady,
    lines,
    book: () => (books[self.active] ??= emptyBook()),
    save: (book) => void (books[self.active] = book),
    sealed: {
      ready: () => self.sealed && !self.people.find((one) => one.id === self.active)?.kid,
      lines: vaultLines,
      book: () => (vaultBooks[self.active] ??= emptyBook()),
      save: (book) => void (vaultBooks[self.active] = book),
    },
  };
  return self;
}

const names = (people: LocalProfileLike[]) => people.map((one) => one.name).sort();

test("two devices end up with the same profiles and choices", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true }), person("m2", "Alex")]);
  const tv = device(github, [person("t1", "Me", { isPrimary: true }), person("t2", "Kim")]);
  mac.set("team|nfl", "Bears", NOW);
  mac.set("team|nba", "Bulls", NOW + 1);
  await mac.round(NOW + 10);
  tv.set("team|nhl", "Wings", NOW + 20);
  await tv.round(NOW + 30);
  await mac.round(NOW + 40);
  assert.deepEqual(names(tv.people), ["Alex", "Kim", "Sam"]);
  assert.deepEqual(names(mac.people), ["Alex", "Kim", "Sam"]);
  assert.equal(tv.people.filter((one) => one.isPrimary).length, 1);
  assert.equal(tv.people.find((one) => one.isPrimary)?.id, "t1");
  for (const one of [mac, tv])
    assert.deepEqual(
      ["team|nfl", "team|nba", "team|nhl"].map((key) => one.get(key)),
      ["Bears", "Bulls", "Wings"],
    );
  assert.equal(github.gists.size, 1);

  mac.set("team|nfl", null, NOW + 50);
  await mac.round(NOW + 60);
  await tv.round(NOW + 70);
  assert.equal(tv.get("team|nfl"), undefined);
  assert.equal(tv.get("team|nba"), "Bulls");
});

test("a new guest number at every start is not a new name", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Guest 1111", { isPrimary: true })]);
  const tv = device(github, [person("t1", "Guest 2222", { isPrimary: true })]);
  await mac.round(NOW);
  await tv.round(NOW + 10);
  assert.deepEqual(names(tv.people), ["Guest 1111"]);
  tv.people = [person("t1", "Guest 3333", { isPrimary: true, color: "#445566" })];
  await tv.round(NOW + 20);
  await mac.round(NOW + 30);
  assert.deepEqual(names(tv.people), ["Guest 1111"]);
  assert.deepEqual(names(mac.people), ["Guest 1111"]);
  assert.equal(mac.people[0].color, "#445566");
  mac.people = [{ ...mac.people[0], name: "Sam" }];
  await mac.round(NOW + 40);
  tv.people = [{ ...tv.people[0], name: "Guest 4444" }];
  await tv.round(NOW + 50);
  assert.deepEqual(names(tv.people), ["Sam"]);
});

test("a round without news reads once and writes nothing", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  mac.set("team|nfl", "Bears", NOW);
  await mac.round(NOW + 10);
  await mac.round(NOW + 20);
  github.calls.length = 0;
  assert.equal(await mac.round(NOW + 30), true);
  assert.deepEqual(github.calls, [`GET /gists/${mac.gist}`]);
});

test("keys never go to GitHub, and are not taken from there", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  mac.set("key|torbox", "very-secret", NOW);
  mac.set("team|nfl", "Bears", NOW);
  await mac.round(NOW + 10);
  const all = JSON.stringify([...github.gists.values()]);
  assert.ok(all.includes("Bears"));
  assert.ok(!all.includes("very-secret") && !all.includes("torbox"));

  const gist = [...github.gists.values()][0];
  const file = JSON.parse(gist.files["profile.main.json"]);
  file.items["key|torbox"] = { at: NOW + 1000, v: "planted" };
  gist.files["profile.main.json"] = JSON.stringify(file);
  gist.at = ++github.state.n;
  await mac.round(NOW + 2000);
  assert.equal(mac.get("key|torbox"), "very-secret");
});

test("choices made long before both devices met end up alike", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  const tv = device(github, [person("t1", "Sam", { isPrimary: true })]);
  // The first look at a device gives everything on it the same early moment.
  mac.set("team|nfl", "Bears", NOW);
  tv.set("team|nfl", "Packers", NOW);
  await mac.round(NOW + 10);
  await tv.round(NOW + 20);
  await mac.round(NOW + 30);
  assert.equal(mac.get("team|nfl"), "Bears");
  assert.equal(tv.get("team|nfl"), "Bears");
});

test("a profile deleted on one device goes on the other; a lost list does not", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true }), person("m2", "Alex")]);
  const tv = device(github, [person("t1", "Sam", { isPrimary: true })]);
  await mac.round(NOW);
  await tv.round(NOW + 10);
  assert.deepEqual(names(tv.people), ["Alex", "Sam"]);

  // Storage that lost a profile by itself gets it back.
  tv.people = tv.people.filter((one) => one.isPrimary);
  await tv.round(NOW + 20);
  assert.deepEqual(names(tv.people), ["Alex", "Sam"]);
  tv.people = [];
  await tv.round(NOW + 30);
  await mac.round(NOW + 40);
  assert.deepEqual(names(mac.people), ["Alex", "Sam"]);

  mac.at(() => noteCloudProfileDeleted("m2"));
  mac.people = mac.people.filter((one) => one.id !== "m2");
  await mac.round(NOW + 50);
  tv.people = [person("t1", "Sam", { isPrimary: true })];
  await tv.round(NOW + 60);
  assert.deepEqual(names(tv.people), ["Sam"]);
  assert.deepEqual(names(mac.people), ["Sam"]);
});

test("a deleted profile that is open goes at the next switch", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true }), person("m2", "Alex")]);
  const tv = device(github, [person("t1", "Sam", { isPrimary: true }), person("t2", "Alex")]);
  await mac.round(NOW);
  await tv.round(NOW + 10);
  tv.active = "t2";
  mac.at(() => noteCloudProfileDeleted("m2"));
  mac.people = mac.people.slice(0, 1);
  await mac.round(NOW + 20);
  await tv.round(NOW + 30);
  assert.deepEqual(names(tv.people), ["Alex", "Sam"]);
  tv.active = "t1";
  await tv.round(NOW + 40);
  assert.deepEqual(names(tv.people), ["Sam"]);
});

test("a child's limits stay on this device and the parent's PIN is never sent", async () => {
  const github = pretendGitHub();
  const kid = { age: 8, curfewMinutes: 1200, parentPinHash: "hash-of-pin" };
  const mac = device(github, [
    person("m1", "Sam", { isPrimary: true }),
    person("m2", "Bo", { kid }),
  ]);
  const tv = device(github, [person("t1", "Sam", { isPrimary: true })]);
  await mac.round(NOW);
  await tv.round(NOW + 10);
  assert.ok(!JSON.stringify([...github.gists.values()]).includes("hash-of-pin"));
  const arrived = tv.people.find((one) => one.name === "Bo");
  assert.equal(arrived?.kid?.age, 8);
  assert.equal(arrived?.kid?.parentPinHash, null);
  await mac.round(NOW + 20);
  assert.deepEqual(mac.people.find((one) => one.name === "Bo")?.kid, kid);
});

test("a child's own choices stay here, the list of profiles goes along", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  mac.set("team|nfl", "Bears", NOW);
  mac.steady = false;
  assert.equal(await mac.round(NOW + 10), false);
  const [gist] = github.gists.values();
  assert.deepEqual(Object.keys(gist.files), [ROSTER_FILE]);
});

test("a file that can't be read is left alone, and so is this device", async () => {
  for (const damage of ["{ half", JSON.stringify({ format: "harbor-sync", v: 2, items: {} })]) {
    const github = pretendGitHub();
    const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
    mac.set("team|nfl", "Bears", NOW);
    await mac.round(NOW + 10);
    const before = JSON.stringify(mac.at(loadRosterBook));
    const [gist] = github.gists.values();
    gist.files["profile.main.json"] = damage;
    gist.at = ++github.state.n;
    mac.people = [...mac.people, person("m9", "New")];
    await assert.rejects(
      mac.round(NOW + 20),
      (error) => error instanceof CloudError && error.kind === "damaged",
    );
    assert.equal(gist.files["profile.main.json"], damage);
    assert.equal(JSON.stringify(mac.at(loadRosterBook)), before);
  }
});

test("what another version keeps in the file survives", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  mac.set("team|nfl", "Bears", NOW);
  await mac.round(NOW + 10);
  const [gist] = github.gists.values();
  const file = JSON.parse(gist.files["profile.main.json"]);
  file.later = true;
  file.items["future|thing"] = { at: NOW, v: { a: 1 } };
  gist.files["profile.main.json"] = JSON.stringify(file);
  gist.files["notes.txt"] = "mine";
  gist.at = ++github.state.n;
  mac.set("team|nba", "Bulls", NOW + 20);
  await mac.round(NOW + 30);
  const after = JSON.parse(gist.files["profile.main.json"]);
  assert.equal(after.later, true);
  assert.deepEqual(after.items["future|thing"], { at: NOW, v: { a: 1 } });
  assert.equal(after.items["team|nba"].v, "Bulls");
  assert.equal(gist.files["notes.txt"], "mine");
});

test("theme pictures have a file of their own, also when GitHub cuts it short", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  const tv = device(github, [person("t1", "Sam", { isPrimary: true })]);
  mac.set("theme.art|one", "x".repeat(5000), NOW);
  await mac.round(NOW + 10);
  assert.equal(github.items("art.main.json")["theme.art|one"].v.length, 5000);
  github.state.cut = 300;
  await tv.round(NOW + 20);
  assert.equal((tv.get("theme.art|one") as string).length, 5000);
});

test("a gist thrown away on GitHub is made anew", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  mac.set("team|nfl", "Bears", NOW);
  await mac.round(NOW + 10);
  const old = mac.gist;
  github.gists.clear();
  await mac.round(NOW + 20);
  assert.equal(github.gists.size, 1);
  assert.notEqual(mac.gist, old);
  assert.equal(github.items("profile.main.json")["team|nfl"].v, "Bears");
});

test("nothing is kept or written once signed out", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  mac.wanted = false;
  await mac.round(NOW);
  assert.equal(github.gists.size, 0);
  assert.equal(mac.gist, null);
});

test("GitHub's refusals are told apart", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  const cases: Array<[number, Record<string, string>, string]> = [
    [401, {}, "signin"],
    [403, {}, "signin"],
    [403, { "retry-after": "30" }, "busy"],
    [429, {}, "busy"],
    [502, {}, "offline"],
    [422, {}, "failed"],
  ];
  for (const [status, headers, kind] of cases) {
    Object.assign(github.state, { status, headers });
    await assert.rejects(
      mac.round(NOW),
      (error) => error instanceof CloudError && error.kind === kind,
      `${status}`,
    );
  }
});

// Fewer rounds than the real 600,000 keep these quick; the sums are the same.
const ROUNDS = 100_000;
const SALT = new Uint8Array(16).fill(7);
const keyFor = async (words: string, salt = SALT) => (await CloudSeal.derive(words, salt, ROUNDS))!;

test("keys and sign-ins go along inside the box, and only there", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  const tv = device(github, [person("t1", "Me", { isPrimary: true })]);
  mac.seal = await keyFor("correct horse battery");
  mac.keep("key|debrid|torbox", "very-secret", NOW);
  mac.keep(
    "key|addon|0123456789abcdef",
    { url: "https://addon.test/s3cr3t/manifest.json", n: 0 },
    NOW,
  );
  await mac.round(NOW + 10);
  const all = JSON.stringify([...github.gists.values()]);
  assert.ok(!all.includes("very-secret") && !all.includes("s3cr3t") && !all.includes("torbox"));
  const files = Object.keys([...github.gists.values()][0].files);
  assert.ok(files.includes(SEAL_CHECK_FILE));
  assert.ok(files.some((name) => /^sealed\..+\.json$/.test(name)));

  await tv.round(NOW + 20);
  assert.equal(tv.kept("key|debrid|torbox"), undefined, "nothing without the passphrase");
  tv.seal = await keyFor("correct horse battery");
  await tv.round(NOW + 30);
  assert.equal(tv.kept("key|debrid|torbox"), "very-secret");
  assert.equal(tv.sealChanged, 0);

  tv.keep("key|debrid|torbox", "newer-secret", NOW + 40);
  await tv.round(NOW + 50);
  await mac.round(NOW + 60);
  assert.equal(mac.kept("key|debrid|torbox"), "newer-secret");
});

test("a wrong passphrase opens nothing and changes nothing", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  const tv = device(github, [person("t1", "Me", { isPrimary: true })]);
  mac.seal = await keyFor("correct horse battery");
  mac.keep("key|tmdb", "abc", NOW);
  await mac.round(NOW + 10);
  const before = JSON.stringify([...github.gists.values()][0].files);
  tv.seal = await keyFor("wrong horse battery", new Uint8Array(16).fill(9));
  tv.keep("key|tmdb", "planted", NOW + 15);
  await tv.round(NOW + 20);
  assert.equal(tv.sealChanged, 1, "the key is forgotten");
  assert.equal(tv.seal, null);
  assert.equal(tv.kept("key|tmdb"), "planted");
  const after = [...github.gists.values()][0].files;
  for (const name of Object.keys(after).filter((one) => one.startsWith("sealed")))
    assert.equal(after[name], JSON.parse(before)[name]);
});

test("after a new passphrase the old box is written over; one that won't open is left alone", async () => {
  const github = pretendGitHub();
  const mac = device(github, [person("m1", "Sam", { isPrimary: true })]);
  const tv = device(github, [person("t1", "Me", { isPrimary: true })]);
  mac.seal = await keyFor("correct horse battery");
  mac.keep("key|tmdb", "abc", NOW);
  await mac.round(NOW + 10);
  tv.seal = await keyFor("correct horse battery");
  await tv.round(NOW + 20);

  // Started over on the TV: a new salt, a new check.
  const fresh = await keyFor("a whole new passphrase", new Uint8Array(16).fill(3));
  const gist = [...github.gists.values()][0];
  gist.files[SEAL_CHECK_FILE] = await fresh.checkText();
  gist.at = ++github.state.n;
  tv.seal = fresh;
  tv.keep("key|tmdb", "def", NOW + 30);
  await tv.round(NOW + 40);
  const name = Object.keys(gist.files).find((one) => one.startsWith("sealed."))!;
  assert.ok(await fresh.open(gist.files[name], name), "written over with the new key");
  await mac.round(NOW + 50);
  assert.equal(mac.sealChanged, 1);
  assert.equal(mac.kept("key|tmdb"), "abc");

  // Same salt, but the box is damaged: never written over.
  gist.files[name] = gist.files[name].replace(/"box":"./, '"box":"A');
  gist.at = ++github.state.n;
  const damaged = gist.files[name];
  tv.keep("key|tmdb", "ghi", NOW + 60);
  await tv.round(NOW + 70);
  assert.equal(tv.sealProblem, "unopenable");
  assert.equal(gist.files[name], damaged);
});

test("a child's profile sends and takes nothing sealed", async () => {
  const github = pretendGitHub();
  const kid = { age: 7, curfewMinutes: null, parentPinHash: null };
  const mac = device(github, [
    person("m1", "Sam", { isPrimary: true }),
    person("m2", "Kim", { kid }),
  ]);
  mac.active = "m2";
  mac.seal = await keyFor("correct horse battery");
  mac.keep("key|tmdb", "abc", NOW);
  await mac.round(NOW + 10);
  const files = Object.keys([...github.gists.values()][0].files);
  assert.ok(!files.some((name) => name.startsWith("sealed")), files.join());
  assert.ok(!JSON.stringify([...github.gists.values()]).includes("abc"));
});
