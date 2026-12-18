import { Reader, Writer, PostcardError } from "./postcard";

// Field orders follow the structs in aidoku-rs (MIT).

export type Manga = {
  key: string;
  title: string;
  cover?: string;
  artists?: string[];
  authors?: string[];
  description?: string;
  url?: string;
  tags?: string[];
  status: number;
  contentRating: number;
  viewer: number;
  chapters?: Chapter[];
  /** The manga as the source wrote it, without its chapters. */
  raw: Uint8Array;
};

export type Chapter = {
  key: string;
  title?: string;
  number?: number;
  volume?: number;
  uploaded?: number;
  scanlators?: string[];
  url?: string;
  language?: string;
  thumbnail?: string;
  locked: boolean;
  raw: Uint8Array;
};

export type Page =
  | { kind: "url"; url: string; context?: Record<string, string> }
  | { kind: "text"; text: string }
  | { kind: "image"; rid: number }
  | { kind: "zip"; url: string; file: string };

export type Listing = { id: string; name: string; kind: number };

const text = (r: Reader) => r.text();

function readChapter(r: Reader): Chapter {
  const { value, raw } = r.span((x) => ({
    key: x.text(),
    title: x.option(text),
    number: x.option((y) => y.f32()),
    volume: x.option((y) => y.f32()),
    uploaded: x.option((y) => y.i64()),
    scanlators: x.option((y) => y.texts()),
    url: x.option(text),
    language: x.option(text),
    thumbnail: x.option(text),
    locked: x.bool(),
  }));
  return { ...value, raw };
}

export function readManga(r: Reader): Manga {
  const { value, raw } = r.span((x) => {
    const out = {
      key: x.text(),
      title: x.text(),
      cover: x.option(text),
      artists: x.option((y) => y.texts()),
      authors: x.option((y) => y.texts()),
      description: x.option(text),
      url: x.option(text),
      tags: x.option((y) => y.texts()),
      status: x.u32(),
      contentRating: x.u32(),
      viewer: x.u32(),
    };
    x.u32(); // how often to look for updates
    x.option((y) => y.i64()); // when to look next
    return out;
  });
  const chapters = r.option((x) => x.list(readChapter));
  return { ...value, chapters, raw: new Writer().raw(raw).byte(0).done() };
}

export function readMangaPage(r: Reader): { entries: Manga[]; more: boolean } {
  return { entries: r.list(readManga), more: r.bool() };
}

export function readListing(r: Reader): Listing {
  return { id: r.text(), name: r.text(), kind: r.u32() };
}

function readPage(r: Reader): Page {
  const kind = r.u32();
  let page: Page;
  if (kind === 0) page = { kind: "url", url: r.text(), context: r.option((x) => x.map()) };
  else if (kind === 1) page = { kind: "text", text: r.text() };
  else if (kind === 2) page = { kind: "image", rid: r.i32() };
  else if (kind === 3) page = { kind: "zip", url: r.text(), file: r.text() };
  else throw new PostcardError("an unknown kind of page");
  r.option(text);
  r.bool();
  r.option(text);
  return page;
}

export const readPages = (r: Reader): Page[] => r.list(readPage);

export type Filter = {
  id: string;
  title?: string;
  type: string;
  isGenre?: boolean;
  options?: string[];
  ids?: string[];
};

function readFilter(r: Reader): Filter {
  const named = r.option(text);
  const title = r.option(text);
  r.option((x) => x.bool());
  const type = r.text();
  const id = named ?? title ?? type;
  const flag = () => r.option((x) => x.bool()) ?? false;
  const base = { id, title, type };
  const texts = (x: Reader) => x.texts();
  switch (type) {
    case "text":
      r.option(text);
      return base;
    case "sort": {
      flag();
      const options = r.texts();
      r.option((x) => [x.i32(), x.bool()]);
      return { ...base, options };
    }
    case "check":
      r.option(text);
      flag();
      flag();
      return base;
    case "select": {
      const isGenre = flag();
      flag();
      const options = r.texts();
      const ids = r.option(texts);
      r.option(text);
      return { ...base, isGenre, options, ids };
    }
    case "multi-select": {
      const isGenre = flag();
      flag();
      flag();
      const options = r.texts();
      const ids = r.option(texts);
      r.option(texts);
      r.option(texts);
      return { ...base, isGenre, options, ids };
    }
    case "note":
      r.text();
      return base;
    case "range":
      r.option((x) => x.f32());
      r.option((x) => x.f32());
      flag();
      return base;
    default:
      throw new PostcardError("an unknown kind of filter");
  }
}

export const readFilters = (r: Reader): Filter[] => r.list(readFilter);

export function mangaBytes(key: string, title = ""): Uint8Array {
  const w = new Writer().text(key).text(title);
  for (let i = 0; i < 6; i++) w.byte(0);
  // Status, rating, viewer and update plan unknown; no next update, no chapters.
  for (let i = 0; i < 6; i++) w.byte(0);
  return w.done();
}

export function chapterBytes(key: string): Uint8Array {
  const w = new Writer().text(key);
  for (let i = 0; i < 9; i++) w.byte(0);
  return w.done();
}

export function listingBytes(listing: Listing): Uint8Array {
  return new Writer().text(listing.id).text(listing.name).u32(listing.kind).done();
}

export type FilterChoice = { type: "select" | "multi-select"; id: string; value: string };

export function filterBytes(choices: readonly FilterChoice[]): Uint8Array {
  return new Writer()
    .list(choices, (w, c) => {
      if (c.type === "select") w.u32(3).text(c.id).text(c.value);
      else w.u32(4).text(c.id).texts([c.value]).texts([]);
    })
    .done();
}

export type ImageAnswer = {
  code: number;
  headers: Record<string, string>;
  url: string;
  requestHeaders: Record<string, string>;
  rid: number;
};

export function imageResponseBytes(a: ImageAnswer): Uint8Array {
  return new Writer()
    .u32(a.code)
    .map(a.headers)
    .option(a.url, (w, v) => w.text(v))
    .map(a.requestHeaders)
    .i32(a.rid)
    .done();
}
