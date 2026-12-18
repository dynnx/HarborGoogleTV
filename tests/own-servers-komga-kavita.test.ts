import "./_localstorage-stub.ts";
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { saveTestedServer, testOwnServer } from "../src/lib/own-servers/connect.ts";
import { makeKavitaClient, kavitaRows } from "../src/lib/own-servers/kavita.ts";
import { flushReadingProgress, queueReadingProgress } from "../src/lib/own-servers/progress.ts";
import { ownServer, ownServerSecret, removeOwnServer } from "../src/lib/own-servers/store.ts";
import { makeKavitaProvider } from "../src/lib/manga/sources/kavita.ts";
import { makeKomgaProvider } from "../src/lib/manga/sources/komga.ts";
import { pageHeadersFor } from "../src/lib/manga/plugins/adapter.ts";
import { serverShelf } from "../src/lib/ebook/own-server-books.ts";
import { fakeServer, plainStorage, problem, type Answer, type Seen } from "./_own-server-fake.ts";

beforeEach(() => localStorage.clear());

const KOMGA_KEY = "komga-key-0123456789";
const basic = (user: string, pass: string) =>
  `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;

const komgaSeries = (n: number) => ({
  id: `S${n}`,
  libraryId: "L1",
  name: `series ${n}`,
  booksCount: n === 3 ? 1 : 2,
  booksReadCount: 0,
  metadata: {
    title: `Series ${n}`,
    summary: "About it",
    status: "ENDED",
    genres: [],
    language: "ja",
    alternateTitles: [{ label: "Native", title: `Other ${n}` }],
  },
  booksMetadata: { authors: [{ name: "Ann", role: "writer" }], releaseDate: "2019-04-01", summary: "" },
});
const komgaBook = (id: string, number: string, extra: object = {}) => ({
  id,
  seriesId: "S1",
  seriesTitle: "Series 1",
  libraryId: "L1",
  name: `file ${number}`,
  number: Number(number),
  oneshot: false,
  media: { status: "READY", mediaType: "application/zip", mediaProfile: "DIVINA", pagesCount: 20 },
  metadata: { title: `Part ${number}`, number, numberSort: Number(number), authors: [], tags: [] },
  readProgress: null,
  ...extra,
});

function komgaAnswers({ method, path, query, headers, body }: Seen): Answer | undefined {
  if (path === "/api/v1/claim") return { json: { isClaimed: true } };
  if (headers["x-api-key"] !== KOMGA_KEY && headers.authorization !== basic("me@home", "pässword"))
    return { status: 401, json: { status: 401, error: "Unauthorized" } };
  if (path === "/api/v2/users/me") return { json: { id: "U1", email: "me@home", roles: ["USER"] } };
  if (path === "/api/v1/libraries") return { json: [{ id: "L1", name: "Comics" }] };
  if (path === "/api/v1/series") {
    const size = Number(query.get("size"));
    const page = Number(query.get("page"));
    const all = Array.from({ length: 60 }, (_, i) => komgaSeries(i + 1)).filter(
      (series) => !query.get("search") || series.metadata.title === query.get("search"),
    );
    return {
      json: {
        content: all.slice(page * size, page * size + size),
        totalElements: all.length,
        number: page,
        size,
        last: (page + 1) * size >= all.length,
      },
    };
  }
  if (path === "/api/v1/books/list" && method === "POST") {
    const inSeries = JSON.stringify(body.condition).includes("seriesId");
    const epub = komgaBook("E1", "1", {
      seriesId: "S3",
      media: { status: "READY", mediaType: "application/epub+zip", mediaProfile: "EPUB", pagesCount: 0 },
      metadata: {
        title: "A novel",
        number: "1",
        numberSort: 1,
        releaseDate: "2001-02-03",
        summary: "Words",
        authors: [{ name: "Bo", role: "writer" }],
        tags: ["fantasy"],
      },
    });
    const wanted = inSeries || !body.fullTextSearch || body.fullTextSearch === "novel";
    return { json: { content: wanted ? [epub] : [], last: true, totalElements: 1, number: 0, size: 48 } };
  }
  if (path === "/api/v1/series/S1") return { json: komgaSeries(1) };
  if (path === "/api/v1/series/S1/books")
    return {
      json: {
        content: [
          komgaBook("B1", "1", { readProgress: { page: 20, completed: true } }),
          komgaBook("B2", "2", { readProgress: { page: 5, completed: false } }),
        ],
        last: true,
      },
    };
  if (path === "/api/v1/books/B2/pages")
    return {
      json: [
        { number: 1, fileName: "1.jpg", mediaType: "image/jpeg" },
        { number: 2, fileName: "2.jxl", mediaType: "image/jxl" },
      ],
    };
  if (path.endsWith("/read-progress") && method === "PATCH") return { status: 204 };
  if (path === "/api/v1/books/E1/file")
    return { bytes: new Uint8Array([80, 75, 3, 4]), type: "application/epub+zip" };
}

const komgaDraft = (address: string, secret = KOMGA_KEY) =>
  ({ kind: "komga", name: "Shelf", address, auth: "key", secret }) as const;

test("Komga: a key connects, and browsing reads every page of the list once", async () => {
  const fake = await fakeServer(komgaAnswers);
  const server = saveTestedServer(await testOwnServer(komgaDraft(`${fake.url}/libraries/L1/series`)));
  assert.equal(server.baseUrl, fake.url);
  const provider = makeKomgaProvider(server);
  const first = await provider.popular(0);
  const second = await provider.popular(first.length);
  const rest = await provider.popular(first.length + second.length);
  const titles = [...first, ...second, ...rest].map((item) => item.title);
  // Series 3 holds only an EPUB, so it belongs to the eBooks.
  assert.equal(titles.length, 59);
  assert.equal(new Set(titles).size, 59);
  assert.ok(!titles.includes("Series 3"));
  assert.deepEqual(
    [first[0].author, first[0].year, first[0].status, first[0].altTitle],
    ["Ann", 2019, "completed", "Other 1"],
  );
  assert.ok(!first[0].cover!.includes(KOMGA_KEY));
  assert.deepEqual((await provider.search("Series 7", 0)).map((item) => item.id), ["S7"]);
  assert.deepEqual(await provider.tags!(), [{ id: "L1", name: "Comics", group: "library" }]);
});

test("Komga: books are chapters with the server's own place, and pages load signed in", async () => {
  const fake = await fakeServer(komgaAnswers);
  const server = saveTestedServer(await testOwnServer(komgaDraft(fake.url)));
  const provider = makeKomgaProvider(server);
  const chapters = await provider.chapters("S1");
  assert.deepEqual(
    chapters.map((c) => [c.id, c.chapter, c.language, c.serverRead, c.serverPage]),
    [
      ["B1", "1", "ja", true, 19],
      ["B2", "2", "ja", false, 4],
    ],
  );
  const pages = await provider.pageUrls("B2");
  assert.deepEqual(pages, [
    `${fake.url}/api/v1/books/B2/pages/1`,
    `${fake.url}/api/v1/books/B2/pages/2?convert=jpeg`,
  ]);
  assert.equal(pageHeadersFor(pages[0])!["X-API-Key"], KOMGA_KEY);
});

test("Komga: a username and password work, and EPUB books open on the eBooks side", async () => {
  const fake = await fakeServer(komgaAnswers);
  const server = saveTestedServer(
    await testOwnServer({
      kind: "komga",
      name: "",
      address: fake.url,
      auth: "password",
      username: "me@home",
      secret: "pässword",
    }),
  ).id;
  const shelf = serverShelf(ownServer(server)!)!;
  const [book] = await shelf.list(0);
  assert.deepEqual([book.title, book.authors, book.year, book.subjects], ["A novel", ["Bo"], 2001, ["fantasy"]]);
  assert.equal((await shelf.list(0, "nothing")).length, 0);
  const [file] = await shelf.files(book.id);
  assert.deepEqual([...(await shelf.download(file.id))], [80, 75, 3, 4]);
  assert.ok(!plainStorage().includes("pässword"));
});

test("Komga: the place is saved once the person stops turning pages", async () => {
  const fake = await fakeServer(komgaAnswers);
  const { id } = saveTestedServer(await testOwnServer(komgaDraft(fake.url)));
  const at = (page: number, completed = false) =>
    queueReadingProgress({ sourceId: id, chapterId: "B2", page, totalPages: 20, completed });
  at(6);
  at(7);
  await flushReadingProgress();
  at(19, true);
  await flushReadingProgress();
  const saved = fake.requests.filter((request) => request.method === "PATCH");
  assert.deepEqual(
    saved.map((request) => [request.path, request.body]),
    [
      ["/api/v1/books/B2/read-progress", { page: 8, completed: false }],
      ["/api/v1/books/B2/read-progress", { completed: true }],
    ],
  );
});

test("the test on a form tells the kinds of failure apart", async () => {
  const komga = await fakeServer(komgaAnswers);
  const website = await fakeServer(() => ({ text: "<html>My site</html>" }));
  const locked = await fakeServer(() => ({ status: 401, text: "Who are you?" }));
  const moved = await fakeServer(() => ({ status: 302, headers: { Location: "https://example.org/" } }));
  const broken = await fakeServer(() => ({ status: 500, text: "" }));
  await assert.rejects(testOwnServer(komgaDraft(komga.url, "wrong-key")), problem("wrong-login"));
  await assert.rejects(testOwnServer(komgaDraft(website.url)), problem("wrong-server"));
  await assert.rejects(testOwnServer(komgaDraft(locked.url)), problem("wrong-server"));
  await assert.rejects(testOwnServer(komgaDraft(moved.url)), problem("moved"));
  await assert.rejects(testOwnServer(komgaDraft(broken.url)), problem("server-error"));
  await assert.rejects(testOwnServer(komgaDraft("not an address")), problem("bad-address"));
  await komga.stop();
  await assert.rejects(testOwnServer(komgaDraft(komga.url)), problem("unreachable"));
  assert.equal(plainStorage(), "");
});

test("editing keeps the saved key, but never sends it to another address", async () => {
  const fake = await fakeServer(komgaAnswers);
  const other = await fakeServer(komgaAnswers);
  const { id } = saveTestedServer(await testOwnServer(komgaDraft(fake.url)));
  const renamed = await testOwnServer({ ...komgaDraft(fake.url, ""), name: "New name" }, id);
  assert.equal(saveTestedServer(renamed).id, id);
  assert.equal(ownServerSecret(id), KOMGA_KEY);
  await assert.rejects(testOwnServer(komgaDraft(other.url, ""), id), problem("wrong-login"));
  assert.equal(other.requests.length, 0);
  removeOwnServer(id);
  assert.equal(ownServerSecret(id), null);
  assert.equal(ownServer(id), undefined);
});

const KAVITA_KEY = "kavita-key-0123456789";

function kavita(options: { expire?: boolean; badKeyStatus?: number } = {}) {
  let issued = 0;
  let valid = "";
  return {
    expire: () => (valid = ""),
    answer({ method, path, query, headers, body }: Seen): Answer | undefined {
      if (path === "/api/Health") return { text: "Ok", type: "text/plain" };
      if (path === "/api/Plugin/authenticate" && method === "POST") {
        if (query.get("apiKey") !== KAVITA_KEY) return { status: options.badKeyStatus ?? 401, text: "" };
        valid = `jwt-${++issued}`;
        return { json: { username: "me", token: valid, refreshToken: "r", apiKey: KAVITA_KEY } };
      }
      if (headers.authorization !== `Bearer ${valid}`) return { status: 401 };
      if (path === "/api/Library/libraries")
        return { json: [{ id: 1, name: "Manga", type: 0 }, { id: 2, name: "Books", type: 2 }] };
      if (path === "/api/Series/v2") {
        const statements = body.statements as { field: number; value: string }[];
        const libraries = statements.find((s) => s.field === 19)?.value.split(",").map(Number);
        const formats = statements.find((s) => s.field === 21)?.value.split(",").map(Number);
        const search = statements.find((s) => s.field === 1)?.value;
        const all = [
          ...Array.from({ length: 70 }, (_, i) => ({
            id: i + 1, name: `Manga ${i + 1}`, localizedName: i ? "" : "Local", originalName: "",
            libraryId: 1, format: 1, pages: 100, pagesRead: 0,
          })),
          { id: 200, name: "A Kavita novel", localizedName: "", originalName: "", libraryId: 2, format: 3 },
          { id: 201, name: "A comic PDF", localizedName: "", originalName: "", libraryId: 1, format: 4 },
        ].filter(
          (series) =>
            (!libraries || libraries.includes(series.libraryId)) &&
            (!formats || formats.includes(series.format)) &&
            (!search || series.name === search),
        );
        const size = Number(query.get("PageSize"));
        const page = Number(query.get("PageNumber"));
        return { json: all.slice((page - 1) * size, page * size) };
      }
      if (path === "/api/Series/1") return { json: { id: 1, name: "Manga 1", libraryId: 1, format: 1 } };
      if (path === "/api/Series/200")
        return { json: { id: 200, name: "A Kavita novel", libraryId: 2, format: 3 } };
      if (path === "/api/Series/metadata")
        return { json: { summary: "<p>Short</p>", writers: [{ name: "Cy" }], genres: [], releaseYear: 2010, publicationStatus: 2, language: "fr" } };
      if (path === "/api/Series/series-detail") return { json: query.get("seriesId") === "200" ? NOVEL : DETAIL };
      if (path === "/api/Reader/chapter-info") return { json: { pages: 3, volumeId: 11 } };
      if (path === "/api/Reader/progress") return { json: true };
      if (path === "/api/Download/chapter")
        return { bytes: new Uint8Array([80, 75]), type: "application/epub+zip" };
    },
  };
}

const chapter = (id: number, minNumber: number, extra: object = {}) => ({
  id, volumeId: 11, minNumber, maxNumber: minNumber, number: String(minNumber), range: String(minNumber),
  title: "", titleName: "", sortOrder: minNumber, isSpecial: false, pages: 10, pagesRead: 0,
  releaseDate: "0001-01-01T00:00:00", files: [{ format: 1 }], ...extra,
});
const DETAIL = {
  volumes: [
    { id: 11, minNumber: 1, maxNumber: 1, name: "1", chapters: [chapter(1, -100000, { pagesRead: 10 })] },
    { id: 12, minNumber: 2, maxNumber: 2, name: "2", chapters: [chapter(2, -100000, { volumeId: 12 })] },
  ],
  chapters: [chapter(3, 12, { volumeId: 13, pagesRead: 4, titleName: "The end" })],
  storylineChapters: [chapter(3, 12, { volumeId: 13 })],
  specials: [chapter(4, 100000, { volumeId: 14, isSpecial: true, range: "Artbook.cbz", title: "" })],
};
const NOVEL = {
  volumes: [], chapters: [], storylineChapters: [],
  specials: [chapter(9, 100000, { isSpecial: true, files: [{ format: 3 }], range: "A Kavita novel" })],
};

const kavitaDraft = (address: string, secret = KAVITA_KEY) =>
  ({ kind: "kavita", name: "K", address, auth: "key", secret }) as const;

test("Kavita: signs in with the key, pages through comics and leaves books out", async () => {
  const fake = await fakeServer(kavita().answer);
  const server = saveTestedServer(await testOwnServer(kavitaDraft(fake.url)));
  const provider = makeKavitaProvider(server);
  const seen: string[] = [];
  for (let i = 0; i < 10; i++) {
    const page = await provider.popular(seen.length);
    if (!page.length) break;
    seen.push(...page.map((item) => item.title));
  }
  assert.equal(seen.length, 71);
  assert.equal(new Set(seen).size, 71);
  assert.ok(seen.includes("A comic PDF") && !seen.includes("A Kavita novel"));
  assert.deepEqual((await provider.search("Manga 9", 0)).map((item) => item.id), ["9"]);
  const detail = await provider.detail("1");
  assert.deepEqual([detail!.description, detail!.author, detail!.year, detail!.status], ["Short", "Cy", 2010, "completed"]);
  // Browsing uses the one sign-in from the test.
  assert.equal(fake.count("/api/Plugin/authenticate"), 1);
});

test("Kavita: volumes, chapters and specials get the names a person would use", async () => {
  assert.deepEqual(
    kavitaRows(DETAIL as never).map((row) => [row.kind, row.volume, row.number, row.title]),
    [
      ["volume", "1", undefined, undefined],
      ["volume", "2", undefined, undefined],
      ["chapter", undefined, "12", "The end"],
      ["special", undefined, undefined, "Artbook"],
    ],
  );
  const fake = await fakeServer(kavita().answer);
  const server = saveTestedServer(await testOwnServer(kavitaDraft(fake.url)));
  const chapters = await makeKavitaProvider(server).chapters("1");
  assert.deepEqual(
    chapters.map((c) => [c.id, c.serverRead, c.serverPage, c.publishAt]),
    [
      ["kv-1-1-11-1", true, undefined, undefined],
      ["kv-1-1-12-2", false, undefined, undefined],
      ["kv-1-1-13-3", false, 4, undefined],
      ["kv-1-1-14-4", false, undefined, undefined],
    ],
  );
});

test("Kavita: an expired sign-in is renewed once, also when many requests notice", async () => {
  const kav = kavita();
  const fake = await fakeServer(kav.answer);
  const server = saveTestedServer(await testOwnServer(kavitaDraft(fake.url)));
  const client = makeKavitaClient(server);
  await client.libraries();
  const before = fake.count("/api/Plugin/authenticate");
  kav.expire();
  await Promise.all([client.libraries(), client.seriesById(1), client.metadata(1), client.detail(1)]);
  assert.equal(fake.count("/api/Plugin/authenticate") - before, 1);
});

test("Kavita: pages, progress and books", async () => {
  const fake = await fakeServer(kavita().answer);
  const server = saveTestedServer(await testOwnServer(kavitaDraft(fake.url)));
  const pages = await makeKavitaProvider(server).pageUrls("kv-1-1-13-3");
  assert.equal(pages.length, 3);
  assert.ok(pages.every((page) => !page.includes(KAVITA_KEY)));
  assert.match(pageHeadersFor(pages[0])!.Authorization, /^Bearer jwt-/);
  const at = (page: number, completed: boolean) =>
    queueReadingProgress({ sourceId: server.id, chapterId: "kv-1-1-13-3", page, totalPages: 10, completed });
  at(6, false);
  await flushReadingProgress();
  at(9, true);
  await flushReadingProgress();
  const saved = fake.requests.filter((request) => request.path === "/api/Reader/progress");
  assert.deepEqual(saved.map((request) => request.body.pageNum), [6, 10]);
  assert.deepEqual(saved[0].body, {
    libraryId: 1, seriesId: 1, volumeId: 13, chapterId: 3, pageNum: 6, bookScrollId: null,
  });
  const shelf = serverShelf(server)!;
  const books = await shelf.list(0);
  // The PDF sits in a comic library, so it is not offered twice.
  assert.deepEqual(books.map((book) => book.title), ["A Kavita novel"]);
  const files = await shelf.files(books[0].id);
  assert.deepEqual(files.map((file) => file.kind), ["epub"]);
  assert.deepEqual([...(await shelf.download(files[0].id))], [80, 75]);
  assert.ok(!plainStorage().includes(KAVITA_KEY));
});

test("Kavita: a wrong key and another program are told apart", async () => {
  const fake = await fakeServer(kavita().answer);
  const old = await fakeServer(kavita({ badKeyStatus: 400 }).answer);
  const website = await fakeServer(() => ({ text: "<!doctype html><p>Hi" }));
  const locked = await fakeServer(() => ({ status: 401 }));
  await assert.rejects(testOwnServer(kavitaDraft(fake.url, "nope")), problem("wrong-login"));
  await assert.rejects(testOwnServer(kavitaDraft(old.url, "nope")), problem("wrong-login"));
  await assert.rejects(testOwnServer(kavitaDraft(website.url)), problem("wrong-server"));
  await assert.rejects(testOwnServer(kavitaDraft(locked.url)), problem("wrong-server"));
});
