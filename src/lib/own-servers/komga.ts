import { OwnServerError } from "./errors";
import { ownServerHeaders, ownServerSecret, type OwnServer } from "./store";
import { readReply, serverFile, serverRequest, type ServerRequest } from "./transport";

export type KomgaPage<T> = {
  content: T[];
  totalElements: number;
  number: number;
  size: number;
  last: boolean;
};

export type KomgaSeries = {
  id: string;
  libraryId: string;
  name: string;
  booksCount: number;
  booksReadCount: number;
  oneshot?: boolean;
  metadata: {
    title: string;
    summary?: string;
    status?: string;
    genres?: string[];
    publisher?: string;
    language?: string;
    ageRating?: number | null;
    alternateTitles?: { label: string; title: string }[];
  };
  booksMetadata?: {
    authors?: { name: string; role: string }[];
    releaseDate?: string | null;
    summary?: string;
  };
};

export type KomgaBook = {
  id: string;
  seriesId: string;
  seriesTitle: string;
  libraryId: string;
  name: string;
  number: number;
  oneshot?: boolean;
  media: {
    status: string;
    mediaType: string;
    mediaProfile: string;
    epubDivinaCompatible?: boolean;
    pagesCount: number;
  };
  metadata: {
    title: string;
    number: string;
    numberSort: number;
    summary?: string;
    releaseDate?: string | null;
    authors?: { name: string; role: string }[];
    tags?: string[];
  };
  readProgress?: { page: number; completed: boolean } | null;
};

export type KomgaPageInfo = { number: number; fileName: string; mediaType: string };

/** What every browser view in the app can draw. Anything else is converted by Komga. */
const DRAWABLE = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

export function makeKomgaClient(server: OwnServer, secret = () => ownServerSecret(server.id)) {
  const request = async <T>(path: string, init: ServerRequest = {}): Promise<T> =>
    readReply<T>(
      await serverRequest(server.baseUrl, path, {
        ...init,
        headers: { ...ownServerHeaders(server, secret()), ...init.headers },
      }),
    );

  return {
    async test(): Promise<void> {
      let me: { id?: unknown; email?: unknown } | null;
      try {
        me = await request("api/v2/users/me");
      } catch (error) {
        // Every Komga has this address, so a missing page means it is some other program.
        if (error instanceof OwnServerError && error.problem === "not-found")
          throw new OwnServerError("wrong-server");
        // Most servers answer 401 to strangers. Only Komga can say whether it was set up.
        if (error instanceof OwnServerError && error.problem === "wrong-login") {
          const claim = await request<{ isClaimed?: unknown }>("api/v1/claim").catch(() => null);
          if (typeof claim?.isClaimed !== "boolean") throw new OwnServerError("wrong-server");
        }
        throw error;
      }
      if (!me || typeof me.id !== "string" || typeof me.email !== "string")
        throw new OwnServerError("wrong-server");
    },

    libraries: () => request<{ id: string; name: string }[]>("api/v1/libraries"),

    series(options: { page: number; size: number; search?: string; libraryId?: string }) {
      const query = new URLSearchParams({
        page: String(options.page),
        size: String(options.size),
        deleted: "false",
      });
      if (options.search) query.set("search", options.search);
      else query.set("sort", "metadata.titleSort,asc");
      if (options.libraryId) query.set("library_id", options.libraryId);
      return request<KomgaPage<KomgaSeries>>(`api/v1/series?${query}`);
    },

    /** Which of these series hold only EPUB books, so the comics side can leave them out. */
    async textOnlySeries(series: KomgaSeries[]): Promise<Set<string>> {
      if (!series.length) return new Set();
      const books = await request<KomgaPage<KomgaBook>>("api/v1/books/list?unpaged=true", {
        method: "POST",
        body: {
          condition: {
            allOf: [
              { mediaProfile: { operator: "is", value: "EPUB" } },
              { deleted: { operator: "isFalse" } },
              { anyOf: series.map(({ id }) => ({ seriesId: { operator: "is", value: id } })) },
            ],
          },
        },
      });
      const count = new Map<string, number>();
      for (const book of books.content)
        if (!book.media.epubDivinaCompatible)
          count.set(book.seriesId, (count.get(book.seriesId) ?? 0) + 1);
      return new Set(
        series.filter(({ id, booksCount }) => (count.get(id) ?? 0) >= booksCount && booksCount > 0)
          .map(({ id }) => id),
      );
    },

    seriesById: (id: string) =>
      request<KomgaSeries>(`api/v1/series/${encodeURIComponent(id)}`),

    async seriesBooks(id: string): Promise<KomgaBook[]> {
      const page = await request<KomgaPage<KomgaBook>>(
        `api/v1/series/${encodeURIComponent(id)}/books?unpaged=true&sort=metadata.numberSort,asc`,
      );
      return page.content;
    },

    /** Books made of text. Everything else in Komga is pages and belongs with the comics. */
    books(options: { page: number; size: number; search?: string }) {
      const query = new URLSearchParams({
        page: String(options.page),
        size: String(options.size),
      });
      if (!options.search) query.set("sort", "metadata.title,asc");
      return request<KomgaPage<KomgaBook>>(`api/v1/books/list?${query}`, {
        method: "POST",
        body: {
          condition: {
            allOf: [
              { mediaProfile: { operator: "is", value: "EPUB" } },
              { deleted: { operator: "isFalse" } },
            ],
          },
          ...(options.search ? { fullTextSearch: options.search } : {}),
        },
      });
    },

    book: (id: string) => request<KomgaBook>(`api/v1/books/${encodeURIComponent(id)}`),

    async pageUrls(bookId: string): Promise<string[]> {
      const id = encodeURIComponent(bookId);
      const pages = await request<KomgaPageInfo[]>(`api/v1/books/${id}/pages`);
      return pages.map(
        (page) =>
          `${server.baseUrl}/api/v1/books/${id}/pages/${page.number}${
            DRAWABLE.has(page.mediaType) ? "" : "?convert=jpeg"
          }`,
      );
    },

    async saveProgress(bookId: string, page: number, completed: boolean): Promise<void> {
      await request(`api/v1/books/${encodeURIComponent(bookId)}/read-progress`, {
        method: "PATCH",
        body: completed ? { completed: true } : { page, completed: false },
      });
    },

    async file(bookId: string): Promise<Uint8Array> {
      const response = await serverFile(
        new URL(server.baseUrl).origin,
        `${server.baseUrl}/api/v1/books/${encodeURIComponent(bookId)}/file`,
        ownServerHeaders(server, secret()),
      );
      return new Uint8Array(await response.arrayBuffer());
    },
    seriesCover: (id: string) =>
      `${server.baseUrl}/api/v1/series/${encodeURIComponent(id)}/thumbnail`,
    bookCover: (id: string) =>
      `${server.baseUrl}/api/v1/books/${encodeURIComponent(id)}/thumbnail`,
    headers: () => ownServerHeaders(server, secret()),
  };
}

export type KomgaClient = ReturnType<typeof makeKomgaClient>;
