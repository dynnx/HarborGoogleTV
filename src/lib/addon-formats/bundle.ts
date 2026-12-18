// What scripts/build-addon-formats.mjs packs into one file for the iPhone and Apple TV apps.
// README.md beside this file is the contract; everything goes in and comes out as text.
import harborEbookRuntime from "@/assets/addon-formats/harbor-ebook-runtime.js?raw";
import lnreaderRuntime from "@/assets/addon-formats/lnreader-runtime.js?raw";
import runtime from "@/assets/manga-extensions/runtime.js?raw";
import compiler from "@/assets/manga-extensions/typescript.js?raw";
import { stripTypes } from "../manga/seanime/compose";
import { buildMangayomiSource } from "../manga/sources/mangayomi/prelude";
import { mangayomiEntryId, parseMangayomiIndex } from "../manga/sources/mangayomi/repo";
import { composeProviderSource } from "../streams/plugins/provider-compat/prelude";
import { parseStreamRepoManifest } from "../streams/plugins/manifest";
import { composeHarborEbook } from "./harbor-ebook/compose";
import { parseHarborEbookListing } from "./harbor-ebook/listing";
import { composeLnreader } from "./lnreader/compose";
import { parseLnreaderListing } from "./lnreader/listing";
import { composeSeanimeStream, parseSeanimeStreamListing } from "./seanime-stream";
import { composeSeanimeTorrent, parseSeanimeTorrentListing } from "./seanime-torrent";
import { runnable } from "./shared/runnable";
import type { AddonEntry } from "./shared/text";
import { composeSora, parseSoraListing, soraLinkTarget } from "./sora";

// Video sites are no stream add-ons, so they stay out of `formats` and `detect`.
export * from "./grayjay/bundle";

type Meta = Record<string, unknown> & { id: string; name: string };
type Format = {
  compose(source: string, meta: Meta): string;
  parseListing(json: unknown, url: string): AddonEntry[];
};

const words = (value: unknown): string => (typeof value === "string" ? value : "");

const FORMATS: Record<string, Format> = {
  "seanime-stream": {
    compose: (source, meta) => composeSeanimeStream(source, meta, runtime),
    parseListing: parseSeanimeStreamListing,
  },
  "seanime-torrent": {
    compose: (source, meta) => composeSeanimeTorrent(source, meta, runtime),
    parseListing: parseSeanimeTorrentListing,
  },
  sora: {
    compose: (source, meta) => composeSora(source, { module: {}, ...meta }),
    parseListing: parseSoraListing,
  },
  nuvio: {
    compose: (source, meta) =>
      composeProviderSource(source, {
        id: meta.id,
        name: meta.name,
        settings: (meta.settings as Record<string, string | boolean> | undefined) ?? {},
      }),
    parseListing: (json, url) =>
      parseStreamRepoManifest(json, url)
        .entries.filter((e) => e.format === "provider-script")
        .map((e) => ({
          format: "nuvio",
          id: e.id,
          name: e.name,
          version: e.version,
          manifestUrl: url,
          codeUrl: e.entry,
          codeLanguage: "javascript" as const,
          icon: e.icon,
          description: e.description,
          author: e.author,
          lang: e.lang,
          types: e.types,
          animeOnly: false,
          nsfw: e.nsfw,
          fields: [],
        })),
  },
  mangayomi: {
    compose: (source, meta) =>
      buildMangayomiSource({
        id: meta.id,
        name: meta.name,
        lang: words(meta.lang) || "en",
        baseUrl: words(meta.baseUrl),
        apiUrl: words(meta.apiUrl),
        iconUrl: words(meta.iconUrl) || undefined,
        version: words(meta.version),
        isNsfw: meta.isNsfw === true,
        source,
        itemType: 0,
        repoUrl: "",
        sourceCodeUrl: "",
        hash: "",
        enabled: true,
        hasTags: false,
      }),
    parseListing: (json, url) =>
      parseMangayomiIndex(json).map((e) => ({
        format: "mangayomi",
        id: mangayomiEntryId(e, url),
        name: e.name,
        version: e.version,
        manifestUrl: url,
        codeUrl: e.sourceCodeUrl,
        codeLanguage: "javascript" as const,
        icon: e.iconUrl,
        lang: [e.lang],
        types: [],
        animeOnly: false,
        nsfw: e.isNsfw === true,
        fields: [],
        // Handed back to compose as they are.
        module: {
          lang: e.lang,
          baseUrl: e.baseUrl,
          apiUrl: e.apiUrl ?? "",
          iconUrl: e.iconUrl ?? "",
        },
      })),
  },
  lnreader: {
    // A list gives the site as the description.
    compose: (source, meta) =>
      composeLnreader(
        source,
        {
          id: meta.id,
          name: meta.name,
          site: words(meta.site) || words(meta.description),
          settings: (meta.settings as Record<string, unknown> | undefined) ?? {},
        },
        lnreaderRuntime,
      ),
    parseListing: parseLnreaderListing,
  },
  "harbor-ebook": {
    compose: (source, meta) =>
      composeHarborEbook(
        source,
        {
          id: meta.id,
          name: meta.name,
          settings: (meta.settings as Record<string, unknown> | undefined) ?? {},
        },
        harborEbookRuntime,
      ),
    parseListing: parseHarborEbookListing,
  },
};

function formatOf(name: string): Format {
  const format = Object.prototype.hasOwnProperty.call(FORMATS, name) ? FORMATS[name] : undefined;
  if (!format) throw new Error(`unknown format: ${name}`);
  return format;
}

export const formats = Object.keys(FORMATS);

/** A whole script that needs one global, `harbor`, and registers the plugin with it. */
export function compose(format: string, source: string, metaJSON: string): string {
  const meta = JSON.parse(metaJSON || "{}") as Meta;
  const plain = meta.codeLanguage === "typescript" ? stripTypes(compiler, source) : source;
  return runnable(
    formatOf(format).compose(plain, {
      ...meta,
      id: String(meta.id ?? ""),
      name: String(meta.name ?? ""),
    }),
  );
}

/** The add-ons in a downloaded list or manifest, as JSON. Throws when the text isn't JSON. */
export function parseListing(format: string, text: string, url: string): string {
  return JSON.stringify(formatOf(format).parseListing(JSON.parse(text.replace(/^﻿/, "")), url));
}

/** Which of these formats a downloaded text is, or "" when it is none of them. */
export function detect(text: string, url: string): string {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return "";
  }
  const found: string[] = [];
  for (const name of formats) {
    try {
      if (formatOf(name).parseListing(json, url).length) found.push(name);
    } catch {
      /* not this one */
    }
  }
  return found.join(",");
}

/** The web address inside a `sora://…?url=` link, or "". */
export function linkTarget(link: string): string {
  return soraLinkTarget(link) ?? "";
}
