import { registerServerPageHeaders } from "@/lib/manga/plugins/adapter";
import {
  MANGA_PAGE,
  type MangaChapter,
  type MangaProvider,
  type MangaSummary,
} from "@/lib/manga/types";
import { separateVolumes } from "@/lib/own-servers/chapters";
import { makeKomgaClient, type KomgaBook, type KomgaSeries } from "@/lib/own-servers/komga";
import { createPagedLists, type PageLoader } from "@/lib/own-servers/paged-lists";
import { subscribeOwnServers, type OwnServer } from "@/lib/own-servers/store";

const lists = createPagedLists<MangaSummary>();
subscribeOwnServers(() => lists.clear());

const STATUS: Record<string, string> = {
  ENDED: "completed",
  ONGOING: "ongoing",
  ABANDONED: "cancelled",
  HIATUS: "hiatus",
};

/** An EPUB made of pictures has pages. Any other EPUB is a book and is read on the eBooks side. */
export const komgaHasPages = (book: KomgaBook): boolean =>
  book.media.mediaProfile !== "EPUB" || book.media.epubDivinaCompatible === true;

export function makeKomgaProvider(server: OwnServer): MangaProvider {
  const client = makeKomgaClient(server);

  const summary = (series: KomgaSeries): MangaSummary => {
    const writers = (series.booksMetadata?.authors ?? []).filter((author) =>
      /writer|author/i.test(author.role),
    );
    const year = Number(series.booksMetadata?.releaseDate?.slice(0, 4));
    const others = (series.metadata.alternateTitles ?? []).map((other) => other.title);
    return {
      id: series.id,
      title: series.metadata.title || series.name,
      altTitle: others[0],
      altTitles: others.length ? others : undefined,
      cover: client.seriesCover(series.id),
      year: year > 0 ? year : undefined,
      status: STATUS[series.metadata.status ?? ""],
      description: series.metadata.summary || series.booksMetadata?.summary || undefined,
      author: [...new Set(writers.map((writer) => writer.name))].join(", ") || undefined,
    };
  };

  const pages =
    (search?: string, libraryId?: string): PageLoader<MangaSummary> =>
    async (cursor) => {
      const page = Number(cursor ?? 0);
      const got = await client.series({ page, size: MANGA_PAGE, search, libraryId });
      const novels = await client
        .textOnlySeries(got.content)
        .catch(() => new Set<string>());
      return {
        items: got.content.filter((series) => !novels.has(series.id)).map(summary),
        next: got.last ? undefined : page + 1,
      };
    };

  const list = (offset: number, search?: string, libraryId?: string) =>
    lists.read(JSON.stringify([server.id, search, libraryId]), offset, MANGA_PAGE, () =>
      pages(search, libraryId),
    );

  return {
    id: "komga",
    name: server.name,
    popular: (offset, tagId) => list(offset, undefined, tagId),
    search: (query, offset, tagId) => list(offset, query.trim() || undefined, tagId),
    detail: async (id) => summary(await client.seriesById(id)),
    chapters: async (id) => {
      const [books, series] = await Promise.all([
        client.seriesBooks(id),
        client.seriesById(id).catch(() => null),
      ]);
      return separateVolumes(
        books.filter(komgaHasPages).map((book): MangaChapter => {
          const title = book.metadata.title || book.name;
          return {
            id: book.id,
            chapter: book.oneshot ? null : book.metadata.number || null,
            title,
            pages: book.media.pagesCount,
            language: series?.metadata.language || "en",
            publishAt: book.metadata.releaseDate || undefined,
            serverRead: book.readProgress?.completed === true,
            serverPage: book.readProgress ? Math.max(0, book.readProgress.page - 1) : undefined,
          };
        }),
      );
    },
    pageUrls: async (chapterId) => {
      const urls = await client.pageUrls(chapterId);
      for (const url of urls) registerServerPageHeaders(url, client.headers());
      return urls;
    },
    tags: async () =>
      (await client.libraries()).map((library) => ({
        id: library.id,
        name: library.name,
        group: "library",
      })),
  };
}
