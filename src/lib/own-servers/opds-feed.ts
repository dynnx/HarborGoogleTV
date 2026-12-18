import { OwnServerError } from "./errors";

export type OpdsFileKind = "epub" | "pdf" | "cbz";

export type OpdsPublication = {
  id: string;
  title: string;
  authors: string[];
  description: string;
  subjects: string[];
  year?: number;
  language?: string;
  cover?: string;
  files: { kind: OpdsFileKind; url: string }[];
  /** Pages one at a time. `url` holds {pageNumber}, counted from 0, and maybe {maxWidth}. */
  stream?: { url: string; count: number; lastRead?: number };
  /** A list of pages in a file of its own, which OPDS 2.0 comics can have. */
  manifest?: string;
};

export type OpdsFolder = { title: string; url: string; cover?: string };

export type OpdsFeed = {
  title: string;
  publications: OpdsPublication[];
  folders: OpdsFolder[];
  next?: string;
  /** An address with the place for the words still in it. */
  searchTemplate?: string;
  /** A file that describes how to search. */
  searchDescription?: string;
};

type Link = {
  rel: string[];
  href: string;
  type: string;
  title?: string;
  count?: number;
  lastRead?: number;
};

const ACQUISITION = "http://opds-spec.org/acquisition";
const STREAM = "http://vaemendis.net/opds-pse/stream";
const IMAGE = /^(?:http:\/\/opds-spec\.org\/(?:image|cover)(?:\/thumbnail)?|x-stanza-cover-image(?:-thumbnail)?|cover|thumbnail)$/;
const NOT_FOLDERS = new Set([
  "self", "start", "up", "search", "next", "previous", "prev", "first", "last", "alternate",
  "related", "shelf", "http://opds-spec.org/shelf", "http://opds-spec.org/facet",
  "http://opds-spec.org/subscriptions",
]);

/** Resolves an address and leaves the {places} of a template readable. */
export function resolveOpds(href: string, base: string): string | undefined {
  try {
    const url = new URL(href.trim(), base);
    if (!/^https?:$/.test(url.protocol)) return undefined;
    return href.includes("{") ? url.href.replace(/%7B/gi, "{").replace(/%7D/gi, "}") : url.href;
  } catch {
    return undefined;
  }
}

function fileKind(link: Link): OpdsFileKind | undefined {
  const type = link.type.toLowerCase();
  if (/epub/.test(type)) return "epub";
  if (/\/pdf/.test(type)) return "pdf";
  if (/cbz|comicbook\+zip|\/(?:x-)?zip/.test(type)) return "cbz";
  if (type && !/octet-stream/.test(type)) return undefined;
  const ending = /\.(epub|pdf|cbz)(?:$|[?#])/i.exec(link.href)?.[1]?.toLowerCase();
  return ending as OpdsFileKind | undefined;
}

/** Free to open now. Buying, borrowing and samples need the shop or library itself. */
function isOpenAcquisition(rel: string): boolean {
  return rel === ACQUISITION || rel === `${ACQUISITION}/open-access` || rel === "acquisition";
}

function pickCover(links: Link[], base: string): string | undefined {
  const images = links.filter((link) => link.rel.some((rel) => IMAGE.test(rel)));
  const full = images.find((link) => !link.rel.some((rel) => /thumbnail$/.test(rel)));
  const chosen = full ?? images[0];
  return chosen ? resolveOpds(chosen.href, base) : undefined;
}

function readPublicationLinks(links: Link[], base: string) {
  const files = new Map<string, OpdsPublication["files"][number]>();
  let stream: OpdsPublication["stream"];
  let manifest: string | undefined;
  for (const link of links) {
    const url = resolveOpds(link.href, base);
    if (!url) continue;
    if (link.rel.includes(STREAM)) {
      if (link.count && link.count > 0 && url.includes("{pageNumber}"))
        stream ??= { url, count: link.count, lastRead: link.lastRead };
    } else if (/divina\+json/i.test(link.type)) manifest ??= url;
    else if (link.rel.some(isOpenAcquisition)) {
      const kind = fileKind(link);
      // Kobo's own flavour of EPUB is only worth taking when there is no plain one.
      if (kind && (!files.has(kind) || !/kobo|kepub/i.test(link.type + link.href)))
        files.set(kind, { kind, url });
    }
  }
  return { files: [...files.values()], stream, manifest };
}

const yearOf = (value?: string | null): number | undefined => {
  const year = Number(/\d{4}/.exec(value ?? "")?.[0]);
  return year > 0 ? year : undefined;
};

function plain(value: string): string {
  return value
    .replace(/<(?:br|\/p|\/div|\/li)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

// ---- OPDS 1.x, Atom -------------------------------------------------------------------------

const children = (node: Element, name: string): Element[] =>
  [...node.children].filter((child) => child.localName === name);

const childText = (node: Element, name: string): string | undefined =>
  children(node, name)[0]?.textContent?.trim() || undefined;

function attribute(node: Element, name: string): string | undefined {
  for (const item of [...node.attributes])
    if (item.localName === name || item.name.endsWith(`:${name}`)) return item.value;
  return undefined;
}

const atomLinks = (node: Element): Link[] =>
  children(node, "link")
    .map((link) => ({
      rel: (link.getAttribute("rel") ?? "").split(/\s+/).filter(Boolean),
      href: link.getAttribute("href") ?? "",
      type: link.getAttribute("type") ?? "",
      title: link.getAttribute("title") ?? undefined,
      count: Number(attribute(link, "count")) || undefined,
      lastRead: Number(attribute(link, "lastRead")) || undefined,
    }))
    .filter((link) => link.href);

function atomEntry(entry: Element, base: string): OpdsPublication | OpdsFolder | null {
  const title = childText(entry, "title");
  if (!title) return null;
  const links = atomLinks(entry);
  const found = readPublicationLinks(links, base);
  const cover = pickCover(links, base);
  if (found.files.length || found.stream || found.manifest) {
    return {
      id: childText(entry, "id") ?? found.files[0]?.url ?? found.stream!.url,
      title,
      authors: children(entry, "author")
        .map((author) => childText(author, "name"))
        .filter((name): name is string => !!name),
      description: plain(childText(entry, "summary") ?? childText(entry, "content") ?? ""),
      subjects: children(entry, "category")
        .map((category) => category.getAttribute("label") || category.getAttribute("term"))
        .filter((name): name is string => !!name),
      year: yearOf(childText(entry, "issued") ?? childText(entry, "published")),
      language: childText(entry, "language"),
      cover,
      ...found,
    };
  }
  // An entry that can only be bought or borrowed is a book, not a folder.
  if (links.some((link) => link.rel.some((rel) => rel.startsWith(ACQUISITION)))) return null;
  const folder =
    links.find(
      (link) =>
        /atom\+xml/i.test(link.type) &&
        !/type=entry/i.test(link.type) &&
        !link.rel.some((rel) => NOT_FOLDERS.has(rel)),
    ) ?? links.find((link) => !link.type && link.rel.includes("subsection"));
  const url = folder && resolveOpds(folder.href, base);
  return url ? { title, url, cover } : null;
}

function parseAtom(text: string, base: string): OpdsFeed {
  const root = new DOMParser().parseFromString(text, "application/xml").documentElement;
  if (root?.localName !== "feed") throw new OwnServerError("wrong-server");
  const links = atomLinks(root);
  const feed: OpdsFeed = { title: childText(root, "title") ?? "", publications: [], folders: [] };
  for (const entry of children(root, "entry")) {
    const item = atomEntry(entry, base);
    if (!item) continue;
    if ("files" in item) feed.publications.push(item);
    else feed.folders.push(item);
  }
  const next = links.find((link) => link.rel.includes("next"));
  if (next) feed.next = resolveOpds(next.href, base);
  for (const link of links.filter((item) => item.rel.includes("search"))) {
    const url = resolveOpds(link.href, base);
    if (!url) continue;
    if (/opensearchdescription/i.test(link.type)) feed.searchDescription ??= url;
    else if (url.includes("{searchTerms}")) feed.searchTemplate ??= url;
  }
  return feed;
}

/** The address to search with, from an OpenSearch description. */
export function parseOpenSearch(text: string, base: string): string | undefined {
  const root = new DOMParser().parseFromString(text, "application/xml").documentElement;
  if (root?.localName !== "OpenSearchDescription") return undefined;
  const urls = children(root, "Url").filter((url) => url.getAttribute("template"));
  const best =
    urls.find((url) => /opds/i.test(url.getAttribute("type") ?? "")) ??
    urls.find((url) => /atom\+xml/i.test(url.getAttribute("type") ?? ""));
  const template = best?.getAttribute("template");
  return template ? resolveOpds(template, base) : undefined;
}

// ---- OPDS 2.0, JSON -------------------------------------------------------------------------

type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
const list = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value == null ? [] : [value];

/** Names can be plain text, text per language, or an object with a name in it. */
function words(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  const item = object(value);
  if (item.name !== undefined) return words(item.name);
  const translated = item.en ?? Object.values(item)[0];
  return typeof translated === "string" ? translated.trim() || undefined : undefined;
}

const everyWord = (value: unknown): string[] =>
  list(value)
    .map(words)
    .filter((item): item is string => !!item);

const jsonLinks = (value: unknown): Link[] =>
  list(value).flatMap((item) => {
    const link = object(item);
    if (typeof link.href !== "string" || !link.href) return [];
    const properties = object(link.properties);
    return [
      {
        rel: list(link.rel).filter((rel): rel is string => typeof rel === "string"),
        href: link.href,
        type: typeof link.type === "string" ? link.type : "",
        title: words(link.title),
        count:
          Number(properties["pse:count"] ?? properties.numberOfItems ?? properties.count) ||
          undefined,
        lastRead: Number(properties["pse:lastRead"]) || undefined,
      },
    ];
  });

function jsonPublication(value: unknown, base: string): OpdsPublication | null {
  const item = object(value);
  const metadata = object(item.metadata);
  const title = words(metadata.title);
  if (!title) return null;
  const links = jsonLinks(item.links);
  const found = readPublicationLinks(links, base);
  if (!found.files.length && !found.stream && !found.manifest) return null;
  const image = jsonLinks(item.images)[0];
  const year = typeof metadata.published === "string" ? yearOf(metadata.published) : undefined;
  return {
    id:
      (typeof metadata.identifier === "string" && metadata.identifier) ||
      found.files[0]?.url ||
      found.stream?.url ||
      found.manifest!,
    title,
    authors: everyWord(metadata.author),
    description: plain(words(metadata.description) ?? ""),
    subjects: everyWord(metadata.subject),
    year,
    language: list(metadata.language).find((code): code is string => typeof code === "string"),
    cover: (image && resolveOpds(image.href, base)) ?? pickCover(links, base),
    ...found,
  };
}

function parseJson(text: string, base: string): OpdsFeed {
  let root: Json;
  try {
    root = object(JSON.parse(text));
  } catch {
    throw new OwnServerError("wrong-server");
  }
  if (!root.metadata || !(root.navigation || root.publications || root.groups || root.links))
    throw new OwnServerError("wrong-server");
  const feed: OpdsFeed = {
    title: words(object(root.metadata).title) ?? "",
    publications: [],
    folders: [],
  };
  const collect = (part: Json) => {
    for (const item of list(part.publications)) {
      const publication = jsonPublication(item, base);
      if (publication) feed.publications.push(publication);
    }
    for (const link of jsonLinks(part.navigation)) {
      const url = resolveOpds(link.href, base);
      if (url && !link.rel.some((rel) => NOT_FOLDERS.has(rel)))
        feed.folders.push({ title: link.title ?? url, url });
    }
  };
  collect(root);
  for (const value of list(root.groups)) {
    const group = object(value);
    const self = jsonLinks(group.links).find((link) => link.rel.includes("self"));
    const url = self && resolveOpds(self.href, base);
    // A group shows the first few of something longer, which has an address of its own.
    if (url && list(group.publications).length)
      feed.folders.push({ title: words(object(group.metadata).title) ?? url, url });
    else collect(group);
  }
  const links = jsonLinks(root.links);
  const next = links.find((link) => link.rel.includes("next"));
  if (next) feed.next = resolveOpds(next.href, base);
  const search = links.find((link) => link.rel.includes("search"));
  if (search) {
    const url = resolveOpds(search.href, base);
    if (/opensearchdescription/i.test(search.type)) feed.searchDescription = url;
    else feed.searchTemplate = url;
  }
  return feed;
}

export function parseOpdsFeed(text: string, base: string): OpdsFeed {
  const body = text.replace(/^﻿/, "").trimStart();
  if (body.startsWith("{")) return parseJson(body, base);
  if (/^<!doctype html|^<html/i.test(body)) throw new OwnServerError("wrong-server");
  return parseAtom(body, base);
}

/** The pages of a comic whose feed points at a list of pictures. */
export function parsePageManifest(text: string, base: string): string[] {
  let root: Json;
  try {
    root = object(JSON.parse(text));
  } catch {
    throw new OwnServerError("wrong-server");
  }
  return jsonLinks(root.readingOrder)
    .filter((link) => !link.type || link.type.startsWith("image/"))
    .map((link) => resolveOpds(link.href, base))
    .filter((url): url is string => !!url);
}

/** Puts the words into an address, in the forms of OpenSearch and of OPDS 2.0. */
export function fillSearch(template: string, query: string): string {
  const value = encodeURIComponent(query);
  return template
    .replace(/\{([?&])([^}]*)\}/g, (_, sign: string, names: string) => {
      const name = names.split(",").map((part) => part.replace(/\*$/, "").trim());
      const key =
        name.find((part) => /^(?:query|q|searchTerms|search)$/i.test(part)) ??
        (name.length === 1 ? name[0] : undefined);
      return key ? `${sign}${key}=${value}` : "";
    })
    .replace(/\{(?:searchTerms|query|q)\??\}/gi, value)
    .replace(/\{startPage\??\}|\{startIndex\??\}/g, "1")
    .replace(/([?&])[^?&={}]+=\{[^}]*\}/g, (_, sign: string) => (sign === "?" ? "?" : ""))
    .replace(/\{[^}]*\}/g, "")
    .replace(/\?&/, "?")
    .replace(/[?&]$/, "");
}
