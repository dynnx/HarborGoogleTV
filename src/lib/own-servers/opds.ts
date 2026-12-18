import { OwnServerError } from "./errors";
import {
  fillSearch,
  parseOpdsFeed,
  parseOpenSearch,
  parsePageManifest,
  type OpdsFeed,
  type OpdsFolder,
  type OpdsPublication,
} from "./opds-feed";
import type { PageLoader } from "./paged-lists";
import {
  ADDRESS_KEY,
  ownServerAddress,
  ownServerHeaders,
  ownServerSafeAddress,
  ownServerSecret,
  type OwnServer,
} from "./store";
import { serverFile } from "./transport";

const FEED_ACCEPT =
  "application/opds+json, application/atom+xml;profile=opds-catalog, application/atom+xml, application/xml;q=0.8, */*;q=0.5";
const FEED_TIMEOUT_MS = 25_000;
const FEED_LIMIT = 24 * 1024 * 1024;
const FEED_TTL_MS = 3 * 60_000;
const FEED_KEEP = 60;
const MAX_DEPTH = 6;

const feeds = new Map<string, { at: number; feed: Promise<OpdsFeed> }>();

/** A title on the comics side: either one book, or a folder whose books are its chapters. */
export type OpdsTitle =
  | { kind: "book"; book: OpdsPublication }
  | { kind: "folder"; folder: OpdsFolder };

export const isComic = (book: OpdsPublication): boolean =>
  !!book.stream || !!book.manifest || book.files.some((file) => file.kind === "cbz");

/** A PDF with page streaming is a comic to the server, so it is left to the comics side. */
export const isBook = (book: OpdsPublication): boolean =>
  book.files.some((file) => file.kind === "epub") ||
  (!isComic(book) && book.files.some((file) => file.kind === "pdf"));

export function makeOpdsClient(
  server: OwnServer,
  access: { secret?: () => string | null; addressKey?: string } = {},
) {
  const secret = access.secret ?? (() => ownServerSecret(server.id));
  const origin = new URL(server.baseUrl).origin;
  const real = (url: string) =>
    access.addressKey
      ? url.replaceAll(ADDRESS_KEY, access.addressKey)
      : ownServerAddress(server, url);
  const safe = (url: string) =>
    access.addressKey
      ? url.replaceAll(access.addressKey, ADDRESS_KEY)
      : ownServerSafeAddress(server, url);
  const headers = () => ownServerHeaders(server, secret());

  const fetchText = async (url: string, accept: string): Promise<{ text: string; url: string }> => {
    const response = await serverFile(
      origin,
      real(url),
      { Accept: accept, ...headers() },
      { timeoutMs: FEED_TIMEOUT_MS, limit: FEED_LIMIT },
    );
    const landed = response.headers.get("x-harbor-final-url") || response.url || real(url);
    // The key is taken out of the text as well, so no link in it can be saved with the key.
    return { text: safe(await response.text()), url: safe(landed) };
  };

  const feed = (url: string, fresh = false): Promise<OpdsFeed> => {
    const key = `${server.id}\n${url}`;
    const known = feeds.get(key);
    if (known && !fresh && Date.now() - known.at < FEED_TTL_MS) return known.feed;
    const pending = fetchText(url, FEED_ACCEPT).then((got) => parseOpdsFeed(got.text, got.url));
    feeds.delete(key);
    feeds.set(key, { at: Date.now(), feed: pending });
    while (feeds.size > FEED_KEEP) feeds.delete(feeds.keys().next().value!);
    pending.catch(() => {
      if (feeds.get(key)?.feed === pending) feeds.delete(key);
    });
    return pending;
  };

  /** Where to search, or undefined when the catalog has no search of its own. */
  const searchUrl = async (query: string): Promise<string | undefined> => {
    const root = await feed(server.baseUrl);
    let template = root.searchTemplate;
    if (!template && root.searchDescription) {
      const got = await fetchText(
        root.searchDescription,
        "application/opensearchdescription+xml, application/xml;q=0.8, */*;q=0.5",
      ).catch(() => null);
      template = got ? parseOpenSearch(got.text, got.url) : undefined;
    }
    return template ? fillSearch(template, query) : undefined;
  };

  type Stop = { url: string; depth: number };

  /**
   * Catalogs are folders inside folders, and the screens want one long list. This walks down the
   * folders a few at a time as the person scrolls, and never opens the same address twice.
   */
  const crawl = <T>(
    start: Stop,
    take: (feed: OpdsFeed, stop: Stop, open: (url: string) => Promise<OpdsFeed>) => Promise<{
      items: T[];
      follow: OpdsFolder[];
    }>,
  ): PageLoader<T> => {
    const stack: Stop[] = [start];
    const visited = new Set<string>();
    let first = true;
    let step = 0;
    return async () => {
      while (stack.length) {
        const stop = stack[stack.length - 1];
        if (visited.has(stop.url)) {
          stack.pop();
          continue;
        }
        let items: T[] = [];
        try {
          const here = await feed(stop.url, first);
          const found = await take(here, stop, feed);
          items = found.items;
          stack.pop();
          visited.add(stop.url);
          if (stop.depth < MAX_DEPTH)
            for (const folder of [...found.follow].reverse())
              stack.push({ url: folder.url, depth: stop.depth + 1 });
          if (here.next) stack.push({ url: here.next, depth: stop.depth });
        } catch (error) {
          // One broken shelf should not hide the others, but a broken front door is an error.
          if (first) throw error;
          stack.pop();
          visited.add(stop.url);
        }
        first = false;
        step += 1;
        return { items, next: stack.length ? step : undefined };
      }
      return { items: [] };
    };
  };

  return {
    feed,
    searchUrl,

    /** Every EPUB and PDF from an address down. */
    books(from = server.baseUrl, keep: (book: OpdsPublication) => boolean = () => true) {
      const seen = new Set<string>();
      return crawl<OpdsPublication>({ url: from, depth: 0 }, async (here) => ({
        items: here.publications.filter((book) => {
          const key = book.files[0]?.url ?? book.id;
          if (!isBook(book) || seen.has(key) || !keep(book)) return false;
          seen.add(key);
          return true;
        }),
        follow: here.folders,
      }));
    },

    /**
     * Comics from an address down. A folder that directly holds comics is one title with those
     * comics as its chapters. The front page is never read that way, because its folders are
     * things like "Latest" and "All".
     */
    comics(from = server.baseUrl, depth = 0, keep: (title: string) => boolean = () => true) {
      const seen = new Set<string>();
      return crawl<OpdsTitle>({ url: from, depth }, async (here, stop, open) => {
        const items: OpdsTitle[] = [];
        for (const book of here.publications) {
          if (!isComic(book) || !keep(book.title)) continue;
          const key = book.stream?.url ?? book.manifest ?? book.files[0]?.url ?? book.id;
          if (seen.has(key)) continue;
          seen.add(key);
          items.push({ kind: "book", book });
        }
        if (stop.depth > 0 && here.folders.length) {
          // Looking inside one or two folders says what all the folders beside them are.
          for (const folder of here.folders.slice(0, 2)) {
            const inside = await open(folder.url).catch(() => null);
            if (!inside) continue;
            if (inside.publications.some(isComic)) {
              for (const title of here.folders) {
                if (seen.has(title.url) || !keep(title.title)) continue;
                seen.add(title.url);
                items.push({ kind: "folder", folder: title });
              }
              return { items, follow: [] };
            }
            if (inside.folders.length) break;
          }
        }
        return { items, follow: here.folders };
      });
    },

    /** Everything readable inside a folder, through its pages and the folders right below it. */
    async chapters(url: string): Promise<{ title: string; books: OpdsPublication[] }> {
      const books: OpdsPublication[] = [];
      const visited = new Set<string>();
      let title = "";
      const walk = async (address: string, depth: number): Promise<void> => {
        let next: string | undefined = address;
        while (next && !visited.has(next) && visited.size < 120) {
          visited.add(next);
          const here: OpdsFeed = await feed(next);
          if (!title) title = here.title;
          books.push(...here.publications.filter(isComic));
          if (depth < 2) for (const folder of here.folders) await walk(folder.url, depth + 1);
          next = here.next;
        }
      };
      await walk(url, 0);
      return { title, books };
    },

    async manifestPages(url: string): Promise<string[]> {
      const got = await fetchText(url, "application/divina+json, application/json;q=0.8, */*;q=0.5");
      return parsePageManifest(got.text, got.url);
    },

    async file(url: string, signal?: AbortSignal): Promise<Uint8Array> {
      const response = await serverFile(origin, real(url), headers(), { signal });
      return new Uint8Array(await response.arrayBuffer());
    },

    headersFor: (url: string) => (url.startsWith(`${origin}/`) ? headers() : {}),

    /**
     * Checks the address and gives back the one to keep. People often paste the front page of the
     * site, so a feed that the page points at, or the usual /opds, is tried as well.
     */
    async test(): Promise<string> {
      const response = await serverFile(
        origin,
        real(server.baseUrl),
        { Accept: FEED_ACCEPT, ...headers() },
        { timeoutMs: FEED_TIMEOUT_MS, limit: FEED_LIMIT },
      ).catch((error: unknown) => {
        if (error instanceof OwnServerError && error.problem === "not-found") return null;
        throw error;
      });
      if (response) {
        const landed = response.headers.get("x-harbor-final-url") || response.url || real(server.baseUrl);
        const text = await response.text();
        try {
          parseOpdsFeed(text, landed);
          return safe(landed);
        } catch {
          const link = [...text.matchAll(/<link\b[^>]*>/gi)]
            .map(([tag]) => tag)
            .find((tag) => /atom\+xml[^"']*opds|opds\+json/i.test(tag));
          const href = link && /href=["']([^"']+)["']/i.exec(link)?.[1];
          const found = href ? new URL(href.replace(/&amp;/g, "&"), landed).href : undefined;
          if (found) {
            const got = await fetchText(safe(found), FEED_ACCEPT).catch(() => null);
            if (got && isFeed(got.text, got.url)) return got.url;
          }
        }
      }
      const guess = new URL("/opds", server.baseUrl).href;
      if (new URL(server.baseUrl).pathname === "/") {
        try {
          const got = await fetchText(guess, FEED_ACCEPT);
          if (isFeed(got.text, got.url)) return got.url;
        } catch (error) {
          if (error instanceof OwnServerError && error.problem === "wrong-login") throw error;
        }
      }
      throw new OwnServerError("wrong-server");
    },
  };
}

function isFeed(text: string, url: string): boolean {
  try {
    parseOpdsFeed(text, url);
    return true;
  } catch {
    return false;
  }
}

/** Drops remembered feeds, so a refresh really asks the server again. */
export function forgetOpdsFeeds(serverId: string): void {
  for (const key of [...feeds.keys()]) if (key.startsWith(`${serverId}\n`)) feeds.delete(key);
}

export type OpdsClient = ReturnType<typeof makeOpdsClient>;
