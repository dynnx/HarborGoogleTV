import "./_localstorage-stub.ts";
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import {
  makeListeningReport,
  openAudiobook,
  trackAddress,
} from "../src/lib/own-servers/audiobook-playback.ts";
import { makeAudiobookshelfClient } from "../src/lib/own-servers/audiobookshelf.ts";
import { saveTestedServer, testOwnServer } from "../src/lib/own-servers/connect.ts";
import { ownServerSecret } from "../src/lib/own-servers/store.ts";
import { fakeServer, plainStorage, problem, type Answer, type Seen } from "./_own-server-fake.ts";

beforeEach(() => localStorage.clear());

const item = (id: string, tracks: number, extra: object = {}) => ({
  id,
  libraryId: "lib1",
  mediaType: "book",
  media: {
    metadata: { title: `Book ${id}`, authorName: "Ed", narratorName: "Flo" },
    coverPath: "/metadata/cover.jpg",
    duration: 1000,
    numTracks: tracks,
    tracks: Array.from({ length: tracks }, (_, index) => ({ index: index + 1 })),
  },
  ...extra,
});

function shelf(options: { newTokens?: boolean; publicSession?: boolean; base?: string } = {}) {
  const base = options.base ?? "";
  let access = options.newTokens ? "access-1" : "token-forever";
  let refreshes = 0;
  const closed = new Set<string>();
  const state = {
    expire: () => (access = `access-${refreshes + 2}`),
    forget: (id: string) => closed.add(id),
    currentTime: 420,
    get refreshes() {
      return refreshes;
    },
  };
  const user = () => ({
    id: "u1",
    username: "me",
    token: "token-forever",
    ...(options.newTokens ? { accessToken: access, refreshToken: `refresh-${refreshes + 1}` } : {}),
    mediaProgress: [
      {
        libraryItemId: "b1",
        episodeId: null,
        duration: 1000,
        progress: 0.42,
        currentTime: 420,
        isFinished: false,
      },
    ],
  });
  const answer = ({ method, path: full, query, headers, body }: Seen): Answer | undefined => {
    if (!full.startsWith(base)) return undefined;
    const path = full.slice(base.length);
    if (path === "/ping") return { json: { success: true } };
    if (path === "/login" && method === "POST")
      return body.username === "me" && body.password === "open sesame"
        ? { json: { user: user() } }
        : { status: 401, text: "Unauthorized" };
    if (path === "/auth/refresh") {
      if (headers["x-refresh-token"] !== `refresh-${refreshes + 1}`) return { status: 401 };
      refreshes += 1;
      return { json: { user: user() } };
    }
    if (path.startsWith("/public/session/"))
      return { status: options.publicSession ? 200 : 404, type: "audio/mpeg" };
    if (headers.authorization !== `Bearer ${access}`) return { status: 401, text: "Unauthorized" };
    if (path === "/api/authorize") return { json: { user: user(), userDefaultLibraryId: "lib1" } };
    if (path === "/api/libraries")
      return {
        json: {
          libraries: [
            { id: "lib1", name: "Audiobooks", mediaType: "book" },
            { id: "lib2", name: "Podcasts", mediaType: "podcast" },
          ],
        },
      };
    if (path === "/api/libraries/lib1/items") {
      const [limit, page] = [Number(query.get("limit")), Number(query.get("page"))];
      const all = Array.from({ length: 130 }, (_, i) => item(`b${i + 1}`, 1));
      return {
        json: { results: all.slice(page * limit, (page + 1) * limit), total: 130, limit, page },
      };
    }
    if (path === "/api/libraries/lib1/search")
      return {
        json: { book: [{ libraryItem: item("b7", 1) }], tags: [], authors: [], series: [] },
      };
    const one = /^\/api\/items\/([^/]+)$/.exec(path)?.[1];
    if (one) return { json: item(one, one === "many" ? 3 : 1) };
    const play = /^\/api\/items\/([^/]+)\/play(?:\/([^/]+))?$/.exec(path);
    if (play && method === "POST") {
      const join = body.forceTranscode === true;
      return {
        json: {
          id: "s1",
          libraryItemId: play[1],
          episodeId: play[2] ?? null,
          displayTitle: `Book ${play[1]}`,
          displayAuthor: "Ed",
          duration: 1000,
          playMethod: join ? 2 : 0,
          currentTime: state.currentTime,
          chapters: [
            { id: 1, start: 500, end: 1000, title: "Two" },
            { id: 0, start: 0, end: 500, title: "One" },
          ],
          audioTracks: [
            {
              index: 1,
              startOffset: 0,
              duration: 1000,
              title: "t",
              mimeType: "audio/mpeg",
              contentUrl: join
                ? `${base}/hls/s1/output.m3u8`
                : `${base}/api/items/${play[1]}/file/42`,
            },
          ],
        },
      };
    }
    const session = /^\/api\/session\/([^/]+)\/(sync|close)$/.exec(path);
    if (session)
      return closed.has(session[1])
        ? { status: 404 }
        : { status: 200, text: "OK", type: "text/plain" };
    if (path.startsWith("/api/me/progress/"))
      return { status: 200, text: "OK", type: "text/plain" };
  };
  return { state, answer };
}

const byPassword = (address: string, secret = "open sesame") =>
  ({
    kind: "audiobookshelf",
    name: "Books",
    address,
    auth: "password",
    username: "me",
    secret,
  }) as const;
const byToken = (address: string, secret = "token-forever") =>
  ({ kind: "audiobookshelf", name: "Books", address, auth: "key", secret }) as const;

test("signing in uses a token; the password stays in the secret store, for the person's other devices", async () => {
  const fake = await fakeServer(shelf().answer);
  const server = saveTestedServer(await testOwnServer(byPassword(`${fake.url}/library/lib1`)));
  assert.equal(server.baseUrl, fake.url);
  assert.equal(ownServerSecret(server.id), "token-forever");
  assert.ok(!plainStorage().includes("open sesame"));
  assert.ok(!plainStorage().includes("token-forever"));
});

test("libraries, pages of books and search", async () => {
  const fake = await fakeServer(shelf().answer);
  const client = makeAudiobookshelfClient(saveTestedServer(await testOwnServer(byToken(fake.url))));
  assert.deepEqual(
    (await client.libraries()).map((l) => l.mediaType),
    ["book", "podcast"],
  );
  const sizes = [];
  for (let page = 0; page < 3; page++)
    sizes.push((await client.items("lib1", page, 60)).results.length);
  assert.deepEqual(sizes, [60, 60, 10]);
  assert.deepEqual(
    (await client.search("lib1", "seven")).map((hit) => hit.id),
    ["b7"],
  );
  assert.equal((await client.progress())[0].currentTime, 420);
});

test("a token that ran out is renewed once for everybody and the new one is kept", async () => {
  const abs = shelf({ newTokens: true });
  const fake = await fakeServer(abs.answer);
  const server = saveTestedServer(await testOwnServer(byPassword(fake.url)));
  const client = makeAudiobookshelfClient(server);
  abs.state.expire();
  await Promise.all([client.libraries(), client.progress(), client.item("b1")]);
  assert.equal(abs.state.refreshes, 1);
  assert.deepEqual(JSON.parse(ownServerSecret(server.id)!), {
    access: "access-2",
    refresh: "refresh-2",
  });
});

test("wrong password, wrong token, another program and nobody home are told apart", async () => {
  const fake = await fakeServer(shelf().answer);
  const website = await fakeServer(() => ({ text: "<html>" }));
  const locked = await fakeServer(() => ({ status: 401 }));
  await assert.rejects(testOwnServer(byPassword(fake.url, "no")), problem("wrong-login"));
  await assert.rejects(testOwnServer(byToken(fake.url, "no")), problem("wrong-login"));
  await assert.rejects(testOwnServer(byToken(website.url)), problem("wrong-server"));
  await assert.rejects(testOwnServer(byPassword(website.url)), problem("wrong-server"));
  await assert.rejects(testOwnServer(byPassword(locked.url)), problem("wrong-server"));
  await website.stop();
  await assert.rejects(testOwnServer(byPassword(website.url)), problem("unreachable"));
});

test("a book opens at the place the server remembers, with its chapters in order", async () => {
  const fake = await fakeServer(shelf().answer);
  const server = saveTestedServer(await testOwnServer(byToken(fake.url)));
  const src = await openAudiobook(server, item("b1", 1) as never);
  assert.equal(src.url, `${fake.url}/api/items/b1/file/42`);
  assert.deepEqual(src.headers, { Authorization: "Bearer token-forever" });
  assert.equal(src.startPositionMs, 420_000);
  assert.deepEqual(src.ownServer!.chapters, [
    { title: "One", startSec: 0 },
    { title: "Two", startSec: 500 },
  ]);
  assert.ok(!src.url!.includes("token"));
});

test("a book of many files is joined by the server, also below a folder of the site", async () => {
  const fake = await fakeServer(shelf({ base: "/audiobookshelf" }).answer);
  const server = saveTestedServer(await testOwnServer(byToken(`${fake.url}/audiobookshelf/`)));
  const src = await openAudiobook(server, item("many", 3) as never);
  assert.equal(src.url, `${fake.url}/audiobookshelf/hls/s1/output.m3u8`);
  assert.equal(src.ownServer!.durationSec, 1000);
});

test("an episode opens by its own id, and a finished one starts over", async () => {
  const abs = shelf();
  abs.state.currentTime = 995;
  const fake = await fakeServer(abs.answer);
  const server = saveTestedServer(await testOwnServer(byToken(fake.url)));
  const src = await openAudiobook(server, item("pod", 0) as never, { id: "ep 1", title: "Pilot" });
  assert.equal(fake.count("/api/items/pod/play/ep%201"), 1);
  assert.deepEqual([src.title, src.subtitle, src.startPositionMs], ["Pilot", "Book pod", 0]);
  assert.equal(src.ownServer!.episodeId, "ep 1");
});

test("a sign-in that runs out uses the session's own address when the server has one", async () => {
  for (const publicSession of [true, false]) {
    localStorage.clear();
    const fake = await fakeServer(shelf({ newTokens: true, publicSession }).answer);
    const server = saveTestedServer(await testOwnServer(byPassword(fake.url)));
    const src = await openAudiobook(server, item("b1", 1) as never);
    if (publicSession) {
      assert.equal(src.url, `${fake.url}/public/session/s1/track/1`);
      assert.equal(src.headers, undefined);
    } else {
      assert.deepEqual(src.headers, { Authorization: "Bearer access-1" });
    }
  }
});

test("the sound is only ever asked for from the person's own server", () => {
  const server = { baseUrl: "http://home:13378" } as never;
  assert.equal(
    trackAddress(server, "https://evil.example/a.mp3?x=1"),
    "http://home:13378/a.mp3?x=1",
  );
});

test("listening is reported with the time really played, and the session is closed", async () => {
  const fake = await fakeServer(shelf().answer);
  const client = makeAudiobookshelfClient(saveTestedServer(await testOwnServer(byToken(fake.url))));
  let clock = 0;
  const report = makeListeningReport(
    { serverId: "x", itemId: "b1", sessionId: "s1", durationSec: 1000 },
    client,
    () => clock,
  );
  report.playing(true);
  clock = 15_000;
  await report.save(435, 0);
  clock = 20_000;
  report.playing(false);
  clock = 600_000;
  await report.save(440, 1000);
  await report.save(440, 1000);
  await report.save(440, 1000, true);
  const sent = fake.requests.filter((r) => r.path.startsWith("/api/session/"));
  assert.deepEqual(
    sent.map((r) => [r.path.split("/").pop(), r.body]),
    [
      ["sync", { currentTime: 435, timeListened: 15, duration: 1000 }],
      ["sync", { currentTime: 440, timeListened: 5, duration: 1000 }],
      ["close", { currentTime: 440, timeListened: 0, duration: 1000 }],
    ],
  );
});

test("when the server forgot the session, the place is saved on the book itself", async () => {
  const abs = shelf();
  const fake = await fakeServer(abs.answer);
  const client = makeAudiobookshelfClient(saveTestedServer(await testOwnServer(byToken(fake.url))));
  const report = makeListeningReport(
    { serverId: "x", itemId: "pod", episodeId: "e1", sessionId: "s1" },
    client,
    () => 0,
  );
  abs.state.forget("s1");
  await report.save(500, 1000);
  await report.save(990, 1000, true);
  const saved = fake.requests.filter((r) => r.method === "PATCH");
  assert.deepEqual(
    saved.map((r) => [r.path, r.body]),
    [
      [
        "/api/me/progress/pod/e1",
        { duration: 1000, currentTime: 500, progress: 0.5, isFinished: false },
      ],
      [
        "/api/me/progress/pod/e1",
        { duration: 1000, currentTime: 990, progress: 0.99, isFinished: true },
      ],
    ],
  );
  assert.equal(fake.count("/api/session/s1/sync"), 1);
});

test("closing before anything played leaves the saved place alone", async () => {
  const fake = await fakeServer(shelf().answer);
  const client = makeAudiobookshelfClient(saveTestedServer(await testOwnServer(byToken(fake.url))));
  await makeListeningReport({ serverId: "x", itemId: "b1", sessionId: "s1" }, client, () => 0).save(
    0,
    0,
    true,
  );
  const sent = fake.requests.filter((r) => r.path.startsWith("/api/session/"));
  assert.deepEqual(
    sent.map((r) => [r.path, r.body]),
    [["/api/session/s1/close", undefined]],
  );
});

test("listening that could not be sent is counted the next time", async () => {
  let fail = true;
  const synced: number[] = [];
  let clock = 0;
  const report = makeListeningReport(
    { serverId: "x", itemId: "b1", sessionId: "s1" },
    {
      sync: async (_id, _at, listened) => {
        if (fail) throw new Error("offline");
        synced.push(listened);
        return true;
      },
      close: async () => {},
      saveProgress: async () => {},
    },
    () => clock,
  );
  report.playing(true);
  clock = 10_000;
  await report.save(10, 100);
  fail = false;
  clock = 25_000;
  await report.save(25, 100);
  assert.deepEqual(synced, [25]);
});
