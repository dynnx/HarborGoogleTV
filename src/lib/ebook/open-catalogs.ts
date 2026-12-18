import { safeFetch, safeFetchBytes } from "@/lib/safe-fetch";

/**
 * Free, legal book catalogues that publish open APIs or OPDS feeds:
 *  - Internet Archive (only items that are openly downloadable: no lending, no print-disabled copies)
 *  - Open Library (search and details; the readable copies are Internet Archive's open scans)
 *  - Unglue.it (open-access and Creative Commons books, through its OPDS feed)
 * Every EPUB is fetched from the catalogue's own download link. Nothing else is searched.
 */
export const ARCHIVE_NAME = "Internet Archive";
export const OPENLIBRARY_NAME = "Open Library";
export const UNGLUE_NAME = "Unglue.it";
export const ARCHIVE_BASE = "https://archive.org";
export const OPENLIBRARY_BASE = "https://openlibrary.org";
export const UNGLUE_BASE = "https://unglue.it";
export const ARCHIVE_PAGE = 24;
export const UNGLUE_PAGE = 10;

export type OpenBook = {
  id: string;
  title: string;
  authors: string[];
  subjects: string[];
  description: string;
  cover?: string;
};

const asList = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === "string" && !!v.trim());

function fetchJson(url: string, signal?: AbortSignal): Promise<Response> {
  return safeFetch(url, { signal, headers: { Accept: "application/json" } });
}

/* --------------------------- Internet Archive --------------------------- */

/** Collections that are lent out, or only for print-disabled readers: never openly downloadable. */
const LENDING = /(^|,)(inlibrary|printdisabled|internetarchivebooks|lendinglibrary|browserlending)(,|$)/i;

const OPEN_BASE =
  "mediatype:texts AND format:EPUB AND -access-restricted-item:true AND -collection:(inlibrary OR printdisabled OR internetarchivebooks OR lendinglibrary)";
/**
 * Anyone can upload to the Archive, so "downloadable" is not the same as "free to share".
 * Only books dated before 1931 (public domain in the US) or in Project Gutenberg's collection
 * are shown. Uploader licence tags are not trusted: they are often wrong.
 */
const CLEARED =
  "(date:[1000-01-01 TO 1930-12-31] OR collection:gutenberg)";

export function archiveQuery(term: string): string {
  const clean = term.replace(/[^\p{L}\p{N}\s'-]/gu, " ").trim();
  return `${clean ? `(${clean}) AND ` : ""}${OPEN_BASE} AND ${CLEARED}`;
}

export async function archiveSearch(term: string, offset: number, signal?: AbortSignal): Promise<OpenBook[]> {
  const params = new URLSearchParams({
    q: archiveQuery(term),
    rows: String(ARCHIVE_PAGE),
    page: String(Math.floor(offset / ARCHIVE_PAGE) + 1),
    output: "json",
  });
  for (const field of ["identifier", "title", "creator", "subject", "description"]) params.append("fl[]", field);
  params.append("sort[]", term.trim() ? "downloads desc" : "downloads desc");
  const response = await fetchJson(`${ARCHIVE_BASE}/advancedsearch.php?${params}`, signal);
  if (!response.ok) throw new Error(`Internet Archive ${response.status}`);
  const data = (await response.json()) as { response?: { docs?: Record<string, unknown>[] } };
  return (data.response?.docs ?? []).flatMap((doc) => {
    const id = typeof doc.identifier === "string" ? doc.identifier : "";
    const title = asList(doc.title)[0];
    if (!id || !title) return [];
    return [
      {
        id,
        title,
        authors: asList(doc.creator).map(flipName),
        subjects: asList(doc.subject).slice(0, 8),
        description: stripHtml(asList(doc.description)[0] ?? ""),
        cover: `${ARCHIVE_BASE}/services/img/${encodeURIComponent(id)}`,
      },
    ];
  });
}

function flipName(name: string): string {
  const parts = name.replace(/,\s*\d{4}.*$/, "").split(",").map((part) => part.trim());
  return parts.length === 2 && parts[1] ? `${parts[1]} ${parts[0]}` : name;
}

export function stripHtml(value: string): string {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

type ArchiveFile = { name?: string; format?: string; size?: string };

/** The file to read from an item's metadata, or null when it cannot be downloaded openly. */
export function pickArchiveEpub(meta: { metadata?: Record<string, unknown>; files?: ArchiveFile[] }): string | null {
  const info = meta.metadata ?? {};
  if (String(info["access-restricted-item"] ?? "").toLowerCase() === "true") return null;
  if (LENDING.test(asList(info.collection).join(","))) return null;
  const files = (meta.files ?? []).filter((file) => /\.epub$/i.test(file.name ?? ""));
  // The smallest copy first: derived EPUBs of picture-heavy scans can be huge.
  files.sort((a, b) => Number(a.size ?? 0) - Number(b.size ?? 0));
  return files[0]?.name ?? null;
}

export async function archiveDetail(id: string): Promise<OpenBook | null> {
  const response = await fetchJson(`${ARCHIVE_BASE}/metadata/${encodeURIComponent(id)}`);
  if (!response.ok) return null;
  const meta = (await response.json()) as { metadata?: Record<string, unknown> };
  const info = meta.metadata ?? {};
  const title = asList(info.title)[0];
  if (!title) return null;
  return {
    id,
    title,
    authors: asList(info.creator).map(flipName),
    subjects: asList(info.subject).slice(0, 8),
    description: stripHtml(asList(info.description)[0] ?? ""),
    cover: `${ARCHIVE_BASE}/services/img/${encodeURIComponent(id)}`,
  };
}

/** Downloads the first openly available EPUB among the given Internet Archive items. */
export async function archiveEpub(ids: string[]): Promise<{ id: string; buffer: ArrayBuffer }> {
  let lastError = "This book has no openly downloadable EPUB.";
  for (const id of ids) {
    try {
      const response = await fetchJson(`${ARCHIVE_BASE}/metadata/${encodeURIComponent(id)}`);
      if (!response.ok) continue;
      const file = pickArchiveEpub((await response.json()) as never);
      if (!file) {
        lastError = "That copy is lending-only on Internet Archive, so Harbor does not open it.";
        continue;
      }
      const download = await safeFetchBytes(
        `${ARCHIVE_BASE}/download/${encodeURIComponent(id)}/${file.split("/").map(encodeURIComponent).join("/")}`,
        undefined,
        90_000,
      );
      if (!download.ok) {
        lastError = `Internet Archive download ${download.status}`;
        continue;
      }
      const buffer = await download.arrayBuffer();
      const head = new Uint8Array(buffer.slice(0, 2));
      if (head[0] !== 0x50 || head[1] !== 0x4b) {
        lastError = "Internet Archive did not return an EPUB file for that copy.";
        continue;
      }
      return { id, buffer };
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
    }
  }
  throw new Error(lastError);
}

/** Which of these Internet Archive items have an openly downloadable EPUB (one query for the lot). */
export async function archiveOpenIds(ids: string[], signal?: AbortSignal): Promise<Set<string>> {
  const unique = [...new Set(ids)].filter((id) => /^[A-Za-z0-9._-]+$/.test(id));
  const found = new Set<string>();
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += 20) batches.push(unique.slice(i, i + 20));
  await Promise.all(
    batches.map(async (batch) => {
      const params = new URLSearchParams({
        q: `identifier:(${batch.map((id) => `"${id}"`).join(" OR ")}) AND ${OPEN_BASE}`,
        rows: String(batch.length),
        output: "json",
      });
      params.append("fl[]", "identifier");
      const response = await fetchJson(`${ARCHIVE_BASE}/advancedsearch.php?${params}`, signal).catch(() => null);
      if (!response?.ok) return;
      const data = (await response.json().catch(() => null)) as { response?: { docs?: { identifier?: string }[] } } | null;
      for (const doc of data?.response?.docs ?? []) if (doc.identifier) found.add(doc.identifier);
    }),
  );
  return found;
}

/* ------------------------------ Open Library ------------------------------ */

const OL_PAGE = 20;

export async function openLibrarySearch(term: string, offset: number, signal?: AbortSignal): Promise<OpenBook[]> {
  const params = new URLSearchParams({
    q: term.trim() || "language:eng",
    has_fulltext: "true",
    public_scan_b: "true",
    limit: String(OL_PAGE),
    offset: String(offset),
    fields: "key,title,author_name,cover_i,ia,subject,ebook_access",
  });
  if (!term.trim()) params.set("sort", "readinglog");
  const response = await fetchJson(`${OPENLIBRARY_BASE}/search.json?${params}`, signal);
  if (!response.ok) throw new Error(`Open Library ${response.status}`);
  const data = (await response.json()) as { docs?: Record<string, unknown>[] };
  const docs = (data.docs ?? []).filter((doc) => doc.ebook_access === "public");
  // Keep only editions with an EPUB that anyone can download from the Archive.
  const open = await archiveOpenIds(docs.flatMap((doc) => asList(doc.ia).slice(0, 8)), signal).catch(() => new Set<string>());
  return docs.flatMap((doc) => {
    const ia = asList(doc.ia).filter((id) => open.has(id)).slice(0, 8);
    const title = typeof doc.title === "string" ? doc.title : "";
    if (!ia.length || !title) return [];
    return [
      {
        id: ia.join(","),
        title,
        authors: asList(doc.author_name),
        subjects: asList(doc.subject).slice(0, 8),
        description: "",
        cover: typeof doc.cover_i === "number" ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg` : undefined,
      },
    ];
  });
}

export { OL_PAGE };

/* -------------------------------- Unglue.it -------------------------------- */

const decode = (value: string): string =>
  value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");

const tag = (block: string, name: string): string =>
  decode(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i").exec(block)?.[1] ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Reads an OPDS acquisition feed. Only entries with an open-access EPUB link are kept. */
export function parseUnglueFeed(xml: string): OpenBook[] {
  const out: OpenBook[] = [];
  for (const entry of xml.split("<entry>").slice(1)) {
    const block = entry.split("</entry>")[0];
    const epub = /<link[^>]*href="([^"]+)"[^>]*type="application\/epub\+zip"/i.exec(block)?.[1]
      ?? /<link[^>]*type="application\/epub\+zip"[^>]*href="([^"]+)"/i.exec(block)?.[1];
    const number = epub ? /\/download_ebook\/(\d+)\//.exec(decode(epub))?.[1] : undefined;
    if (!number || !/open-access/.test(block)) continue;
    const title = tag(block, "title");
    if (!title) continue;
    const cover =
      /<link[^>]*href="([^"]+)"[^>]*rel="http:\/\/opds-spec\.org\/image"/i.exec(block)?.[1];
    out.push({
      id: number,
      title,
      authors: [...block.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/gi)].map((m) => decode(m[1]).trim()).filter(Boolean),
      subjects: [...block.matchAll(/<category term="([^"]*)"/gi)].map((m) => decode(m[1])).filter(Boolean).slice(0, 8),
      description: stripHtml(tag(block, "content")),
      cover: cover ? decode(cover) : undefined,
    });
  }
  return out;
}

const unglueSeen = new Map<string, OpenBook>();

export async function unglueSearch(term: string, offset: number, signal?: AbortSignal): Promise<OpenBook[]> {
  const page = Math.floor(offset / UNGLUE_PAGE);
  const keyword = term.trim().replace(/[^\p{L}\p{N}\s'-]/gu, " ").trim();
  const url = keyword
    ? `${UNGLUE_BASE}/api/opds/kw.${encodeURIComponent(keyword)}/?order_by=popular&page=${page}`
    : `${UNGLUE_BASE}/api/opds/all/?order_by=popular&page=${page}`;
  const response = await safeFetch(url, { signal });
  if (!response.ok) throw new Error(`Unglue.it ${response.status}`);
  const books = parseUnglueFeed(await response.text());
  for (const book of books) unglueSeen.set(book.id, book);
  return books;
}

export function unglueKnown(id: string): OpenBook | undefined {
  return unglueSeen.get(id);
}

export async function unglueEpub(id: string): Promise<ArrayBuffer> {
  if (!/^\d{1,12}$/.test(id)) throw new Error("Unknown Unglue.it book.");
  const response = await safeFetchBytes(`${UNGLUE_BASE}/download_ebook/${id}/?feed=opds`, undefined, 90_000);
  if (!response.ok) throw new Error(`Unglue.it download ${response.status}`);
  const buffer = await response.arrayBuffer();
  const head = new Uint8Array(buffer.slice(0, 2));
  if (head[0] !== 0x50 || head[1] !== 0x4b) throw new Error("Unglue.it did not return an EPUB file.");
  return buffer;
}
