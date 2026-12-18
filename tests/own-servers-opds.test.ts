import "./_localstorage-stub.ts";
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { JSDOM } from "jsdom";
import { strToU8, zipSync } from "fflate";
import { saveTestedServer, testOwnServer } from "../src/lib/own-servers/connect.ts";
import { parseOpdsFeed } from "../src/lib/own-servers/opds-feed.ts";
import { makeOpdsProvider } from "../src/lib/manga/sources/opds.ts";
import { pageHeadersFor } from "../src/lib/manga/plugins/adapter.ts";
import { serverShelf } from "../src/lib/ebook/own-server-books.ts";
import { fakeServer, plainStorage, problem, type Answer, type Seen } from "./_own-server-fake.ts";

globalThis.DOMParser ??= new JSDOM().window.DOMParser;
beforeEach(() => localStorage.clear());

const ATOM = "application/atom+xml;profile=opds-catalog";
const feed = (title: string, inside: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/terms/"
  xmlns:pse="http://vaemendis.net/opds-pse/ns" xmlns:opds="http://opds-spec.org/2010/catalog">
  <id>urn:${title}</id><title>${title}</title><updated>2026-01-01T00:00:00Z</updated>${inside}</feed>`;
const folder = (title: string, href: string) =>
  `<entry><title>${title}</title><id>${href}</id><link rel="subsection" type="${ATOM};kind=navigation" href="${href}"/></entry>`;
const book = (title: string, type: string, href: string, author = "Ann &amp; Co") =>
  `<entry><title>${title}</title><id>urn:${href}</id><author><name>${author}</name></author>
  <dc:issued>2003</dc:issued><dc:language>en</dc:language><category term="sf" label="Science fiction"/>
  <summary>All about it</summary>
  <link rel="http://opds-spec.org/image" type="image/jpeg" href="/cover${href}"/>
  <link rel="http://opds-spec.org/acquisition" type="${type}" href="${href}"/></entry>`;
const comic = (title: string, n: number, lastRead = 0) =>
  `<entry><title>${title}</title><id>c${n}</id>
  <link rel="http://opds-spec.org/acquisition" type="application/vnd.comicbook+zip" href="/file/${n}.cbz"/>
  <link rel="http://vaemendis.net/opds-pse/stream" type="image/jpeg" href="/pse/${n}?page={pageNumber}&amp;width={maxWidth}"
   pse:count="4"${lastRead ? ` pse:lastRead="${lastRead}"` : ""}/></entry>`;
const xml = (text: string): Answer => ({ text, type: ATOM });

function catalog({ path, query, headers }: Seen): Answer | undefined {
  if (headers.authorization !== `Basic ${btoa("me:secret-word")}`)
    return { status: 401, headers: { "WWW-Authenticate": "Basic" } };
  if (path === "/opds")
    return xml(
      feed(
        "Front",
        `<link rel="self" href="/opds"/><link rel="start" href="/opds"/>
        <link rel="search" type="application/opensearchdescription+xml" href="/opds/search.xml"/>
        ${folder("Books", "books")}${folder("Comics", "/comics")}${folder("Broken", "/broken")}`,
      ),
    );
  // "books" on the front page is relative to the folder of /opds, which is the root.
  if (path === "/books" && !query.has("page"))
    return xml(
      feed(
        "Books",
        `<link rel="next" type="${ATOM}" href="/books?page=2"/>
        ${book("First", "application/epub+zip", "/file/1.epub")}${book("Paper", "application/pdf", "/file/2.pdf")}`,
      ),
    );
  if (path === "/books")
    return xml(feed("Books", `${book("Third", "application/epub+zip", "/file/3.epub")}${book("First", "application/epub+zip", "/file/1.epub")}`));
  if (path === "/comics")
    return xml(feed("Comics", folder("Space Cat", "/comics/cat") + folder("Robot Dog", "/comics/dog")));
  if (path === "/comics/cat" && !query.has("page"))
    return xml(feed("Space Cat", `<link rel="next" href="/comics/cat?page=2"/>${comic("Space Cat #1", 1, 4)}${comic("Space Cat #2", 2, 3)}`));
  if (path === "/comics/cat") return xml(feed("Space Cat", comic("Space Cat #3", 3)));
  if (path === "/comics/dog")
    return xml(feed("Robot Dog", book("Robot Dog 1", "application/x-cbz", "/file/dog.cbz")));
  if (path === "/opds/search.xml")
    return {
      type: "application/opensearchdescription+xml",
      text: `<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
        <Url type="text/html" template="/web?q={searchTerms}"/>
        <Url type="${ATOM}" template="/find?q={searchTerms}&amp;p={startPage?}"/></OpenSearchDescription>`,
    };
  if (path === "/find")
    return xml(
      feed("Results", query.get("q") === "a & b" ? book("Found", "application/epub+zip", "/file/9.epub") : ""),
    );
  if (path === "/file/1.epub") return { bytes: new Uint8Array([80, 75, 1]), type: "application/epub+zip" };
  if (path === "/file/dog.cbz")
    return {
      type: "application/x-cbz",
      bytes: zipSync({ "p10.jpg": strToU8("ten"), "p2.jpg": strToU8("two"), "info.xml": strToU8("<x/>") }),
    };
  if (path === "/broken") return { status: 500 };
}

const draft = (address: string, extra: object = {}) => ({
  kind: "opds" as const, name: "Feed", address, auth: "password" as const,
  username: "me", secret: "secret-word", ...extra,
});

test("OPDS 1.2: the shelves are walked through every page, and one broken shelf is skipped", async () => {
  const fake = await fakeServer(catalog);
  const server = saveTestedServer(await testOwnServer(draft(`${fake.url}/opds`)));
  const shelf = serverShelf(server)!;
  const books = [...(await shelf.list(0))];
  assert.deepEqual(books.map((b) => b.title), ["First", "Paper", "Third"]);
  assert.deepEqual(
    [books[0].authors, books[0].year, books[0].subjects, books[0].cover],
    [["Ann & Co"], 2003, ["Science fiction"], `${fake.url}/cover/file/1.epub`],
  );
  const files = await shelf.files(books[0].id);
  assert.deepEqual([...(await shelf.download(files[0].id))], [80, 75, 1]);
  assert.equal((await shelf.files(books[1].id))[0].kind, "pdf");
  assert.ok(!plainStorage().includes("secret-word"));
});

test("OPDS 1.2: search goes through the description file, with the words written safely", async () => {
  const fake = await fakeServer(catalog);
  const server = saveTestedServer(await testOwnServer(draft(`${fake.url}/opds`)));
  assert.deepEqual((await serverShelf(server)!.list(0, "a & b")).map((b) => b.title), ["Found"]);
  assert.equal(fake.requests.find((r) => r.path === "/find")!.query.get("q"), "a & b");
  assert.equal(fake.count("/web"), 0);
});

test("OPDS comics: a folder of issues is one title, and pages come one at a time", async () => {
  const fake = await fakeServer(catalog);
  const provider = makeOpdsProvider(saveTestedServer(await testOwnServer(draft(`${fake.url}/opds`))));
  const titles = await provider.popular(0);
  assert.deepEqual(titles.map((t) => t.title), ["Space Cat", "Robot Dog"]);
  const chapters = await provider.chapters(titles[0].id);
  assert.deepEqual(
    chapters.map((c) => [c.chapter, c.pages, c.serverRead, c.serverPage]),
    [["1", 4, true, undefined], ["2", 4, false, 2], ["3", 4, false, undefined]],
  );
  const pages = await provider.pageUrls(chapters[1].id);
  assert.equal(pages.length, 4);
  assert.equal(pages[0], `${fake.url}/pse/2?page=0&width=1600`);
  assert.equal(pageHeadersFor(pages[3])!.Authorization, `Basic ${btoa("me:secret-word")}`);
});

test("OPDS comics: without page streaming the whole file is opened, in page order", async () => {
  const fake = await fakeServer(catalog);
  const provider = makeOpdsProvider(saveTestedServer(await testOwnServer(draft(`${fake.url}/opds`))));
  const dog = (await provider.popular(0))[1];
  const [chapter] = await provider.chapters(dog.id);
  const pages = await provider.pageUrls(chapter.id);
  const words = await Promise.all(pages.map(async (url) => (await fetch(url)).text()));
  assert.deepEqual(words, ["two", "ten"]);
});

test("OPDS 2.0: groups, templated search, next pages and comics with a page list", async () => {
  const publication = (title: string, href: string, type: string) => ({
    metadata: { title, author: [{ name: "Di" }], published: "2011-05-01", language: ["en"] },
    links: [{ rel: "http://opds-spec.org/acquisition", href, type }],
    images: [{ href: "/c.jpg", type: "image/jpeg" }],
  });
  const fake = await fakeServer(({ path, query }) => {
    const json = (value: unknown): Answer => ({ json: value, type: "application/opds+json" });
    if (path === "/v2/catalog")
      return json({
        metadata: { title: "Two" },
        links: [
          { rel: "self", href: "/v2/catalog", type: "application/opds+json" },
          { rel: "search", href: "/v2/search{?query}", type: "application/opds+json", templated: true },
        ],
        navigation: [{ title: "All", href: "all", type: "application/opds+json" }],
      });
    if (path === "/v2/all" && !query.has("page"))
      return json({
        metadata: { title: "All" },
        links: [{ rel: "next", href: "/v2/all?page=2" }],
        publications: [publication("One", "/1.epub", "application/epub+zip")],
      });
    if (path === "/v2/all")
      return json({
        metadata: { title: "All" },
        publications: [
          publication("Two", "/2.epub", "application/epub+zip"),
          publication("Strip", "/strip.json", "application/divina+json"),
        ],
      });
    if (path === "/v2/search")
      return json({
        metadata: { title: "Hits" },
        publications: query.get("query") === "two words" ? [publication("Hit", "/h.epub", "application/epub+zip")] : [],
      });
    if (path === "/strip.json")
      return json({ readingOrder: [{ href: "p/1.jpg", type: "image/jpeg" }, { href: "p/2.jpg", type: "image/jpeg" }] });
  });
  const server = saveTestedServer(
    await testOwnServer(draft(`${fake.url}/v2/catalog`, { auth: "none", username: "", secret: "" })),
  );
  const shelf = serverShelf(server)!;
  assert.deepEqual((await shelf.list(0)).map((b) => b.title), ["One", "Two"]);
  assert.deepEqual((await shelf.list(0, "two words")).map((b) => b.title), ["Hit"]);
  const provider = makeOpdsProvider(server);
  const [strip] = await provider.popular(0);
  const [chapter] = await provider.chapters(strip.id);
  assert.deepEqual(await provider.pageUrls(chapter.id), [`${fake.url}/p/1.jpg`, `${fake.url}/p/2.jpg`]);
});

test("OPDS: a key inside the address is never saved or shown with the address", async () => {
  const key = "0f8fad5b-d9cb-469f-a165-70867728950e";
  const fake = await fakeServer(({ path }) => {
    if (path === `/api/opds/${key}`)
      return xml(feed("Kavita", folder("All", `/api/opds/${key}/all`)));
    if (path === `/api/opds/${key}/all`)
      return xml(feed("All", book("First", "application/epub+zip", `/api/opds/${key}/1.epub`)));
    if (path === `/api/opds/${key}/1.epub`) return { bytes: new Uint8Array([7]) };
  });
  const server = saveTestedServer(
    await testOwnServer(draft(`${fake.url}/api/opds/${key}`, { auth: "none", username: "", secret: "" })),
  );
  const shelf = serverShelf(server)!;
  const [first] = await shelf.list(0);
  assert.equal(first.title, "First");
  assert.ok(!JSON.stringify([server, first]).includes(key));
  assert.ok(!plainStorage().includes(key));
  const [file] = await shelf.files(first.id);
  assert.deepEqual([...(await shelf.download(file.id))], [7]);
});

test("OPDS: the front page of a site is enough when it points at a feed", async () => {
  const fake = await fakeServer(({ path }) => {
    if (path === "/") return { text: `<!doctype html><link type="application/atom+xml;profile=opds-catalog" rel="alternate" href="/my/feed">` };
    if (path === "/my/feed") return xml(feed("Mine", folder("All", "/all")));
  });
  const open = { auth: "none", username: "", secret: "" };
  const { server } = await testOwnServer(draft(fake.url, open));
  assert.equal(server.baseUrl, `${fake.url}/my/feed`);
});

test("OPDS: wrong password, no sign-in, not a feed and unreachable are told apart", async () => {
  const fake = await fakeServer(catalog);
  const website = await fakeServer(() => ({ text: "<html><p>Hello" }));
  await assert.rejects(testOwnServer(draft(`${fake.url}/opds`, { secret: "no" })), problem("wrong-login"));
  await assert.rejects(testOwnServer(draft(`${fake.url}/opds`, { auth: "none" })), problem("wrong-login"));
  await assert.rejects(testOwnServer(draft(website.url)), problem("wrong-server"));
  await website.stop();
  await assert.rejects(testOwnServer(draft(website.url)), problem("unreachable"));
  assert.throws(() => parseOpdsFeed("<rss><channel/></rss>", "http://x/"), problem("wrong-server"));
});

test("OPDS: the password stays with the server it belongs to", async () => {
  const other = await fakeServer(() => ({ bytes: new Uint8Array([1]), type: "application/epub+zip" }));
  const fake = await fakeServer(({ path }) =>
    path === "/opds" ? xml(feed("F", book("Away", "application/epub+zip", `${other.url}/a.epub`))) : undefined,
  );
  const shelf = serverShelf(saveTestedServer(await testOwnServer(draft(`${fake.url}/opds`))))!;
  const [away] = await shelf.list(0);
  await shelf.download((await shelf.files(away.id))[0].id).catch(() => undefined);
  for (const request of other.requests) assert.equal(request.headers.authorization, undefined);
  assert.equal(other.requests.length, 1);
});
