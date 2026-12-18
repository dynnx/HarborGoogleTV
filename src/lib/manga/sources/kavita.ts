import { t } from "@/lib/i18n";
import { registerServerPageHeaders } from "@/lib/manga/plugins/adapter";
import {
  MANGA_PAGE,
  type MangaChapter,
  type MangaProvider,
  type MangaSummary,
} from "@/lib/manga/types";
import { separateVolumes } from "@/lib/own-servers/chapters";
import {
  KavitaFormat,
  KavitaLibraryType,
  kavitaChapterId,
  kavitaRows,
  makeKavitaClient,
  readKavitaChapterId,
  type KavitaSeries,
} from "@/lib/own-servers/kavita";
import { createPagedLists, type PageLoader } from "@/lib/own-servers/paged-lists";
import { subscribeOwnServers, type OwnServer } from "@/lib/own-servers/store";

const lists = createPagedLists<MangaSummary>();
subscribeOwnServers(() => lists.clear());

// Book and light novel libraries belong to the eBooks side.
const COMIC_LIBRARIES: number[] = [
  KavitaLibraryType.manga,
  KavitaLibraryType.comic,
  KavitaLibraryType.image,
  KavitaLibraryType.comicVine,
];
const COMIC_FORMATS: number[] = [
  KavitaFormat.image,
  KavitaFormat.archive,
  KavitaFormat.unknown,
  KavitaFormat.pdf,
];
const STATUS = ["ongoing", "hiatus", "completed", "cancelled", "completed"];

export function makeKavitaProvider(server: OwnServer): MangaProvider {
  const client = makeKavitaClient(server);
  const libraries = async () =>
    (await client.libraries()).filter((library) => COMIC_LIBRARIES.includes(library.type));

  const summary = (series: KavitaSeries): MangaSummary => {
    const others = [series.localizedName, series.originalName].filter(
      (name): name is string => !!name && name !== series.name,
    );
    return {
      id: String(series.id),
      title: series.name,
      altTitle: others[0],
      altTitles: others.length ? [...new Set(others)] : undefined,
      cover: client.seriesCover(series.id),
    };
  };

  const pages = (search?: string, libraryId?: string): PageLoader<MangaSummary> => {
    let libraryIds: number[] | undefined = libraryId ? [Number(libraryId)] : undefined;
    return async (cursor) => {
      libraryIds ??= (await libraries()).map((library) => library.id);
      if (!libraryIds.length) return { items: [] };
      const page = Number(cursor ?? 1);
      const found = await client.series({
        page,
        size: MANGA_PAGE,
        search,
        libraryIds,
        formats: COMIC_FORMATS,
      });
      return {
        items: found.filter((series) => COMIC_FORMATS.includes(series.format)).map(summary),
        next: found.length < MANGA_PAGE ? undefined : page + 1,
      };
    };
  };

  const list = (offset: number, search?: string, libraryId?: string) =>
    lists.read(JSON.stringify([server.id, search, libraryId]), offset, MANGA_PAGE, () =>
      pages(search, libraryId),
    );

  return {
    id: "kavita",
    name: server.name,
    popular: (offset, tagId) => list(offset, undefined, tagId),
    search: (query, offset, tagId) => list(offset, query.trim() || undefined, tagId),
    detail: async (id) => {
      const [series, about] = await Promise.all([
        client.seriesById(Number(id)),
        client.metadata(Number(id)).catch(() => null),
      ]);
      return {
        ...summary(series),
        description: about?.summary?.replace(/<[^>]+>/g, " ").trim() || undefined,
        year: about?.releaseYear || undefined,
        status: STATUS[about?.publicationStatus ?? -1],
        author: about?.writers?.map((writer) => writer.name).join(", ") || undefined,
      };
    },
    chapters: async (id) => {
      const [series, detail, about] = await Promise.all([
        client.seriesById(Number(id)),
        client.detail(Number(id)),
        client.metadata(Number(id)).catch(() => null),
      ]);
      return separateVolumes(
        kavitaRows(detail)
          .filter((row) => row.chapter.files?.[0]?.format !== KavitaFormat.epub)
          .map(({ chapter, number, volume, title, kind }): MangaChapter => {
            const read = chapter.pages > 0 && chapter.pagesRead >= chapter.pages;
            return {
              id: kavitaChapterId({
                library: series.libraryId,
                series: series.id,
                volume: chapter.volumeId,
                chapter: chapter.id,
              }),
              chapter: kind === "chapter" ? (number ?? null) : null,
              volume,
              title:
                title ??
                (kind === "volume" && volume
                  ? t("Volume {n}", { n: volume })
                  : kind === "special"
                    ? t("Special")
                    : undefined),
              pages: chapter.pages,
              language: chapter.language || about?.language || "en",
              publishAt: realDate(chapter.releaseDate),
              serverRead: read,
              serverPage: !read && chapter.pagesRead > 0 ? chapter.pagesRead : undefined,
            };
          }),
      );
    },
    pageUrls: async (chapterId) => {
      const ref = readKavitaChapterId(chapterId);
      if (!ref) return [];
      const urls = await client.pageUrls(ref.chapter);
      const headers = await client.signedHeaders();
      for (const url of urls) registerServerPageHeaders(url, headers);
      return urls;
    },
    tags: async () =>
      (await libraries()).map((library) => ({
        id: String(library.id),
        name: library.name,
        group: "library",
      })),
  };
}

/** Kavita writes the year 1 for "no date". */
function realDate(value?: string | null): string | undefined {
  return value && Number(value.slice(0, 4)) > 1 ? value : undefined;
}
