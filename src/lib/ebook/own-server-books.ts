import {
  KavitaFormat,
  KavitaLibraryType,
  kavitaRows,
  makeKavitaClient,
  type KavitaSeries,
} from "@/lib/own-servers/kavita";
import { makeKomgaClient, type KomgaBook } from "@/lib/own-servers/komga";
import { isBook, makeOpdsClient } from "@/lib/own-servers/opds";
import type { OpdsPublication } from "@/lib/own-servers/opds-feed";
import { createPagedLists, type PageLoader } from "@/lib/own-servers/paged-lists";
import { subscribeOwnServers, type OwnServer } from "@/lib/own-servers/store";

export type ServerBook = {
  id: string;
  title: string;
  authors: string[];
  description: string;
  subjects: string[];
  cover?: string;
  year?: number;
};

/** One file of a book. The id says what it is, so a saved chapter can open it again later. */
export type ServerBookFile = { id: string; kind: "epub" | "pdf"; volume?: string };

export type ServerShelf = {
  list(offset: number, query?: string): Promise<ServerBook[]>;
  detail(id: string): Promise<ServerBook | null>;
  files(id: string): Promise<ServerBookFile[]>;
  download(fileId: string): Promise<Uint8Array>;
};

const PAGE = 48;
const lists = createPagedLists<ServerBook>();
// What a feed said about a book is only in the feed, so it is kept for the page of that book.
const opdsBooks = new Map<string, ServerBook>();
const OPDS_BOOKS_KEPT = 2000;
subscribeOwnServers(() => lists.clear());

export const fileKind = (fileId: string): "epub" | "pdf" =>
  fileId.startsWith("pdf|") ? "pdf" : "epub";
const fileRef = (fileId: string) => fileId.slice(fileId.indexOf("|") + 1);

function komgaShelf(server: OwnServer): ServerShelf {
  const client = makeKomgaClient(server);
  const summary = (book: KomgaBook): ServerBook => ({
    id: book.id,
    title: book.metadata.title || book.name,
    authors: [
      ...new Set(
        (book.metadata.authors ?? [])
          .filter((author) => /writer|author/i.test(author.role))
          .map((author) => author.name),
      ),
    ],
    description: book.metadata.summary ?? "",
    subjects: book.metadata.tags ?? [],
    cover: client.bookCover(book.id),
    year: Number(book.metadata.releaseDate?.slice(0, 4)) || undefined,
  });
  return {
    list: (offset, query) =>
      lists.read(JSON.stringify([server.id, query]), offset, PAGE, () => async (cursor) => {
        const page = Number(cursor ?? 0);
        const got = await client.books({ page, size: PAGE, search: query });
        return { items: got.content.map(summary), next: got.last ? undefined : page + 1 };
      }),
    detail: async (id) => summary(await client.book(id)),
    files: async (id) => [{ id: `epub|${id}`, kind: "epub" }],
    download: (fileId) => client.file(fileRef(fileId)),
  };
}

const BOOK_LIBRARIES: number[] = [KavitaLibraryType.book, KavitaLibraryType.lightNovel];

function kavitaShelf(server: OwnServer): ServerShelf {
  const client = makeKavitaClient(server);
  const summary = (series: KavitaSeries): ServerBook => ({
    id: String(series.id),
    title: series.name,
    authors: [],
    description: "",
    subjects: [],
    cover: client.seriesCover(series.id),
  });
  const pages = (query?: string): PageLoader<ServerBook> => {
    let bookLibraries: Set<number> | undefined;
    return async (cursor) => {
      bookLibraries ??= new Set(
        (await client.libraries())
          .filter((library) => BOOK_LIBRARIES.includes(library.type))
          .map((library) => library.id),
      );
      const page = Number(cursor ?? 1);
      const found = await client.series({
        page,
        size: PAGE,
        search: query,
        formats: [KavitaFormat.epub, KavitaFormat.pdf],
      });
      return {
        // A PDF in a comic library is read with the comics.
        items: found
          .filter(
            (series) =>
              series.format === KavitaFormat.epub ||
              (series.format === KavitaFormat.pdf && bookLibraries!.has(series.libraryId)),
          )
          .map(summary),
        next: found.length < PAGE ? undefined : page + 1,
      };
    };
  };
  return {
    list: (offset, query) =>
      lists.read(JSON.stringify([server.id, query]), offset, PAGE, () => pages(query)),
    detail: async (id) => {
      const [series, about] = await Promise.all([
        client.seriesById(Number(id)),
        client.metadata(Number(id)).catch(() => null),
      ]);
      return {
        ...summary(series),
        authors: about?.writers?.map((writer) => writer.name) ?? [],
        description: about?.summary?.replace(/<[^>]+>/g, " ").trim() ?? "",
        subjects: about?.genres?.map((genre) => genre.title) ?? [],
        year: about?.releaseYear || undefined,
      };
    },
    files: async (id) =>
      kavitaRows(await client.detail(Number(id))).flatMap((row): ServerBookFile[] => {
        const format = row.chapter.files?.[0]?.format;
        if (format !== KavitaFormat.epub && format !== KavitaFormat.pdf) return [];
        const kind = format === KavitaFormat.pdf ? "pdf" : "epub";
        return [{ id: `${kind}|${row.chapter.id}`, kind, volume: row.volume ?? row.number }];
      }),
    download: (fileId) => client.file(Number(fileRef(fileId)), fileKind(fileId)),
  };
}

function opdsShelf(server: OwnServer): ServerShelf {
  const client = makeOpdsClient(server);
  const summary = (book: OpdsPublication): ServerBook => {
    const file =
      book.files.find((item) => item.kind === "epub") ??
      book.files.find((item) => item.kind === "pdf")!;
    // A feed cannot be asked for one book, so what is needed to open it is in the id.
    const id = [file.kind, file.url, book.title, book.authors.join(", "), book.cover ?? ""]
      .map(encodeURIComponent)
      .join("|");
    const made: ServerBook = {
      id,
      title: book.title,
      authors: book.authors,
      description: book.description,
      subjects: book.subjects,
      cover: book.cover,
      year: book.year,
    };
    opdsBooks.delete(id);
    opdsBooks.set(id, made);
    while (opdsBooks.size > OPDS_BOOKS_KEPT) opdsBooks.delete(opdsBooks.keys().next().value!);
    return made;
  };
  const unpack = (id: string) => {
    const [kind, url, title, authors, cover] = id.split("|").map(decodeURIComponent);
    return { kind: kind === "pdf" ? ("pdf" as const) : ("epub" as const), url, title, authors, cover };
  };
  const pages = (query?: string): PageLoader<ServerBook> => {
    let load: PageLoader<OpdsPublication> | undefined;
    return async (cursor) => {
      if (!load) {
        const address = query ? await client.searchUrl(query) : undefined;
        const words = query?.toLowerCase() ?? "";
        load =
          !query || address
            ? client.books(address)
            : client.books(undefined, (book) =>
                `${book.title} ${book.authors.join(" ")}`.toLowerCase().includes(words),
              );
      }
      const page = await load(cursor);
      return { items: page.items.filter(isBook).map(summary), next: page.next };
    };
  };
  return {
    list: (offset, query) =>
      lists.read(JSON.stringify([server.id, query]), offset, PAGE, () => pages(query)),
    detail: async (id) => {
      const known = opdsBooks.get(id);
      if (known) return known;
      const { title, authors, cover } = unpack(id);
      return {
        id,
        title,
        authors: authors ? authors.split(", ") : [],
        description: "",
        subjects: [],
        cover: cover || undefined,
      };
    },
    files: async (id) => {
      const { kind, url } = unpack(id);
      return url ? [{ id: `${kind}|${url}`, kind }] : [];
    },
    download: (fileId) => client.file(fileRef(fileId)),
  };
}

export function serverShelf(server: OwnServer): ServerShelf | null {
  if (server.kind === "komga") return komgaShelf(server);
  if (server.kind === "kavita") return kavitaShelf(server);
  return server.kind === "opds" ? opdsShelf(server) : null;
}
