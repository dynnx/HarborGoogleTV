import { assertSafeUrl } from "@/lib/manga/plugins/host-http";
import { readTypeScript } from "@/lib/manga/seanime/typescript";
import { parseSeanimeListing } from "@/lib/addon-formats/shared/seanime";
import type { AddonEntry } from "@/lib/addon-formats/shared/text";
import { looksLikeSora, parseSoraListing, soraFields } from "@/lib/addon-formats/sora";
import {
  PluginError,
  type ForeignAddon,
  type ForeignFormat,
  type InstalledStreamPlugin,
  type StreamEntryFormat,
  type StreamRepoEntry,
} from "./types";

const ANIME_PREFIXES = ["tt", "tmdb:", "kitsu:", "mal:", "anilist:", "anidb:"];
const FORMATS = new Set<string>(["seanime-stream", "seanime-torrent", "sora"]);

export function isForeignFormat(format: string): format is ForeignFormat {
  return FORMATS.has(format);
}

/** Add-ons made for Seanime or Sora at a link, or null when the link holds something else. */
export function foreignListing(json: unknown, url: string): AddonEntry[] | null {
  const seanime = parseSeanimeListing(json, url);
  if (seanime.length) return seanime;
  if (!looksLikeSora(json)) return null;
  const sora = parseSoraListing(json, url);
  return sora.length ? sora : null;
}

/** The manifests a Seanime `{"urls": […]}` repository names. */
export function seanimeRepoUrls(json: unknown): string[] {
  const urls = (json as { urls?: unknown } | null)?.urls;
  if (!Array.isArray(urls)) return [];
  return urls
    .filter((u): u is string => typeof u === "string" && /^https:\/\/\S+$/i.test(u.trim()))
    .map((u) => u.trim())
    .slice(0, 200);
}

function foreignPart(entry: AddonEntry, manifestUrl: string): ForeignAddon {
  return {
    manifestUrl: entry.manifestUrl ?? manifestUrl,
    animeOnly: entry.animeOnly,
    requiresConfig: entry.requiresConfig || undefined,
    fields: entry.fields,
    module: entry.module,
  };
}

function repoEntry(entry: AddonEntry, url: string): StreamRepoEntry {
  return {
    // Seanime allows one id for two kinds of extension; the list needs them apart.
    id: entry.format === "sora" ? entry.id : `${entry.format.slice(8)}.${entry.id}`,
    name: entry.name,
    version: entry.version,
    entry: entry.codeUrl ?? "",
    icon: entry.icon,
    description: entry.description,
    author: entry.author,
    lang: entry.lang,
    types: entry.types,
    idPrefixes: ANIME_PREFIXES,
    hosts: [],
    settings: entry.fields.length > 0,
    nsfw: entry.nsfw,
    enabled: true,
    format: entry.format as StreamEntryFormat,
    foreign: foreignPart(entry, url),
  };
}

/** The entries Harbor can use, and how many it can't. Throws the reason when there are none. */
export function foreignEntries(
  found: AddonEntry[],
  url: string,
): { format: ForeignFormat; entries: StreamRepoEntry[]; skipped: number } {
  const usable = found.filter((e) => !e.problem);
  if (!usable.length) {
    const reason = found.find((e) => e.problem)?.problem;
    throw reason ? new PluginError("not-supported", reason) : new PluginError("not-a-repo");
  }
  return {
    format: found[0].format === "sora" ? "sora" : "seanime-stream",
    entries: usable.map((e) => repoEntry(e, url)),
    skipped: found.length - usable.length,
  };
}

/** A repository row with what its own manifest says now. Rows of a list leave the version out. */
export async function currentForeignEntry(
  listed: StreamRepoEntry,
  fetchJson: (url: string) => Promise<unknown>,
): Promise<{ entry: StreamRepoEntry; found: AddonEntry }> {
  const url = listed.foreign?.manifestUrl;
  if (!url) throw new PluginError("no-answer");
  const all = foreignListing(await fetchJson(assertSafeUrl(url)), url) ?? [];
  // A Sora list names a module its own way, so a link to one module is that module.
  const found =
    all.find((e) => repoEntry(e, url).id === listed.id) ??
    (listed.format === "sora" && all.length === 1 ? all[0] : undefined);
  if (!found) throw new PluginError("no-answer");
  if (found.problem) throw new PluginError("not-supported", found.problem);
  const fresh = repoEntry(found, url);
  return {
    found,
    entry: {
      ...fresh,
      id: listed.id,
      icon: fresh.icon ?? listed.icon,
      description: fresh.description ?? listed.description,
      lang: fresh.lang.length ? fresh.lang : listed.lang,
      nsfw: fresh.nsfw || listed.nsfw,
    },
  };
}

/** The code ready to keep: plain JavaScript, with the settings a Sora module names in it. */
export async function prepareForeignCode(
  entry: StreamRepoEntry,
  found: AddonEntry,
  code: string,
): Promise<{ entry: StreamRepoEntry; code: string }> {
  if (!code.trim())
    throw new PluginError("not-supported", "The extension's manifest has no code in it.");
  if (found.codeLanguage === "typescript") {
    try {
      return { entry, code: await readTypeScript(code) };
    } catch {
      throw new PluginError("not-supported", "The extension's TypeScript couldn't be read.");
    }
  }
  if (entry.format !== "sora" || !entry.foreign) return { entry, code };
  const fields = soraFields(code);
  return {
    entry: { ...entry, settings: fields.length > 0, foreign: { ...entry.foreign, fields } },
    code,
  };
}

/** Why an add-on isn't asked about this title, or null when it is. */
export function foreignSkip(
  plugin: Pick<InstalledStreamPlugin, "format" | "foreign">,
  request: { title: string; anime?: unknown },
  missing: string[],
): string | null {
  if (!isForeignFormat(plugin.format)) return null;
  if (plugin.foreign?.animeOnly !== false && !request.anime)
    return `Anime only, and ${request.title || "this title"} isn't known as one`;
  if (!request.title.trim() && !request.anime) return "No title to search for";
  return missing.length ? `Needs its settings first: ${missing.join(", ")}` : null;
}
