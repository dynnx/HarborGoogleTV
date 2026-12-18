import { OwnServerError } from "./errors";
import { ownServerHeaders, ownServerSecret, type OwnServer } from "./store";
import { readReply, serverFile, serverRequest, type ServerRequest } from "./transport";

export const KavitaLibraryType = {
  manga: 0,
  comic: 1,
  book: 2,
  image: 3,
  lightNovel: 4,
  comicVine: 5,
} as const;
export const KavitaFormat = { image: 0, archive: 1, unknown: 2, epub: 3, pdf: 4 } as const;

export type KavitaLibrary = { id: number; name: string; type: number };
export type KavitaSeries = {
  id: number;
  name: string;
  originalName?: string | null;
  localizedName?: string | null;
  pages: number;
  pagesRead: number;
  format: number;
  libraryId: number;
  libraryName?: string | null;
};
export type KavitaFile = { filePath?: string | null; format: number; extension?: string | null };
export type KavitaChapter = {
  id: number;
  range?: string | null;
  number?: string | null;
  minNumber?: number;
  maxNumber?: number;
  sortOrder?: number;
  pages: number;
  pagesRead: number;
  isSpecial: boolean;
  title?: string | null;
  titleName?: string | null;
  summary?: string | null;
  volumeId: number;
  releaseDate?: string | null;
  language?: string | null;
  files?: KavitaFile[] | null;
};
export type KavitaVolume = {
  id: number;
  name?: string | null;
  minNumber?: number;
  maxNumber?: number;
  number?: number;
  chapters?: KavitaChapter[] | null;
};
export type KavitaDetail = {
  specials?: KavitaChapter[] | null;
  chapters?: KavitaChapter[] | null;
  volumes?: KavitaVolume[] | null;
  storylineChapters?: KavitaChapter[] | null;
  libraryType?: number;
};
export type KavitaMetadata = {
  summary?: string | null;
  genres?: { title: string }[] | null;
  writers?: { name: string }[] | null;
  releaseYear?: number;
  publicationStatus?: number;
  language?: string | null;
};

// Kavita uses a number nobody would pick for "this file has no chapter or volume number".
const NO_NUMBER = 100_000;

function shownNumber(min?: number, max?: number): string | undefined {
  if (min == null || !Number.isFinite(min) || Math.abs(min) >= NO_NUMBER) return undefined;
  return max != null && max > min && max < NO_NUMBER ? `${min}-${max}` : String(min);
}

const FILE_ENDING = /\.(?:cbz|cbr|cb7|cbt|zip|rar|7z|pdf|epub)$/i;

export type KavitaRow = {
  chapter: KavitaChapter;
  number?: string;
  volume?: string;
  /** Only when the file says more than its number does. */
  title?: string;
  kind: "chapter" | "volume" | "special";
};

/** Every readable part once, in reading order, with the number a person would call it by. */
export function kavitaRows(detail: KavitaDetail): KavitaRow[] {
  const rows: KavitaRow[] = [];
  const seen = new Set<number>();
  const specialIds = new Set((detail.specials ?? []).map((chapter) => chapter.id));
  const add = (chapter: KavitaChapter, volume?: KavitaVolume) => {
    if (seen.has(chapter.id)) return;
    seen.add(chapter.id);
    const special = chapter.isSpecial || specialIds.has(chapter.id);
    const volumeNumber = volume
      ? shownNumber(volume.minNumber ?? volume.number, volume.maxNumber)
      : undefined;
    const fallback = Number(chapter.number);
    const number = special
      ? undefined
      : shownNumber(
          chapter.minNumber ?? (Number.isFinite(fallback) ? fallback : undefined),
          chapter.maxNumber,
        );
    // Older versions write 0 for "a whole volume in one file".
    const wholeVolume = !!volumeNumber && volumeNumber !== "0" && (number == null || number === "0");
    const own = chapter.titleName?.trim();
    const fileName = (chapter.title || chapter.range || "").trim().replace(FILE_ENDING, "");
    rows.push({
      chapter,
      number: wholeVolume ? undefined : number,
      volume: volumeNumber && volumeNumber !== "0" ? volumeNumber : undefined,
      title: own || (special || (!number && !wholeVolume) ? fileName || undefined : undefined),
      kind: special ? "special" : wholeVolume ? "volume" : "chapter",
    });
  };
  const order = (a: KavitaChapter, b: KavitaChapter) =>
    (a.sortOrder ?? a.minNumber ?? 0) - (b.sortOrder ?? b.minNumber ?? 0);
  const volumes = [...(detail.volumes ?? [])].sort(
    (a, b) => (a.minNumber ?? a.number ?? 0) - (b.minNumber ?? b.number ?? 0),
  );
  const numbered = volumes.filter((v) => shownNumber(v.minNumber ?? v.number) !== undefined);
  for (const volume of numbered)
    for (const chapter of [...(volume.chapters ?? [])].sort(order))
      if (!chapter.isSpecial && !specialIds.has(chapter.id)) add(chapter, volume);
  const loose = [
    ...(detail.chapters ?? []),
    ...(detail.storylineChapters ?? []),
    ...volumes.flatMap((volume) => (numbered.includes(volume) ? [] : (volume.chapters ?? []))),
  ];
  for (const chapter of loose.sort(order))
    if (!chapter.isSpecial && !specialIds.has(chapter.id)) add(chapter);
  const specials = [
    ...(detail.specials ?? []),
    ...volumes.flatMap((volume) => volume.chapters ?? []),
    ...loose,
  ].filter((chapter) => chapter.isSpecial || specialIds.has(chapter.id));
  for (const chapter of specials.sort(order)) add(chapter);
  return rows;
}

export type KavitaRef = { library: number; series: number; volume: number; chapter: number };

export const kavitaChapterId = (ref: KavitaRef) =>
  `kv-${ref.library}-${ref.series}-${ref.volume}-${ref.chapter}`;

export function readKavitaChapterId(id: string): KavitaRef | null {
  const match = /^kv-(\d+)-(\d+)-(\d+)-(\d+)$/.exec(id);
  if (!match) return null;
  const [library, series, volume, chapter] = match.slice(1).map(Number);
  return { library, series, volume, chapter };
}

// A sign-in lasts for a while and is shared by everything that talks to the same server.
const signIns = new Map<string, Promise<string>>();

export function makeKavitaClient(server: OwnServer, secret = () => ownServerSecret(server.id)) {
  const key = () => secret() ?? "";
  const cacheKey = () => `${server.baseUrl}\n${key()}`;

  const authenticate = async (): Promise<string> => {
    const query = new URLSearchParams({ apiKey: key(), pluginName: "Harbor" });
    const reply = await serverRequest(server.baseUrl, `api/Plugin/authenticate?${query}`, {
      method: "POST",
      headers: ownServerHeaders(server, secret()),
    });
    const user = readReply<{ token?: unknown } | null>(reply);
    if (typeof user?.token !== "string" || !user.token) throw new OwnServerError("wrong-server");
    return user.token;
  };

  const token = (): Promise<string> => {
    const id = cacheKey();
    let pending = signIns.get(id);
    if (!pending) {
      pending = authenticate();
      signIns.set(id, pending);
      pending.catch(() => {
        if (signIns.get(id) === pending) signIns.delete(id);
      });
    }
    return pending;
  };

  const request = async <T>(path: string, init: ServerRequest = {}): Promise<T> => {
    const id = cacheKey();
    const used = token();
    const send = async (bearer: string) =>
      serverRequest(server.baseUrl, path, {
        ...init,
        headers: { Authorization: `Bearer ${bearer}`, ...init.headers },
      });
    let reply = await send(await used);
    if (reply.status === 401) {
      // The sign-in ran out. Several requests can notice at once, and only the first renews it.
      if (signIns.get(id) === used) signIns.delete(id);
      reply = await send(await token());
    }
    return readReply<T>(reply);
  };

  const signedHeaders = async () => ({
    ...ownServerHeaders(server, secret()),
    Authorization: `Bearer ${await token()}`,
  });

  return {
    async test(): Promise<void> {
      signIns.delete(cacheKey());
      try {
        await token();
      } catch (error) {
        if (!(error instanceof OwnServerError)) throw error;
        if (["unreachable", "not-listed", "moved", "wrong-server"].includes(error.problem)) throw error;
        const health = await serverRequest(server.baseUrl, "api/Health").catch(() => null);
        const isKavita = health?.status === 200 && !/<html|<!doctype/i.test(health.body);
        if (!isKavita || error.problem === "not-found") throw new OwnServerError("wrong-server");
        // Kavita has answered a key it does not know with different codes over the years.
        if (error.problem === "server-error" && error.status !== 400) throw error;
        throw new OwnServerError("wrong-login", error.status);
      }
      const libraries = await request<unknown>("api/Library/libraries");
      if (!Array.isArray(libraries)) throw new OwnServerError("wrong-server");
    },

    libraries: () => request<KavitaLibrary[]>("api/Library/libraries"),

    series(options: {
      page: number;
      size: number;
      search?: string;
      libraryIds?: number[];
      formats?: number[];
    }) {
      const query = new URLSearchParams({
        PageNumber: String(options.page),
        PageSize: String(options.size),
      });
      const CONTAINS = 5;
      const MATCHES = 7;
      const statements = [
        ...(options.search ? [{ comparison: MATCHES, field: 1, value: options.search }] : []),
        ...(options.libraryIds
          ? [{ comparison: CONTAINS, field: 19, value: options.libraryIds.join(",") }]
          : []),
        ...(options.formats
          ? [{ comparison: CONTAINS, field: 21, value: options.formats.join(",") }]
          : []),
      ];
      return request<KavitaSeries[]>(`api/Series/v2?${query}`, {
        method: "POST",
        body: {
          id: 0,
          name: "",
          statements,
          combination: 1,
          sortOptions: { sortField: 1, isAscending: true },
          entityType: 0,
          limitTo: 0,
        },
      });
    },

    seriesById: (id: number) => request<KavitaSeries>(`api/Series/${id}`),
    metadata: (id: number) => request<KavitaMetadata>(`api/Series/metadata?seriesId=${id}`),
    detail: (id: number) => request<KavitaDetail>(`api/Series/series-detail?seriesId=${id}`),

    async pageUrls(chapter: number): Promise<string[]> {
      const info = await request<{ pages?: number }>(
        `api/Reader/chapter-info?chapterId=${chapter}&extractPdf=true&includeDimensions=false`,
      );
      return Array.from(
        { length: Math.max(0, Math.trunc(info?.pages ?? 0)) },
        (_, page) =>
          `${server.baseUrl}/api/Reader/image?chapterId=${chapter}&page=${page}&extractPdf=true`,
      );
    },

    async saveProgress(ref: KavitaRef, page: number): Promise<void> {
      await request("api/Reader/progress", {
        method: "POST",
        body: {
          libraryId: ref.library,
          seriesId: ref.series,
          volumeId: ref.volume,
          chapterId: ref.chapter,
          pageNum: page,
          bookScrollId: null,
        },
      });
    },

    seriesCover: (id: number) => `${server.baseUrl}/api/Image/series-cover?seriesId=${id}`,

    /** A PDF comes from the reader, because not every account is allowed to download. */
    async file(chapter: number, kind: "epub" | "pdf"): Promise<Uint8Array> {
      const path = kind === "pdf" ? "Reader/pdf" : "Download/chapter";
      const get = async () =>
        serverFile(
          new URL(server.baseUrl).origin,
          `${server.baseUrl}/api/${path}?chapterId=${chapter}`,
          await signedHeaders(),
        );
      const response = await get().catch((error: unknown) => {
        if (!(error instanceof OwnServerError) || error.status !== 401) throw error;
        signIns.delete(cacheKey());
        return get();
      });
      return new Uint8Array(await response.arrayBuffer());
    },
    signedHeaders,
  };
}

export type KavitaClient = ReturnType<typeof makeKavitaClient>;
