import { registerServerPageHeaders } from "@/lib/manga/plugins/adapter";
import {
  MANGA_PAGE,
  type MangaChapter,
  type MangaProvider,
  type MangaSummary,
} from "@/lib/manga/types";
import { numbersInTitle, separateVolumes } from "@/lib/own-servers/chapters";
import { makeOpdsClient, type OpdsTitle } from "@/lib/own-servers/opds";
import type { OpdsFolder, OpdsPublication } from "@/lib/own-servers/opds-feed";
import { createPagedLists, type PageLoader } from "@/lib/own-servers/paged-lists";
import { ownServer, subscribeOwnServers, type OwnServer } from "@/lib/own-servers/store";

const lists = createPagedLists<MangaSummary>();
// Comics that had to be downloaded whole. Two are kept, the one being read and the one before it.
const archives = new Map<string, Promise<string[]>>();
const ARCHIVES_KEPT = 2;
subscribeOwnServers(() => lists.clear());

const PAGE_WIDTH = "1600";

type BookRef = {
  title: string;
  count: number;
  stream?: string;
  manifest?: string;
  cbz?: string;
  cover?: string;
};
type Ref = ({ kind: "book" } & BookRef) | { kind: "folder"; title: string; url: string; cover?: string };

// A feed has no way to ask for one title again, so everything needed to open it is in its id.
const pack = (...parts: (string | number | undefined)[]) =>
  parts.map((part) => encodeURIComponent(String(part ?? ""))).join("|");

const bookId = (book: OpdsPublication) =>
  pack(
    "b",
    book.title,
    book.stream?.count ?? 0,
    book.stream?.url,
    book.manifest,
    book.files.find((file) => file.kind === "cbz")?.url,
    book.cover,
  );
const folderId = (folder: OpdsFolder) => pack("f", folder.title, folder.url, folder.cover);

function unpack(id: string): Ref | null {
  let parts: string[];
  try {
    parts = id.split("|").map(decodeURIComponent);
  } catch {
    return null;
  }
  if (parts[0] === "f" && parts[2])
    return { kind: "folder", title: parts[1], url: parts[2], cover: parts[3] || undefined };
  if (parts[0] === "b")
    return {
      kind: "book",
      title: parts[1],
      count: Number(parts[2]) || 0,
      stream: parts[3] || undefined,
      manifest: parts[4] || undefined,
      cbz: parts[5] || undefined,
      cover: parts[6] || undefined,
    };
  return null;
}

const summary = (title: OpdsTitle): MangaSummary =>
  title.kind === "folder"
    ? { id: folderId(title.folder), title: title.folder.title, cover: title.folder.cover }
    : {
        id: bookId(title.book),
        title: title.book.title,
        cover: title.book.cover,
        year: title.book.year,
        description: title.book.description || undefined,
        author: title.book.authors.join(", ") || undefined,
      };

function chapterOf(book: OpdsPublication, series: string): MangaChapter {
  const { chapter, volume } = numbersInTitle(book.title, series);
  const count = book.stream?.count ?? 0;
  const lastRead = book.stream?.lastRead ?? 0;
  return {
    id: bookId(book),
    chapter,
    volume,
    title: book.title,
    pages: count || 1,
    language: book.language || "en",
    serverRead: count > 0 && lastRead >= count,
    serverPage: lastRead > 0 && lastRead < count ? lastRead - 1 : undefined,
  };
}

const MIME: Record<string, string> = {
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
};

async function archivePages(
  key: string,
  download: () => Promise<Uint8Array>,
): Promise<string[]> {
  let pending = archives.get(key);
  if (!pending) {
    pending = (async () => {
      const { readCbzImages } = await import("./cbz");
      const images = await readCbzImages(await download());
      return images
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .map((image) => {
          const type = MIME[image.name.toLowerCase().split(".").pop() ?? ""] ?? "image/jpeg";
          return URL.createObjectURL(new Blob([image.data as BlobPart], { type }));
        });
    })();
    pending.catch(() => archives.delete(key));
  }
  archives.delete(key);
  archives.set(key, pending);
  while (archives.size > ARCHIVES_KEPT) {
    const [oldest, urls] = archives.entries().next().value!;
    archives.delete(oldest);
    void urls.then((list) => list.forEach((url) => URL.revokeObjectURL(url))).catch(() => {});
  }
  return pending;
}

export function makeOpdsProvider(server: OwnServer): MangaProvider {
  const client = makeOpdsClient(server);

  const titles = (load: PageLoader<OpdsTitle>): PageLoader<MangaSummary> => async (cursor) => {
    const page = await load(cursor);
    return { items: page.items.map(summary), next: page.next };
  };

  const searching = (query: string): PageLoader<MangaSummary> => {
    let load: PageLoader<MangaSummary> | undefined;
    return async (cursor) => {
      if (!load) {
        const address = await client.searchUrl(query);
        const words = query.toLowerCase();
        // Without a search of its own, the catalog is walked and matched by name.
        load = titles(
          address
            ? client.comics(address, 1)
            : client.comics(server.baseUrl, 0, (title) => title.toLowerCase().includes(words)),
        );
      }
      return load(cursor);
    };
  };

  return {
    id: "opds",
    name: server.name,
    requestTimeoutMs: 25_000,
    popular: (offset, tagId) =>
      lists.read(JSON.stringify([server.id, "browse", tagId]), offset, MANGA_PAGE, () =>
        titles(tagId ? client.comics(tagId, 1) : client.comics()),
      ),
    search: (query, offset) =>
      lists.read(JSON.stringify([server.id, "search", query.trim()]), offset, MANGA_PAGE, () =>
        query.trim() ? searching(query.trim()) : titles(client.comics()),
      ),
    detail: async (id) => {
      const ref = unpack(id);
      return ref ? { id, title: ref.title, cover: ref.cover } : null;
    },
    chapters: async (id) => {
      const ref = unpack(id);
      if (!ref) return [];
      if (ref.kind === "book")
        return [{ id, chapter: null, title: ref.title, pages: ref.count || 1, language: "en" }];
      const { title, books } = await client.chapters(ref.url);
      return separateVolumes(books.map((book) => chapterOf(book, ref.title || title)));
    },
    pageUrls: async (chapterId) => {
      const ref = unpack(chapterId);
      if (ref?.kind !== "book") return [];
      let urls: string[];
      if (ref.stream && ref.count > 0)
        urls = Array.from({ length: ref.count }, (_, page) =>
          ref
            .stream!.replace(/\{pageNumber\}/g, String(page))
            .replace(/\{maxWidth\}/g, PAGE_WIDTH),
        );
      else if (ref.manifest) urls = await client.manifestPages(ref.manifest);
      else if (ref.cbz)
        return archivePages(`${server.id}\n${ref.cbz}`, () => client.file(ref.cbz!));
      else return [];
      for (const url of urls) registerServerPageHeaders(url, client.headersFor(url));
      return urls;
    },
    tags: async () =>
      (await client.feed(server.baseUrl)).folders.map((folder) => ({
        id: folder.url,
        name: folder.title,
        group: "library",
      })),
  };
}

/** Frees the comics kept in memory when the server they came from is removed. */
subscribeOwnServers(() => {
  for (const [key, urls] of [...archives]) {
    if (ownServer(key.split("\n")[0])) continue;
    archives.delete(key);
    void urls.then((list) => list.forEach((url) => URL.revokeObjectURL(url))).catch(() => {});
  }
});
