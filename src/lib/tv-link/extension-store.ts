import {
  ebookExtensionsKnown,
  installedEBookPlugins,
  loadEBookExtensions,
} from "@/lib/ebook/extensions";
import { AIDOKU_PREFIX } from "@/lib/manga/plugins/aidoku";
import {
  installedPluginsKnown,
  installedPluginsSync,
  loadInstalledPlugins,
} from "@/lib/manga/plugins/store";
import { installSeanime, lookUpSeanime } from "@/lib/manga/seanime/install";
import { SEANIME_PREFIX } from "@/lib/manga/seanime/manifest";
import {
  loadMangayomiSources,
  mangayomiSourcesKnown,
  mangayomiSourcesSync,
} from "@/lib/manga/sources/mangayomi/store";
import { LNREADER_PREFIX } from "@/lib/ebook/lnreader";
import { kindFor, subscribePluginKinds, type PluginKind } from "@/lib/plugins";
import { normalizeRepoUrl, repoUrlCandidates } from "@/lib/streams/plugins/manifest";
import {
  installedStreamPluginsKnown,
  installedStreamPluginsSync,
  loadInstalledStreamPlugins,
} from "@/lib/streams/plugins/store";
import { extensionKey, readExtension, type SharedExtension } from "./extension-lines";
import type { Json } from "./sync";

const TRY_AGAIN_MS = 600_000;

type Held = SharedExtension & { kind: PluginKind; localId: string };

/** The formats this Harbor runs, by their shared names, and where each is kept here. */
const KINDS: Record<string, { kind: PluginKind; prefix?: string }> = {
  "seanime-manga": { kind: "manga", prefix: SEANIME_PREFIX },
  aidoku: { kind: "manga", prefix: AIDOKU_PREFIX },
  mangayomi: { kind: "manga" },
  "harbor-manga": { kind: "manga" },
  lnreader: { kind: "ebook", prefix: LNREADER_PREFIX },
  "harbor-ebook": { kind: "ebook" },
  nuvio: { kind: "stream" },
  "seanime-stream": { kind: "stream" },
  "seanime-torrent": { kind: "stream" },
  sora: { kind: "stream" },
  "harbor-stream": { kind: "stream" },
};

/** The names the formats have in this app, where they aren't the shared ones. */
const SHARED: Record<PluginKind, Record<string, string>> = {
  manga: { harbor: "harbor-manga", seanime: "seanime-manga" },
  ebook: { harbor: "harbor-ebook" },
  stream: { harbor: "harbor-stream", "provider-script": "nuvio" },
};

function heldExtensions(): Held[] {
  const held = (
    kind: PluginKind,
    localId: string,
    own: string,
    id: string,
    url: string,
    on: boolean,
  ): Held | null => {
    const format = SHARED[kind][own] ?? own;
    const rule = KINDS[format];
    if (rule?.kind !== kind) return null;
    const prefix = rule.prefix ?? "";
    return {
      kind,
      localId,
      format,
      id: id.startsWith(prefix) ? id.slice(prefix.length) : id,
      url,
      off: !on,
    };
  };
  return [
    ...installedPluginsSync().map((p) =>
      held("manga", p.id, p.format ?? "harbor", p.id, p.repoUrl, p.enabled),
    ),
    ...mangayomiSourcesSync().map((r) =>
      held("manga", r.id, "mangayomi", r.id, r.repoUrl, r.enabled),
    ),
    ...installedEBookPlugins().map((p) =>
      held("ebook", p.id, p.format ?? "harbor", p.id, p.repoUrl, p.enabled),
    ),
    ...installedStreamPluginsSync().map((p) =>
      held("stream", p.id, p.format, p.entryId, p.foreign?.manifestUrl || p.repoUrl, p.enabled),
    ),
  ].filter((extension) => extension !== null);
}

const heldAs = (key: string): Held | undefined =>
  heldExtensions().find((extension) => extensionKey(extension) === key);

async function install({ format, id, url }: SharedExtension): Promise<void> {
  const { kind, prefix = "" } = KINDS[format]!;
  if (format === "seanime-manga") {
    const found = await lookUpSeanime(url);
    const wanted = found.find((m) => m.id.toLowerCase() === id.toLowerCase());
    if (!wanted) throw new Error("That extension isn't at its address any more.");
    await installSeanime(wanted);
    return;
  }
  const adapter = kindFor(kind);
  await adapter.load();
  const addresses = repoUrlCandidates(normalizeRepoUrl(url));
  let repo = adapter.repos().find((r) => addresses.includes(r.url));
  if (repo) await adapter.refreshRepo(repo.url);
  else repo = await adapter.addRepo(url);
  const entries = adapter.repos().find((r) => r.url === repo.url)?.entries ?? repo.entries;
  const wanted =
    entries.find((entry) => entry.id === prefix + id) ??
    (format === "sora" && entries.length === 1 ? entries[0] : undefined);
  if (!wanted) throw new Error("That extension isn't at its address any more.");
  await adapter.install(repo.url, wanted.id);
}

/**
 * The installed manga, book and stream extensions, and what another device did to them. They are
 * downloaded from their own addresses, one after the other; one that fails is tried again later.
 */
export function createExtensionStore(pid: () => string, changed: () => void) {
  const queue = new Map<string, Json>();
  const failed = new Map<string, number>();
  let placing = false;

  const placeOne = async (key: string, value: Json): Promise<void> => {
    const owner = pid();
    let held = heldAs(key);
    if (value === null) {
      failed.delete(key);
      if (held) await kindFor(held.kind).uninstall(held.localId);
      return;
    }
    const wanted = readExtension(key, value);
    if (!wanted) return;
    if (!held) {
      try {
        await install(wanted);
        if (pid() !== owner) return;
        held = heldAs(key);
        if (!held) throw new Error("It was installed under another name.");
        failed.delete(key);
      } catch (error) {
        failed.set(key, Date.now());
        console.warn("[tv-link] a synced extension could not be installed", wanted.id, error);
        return;
      }
    }
    if (held.off !== (wanted.off === true))
      await kindFor(held.kind).setEnabled(held.localId, wanted.off !== true);
  };

  /** Those that can't be had here, or not yet, would otherwise be asked for at every look. */
  const worthTrying = (key: string, value: Json): boolean => {
    if (value === null) return true;
    const wanted = readExtension(key, value);
    return (
      !!wanted && !!KINDS[wanted.format] && Date.now() - (failed.get(key) ?? 0) >= TRY_AGAIN_MS
    );
  };

  const drain = async (): Promise<void> => {
    placing = true;
    try {
      for (let next = queue.entries().next(); !next.done; next = queue.entries().next()) {
        const [key, value] = next.value;
        await placeOne(key, value).catch((error) =>
          console.warn("[tv-link] a synced extension could not be changed", error),
        );
        // A newer wish for the same one may have come in meanwhile.
        if (queue.get(key) === value) queue.delete(key);
      }
    } finally {
      placing = false;
      changed();
    }
  };

  return {
    read: (): SharedExtension[] | null =>
      // Half done, an extension just installed would pass for one that was switched on here.
      !placing &&
      installedPluginsKnown() &&
      mangayomiSourcesKnown() &&
      ebookExtensionsKnown() &&
      installedStreamPluginsKnown()
        ? heldExtensions()
        : null,
    place: (changes: Record<string, Json>): void => {
      for (const [key, value] of Object.entries(changes))
        if (worthTrying(key, value)) queue.set(key, value);
      if (!placing && queue.size > 0) void drain();
    },
    listen: (): (() => void) => {
      void Promise.allSettled([
        loadInstalledPlugins(),
        loadMangayomiSources(),
        loadEBookExtensions(),
        loadInstalledStreamPlugins(),
      ]).then(changed);
      return subscribePluginKinds(changed);
    },
  };
}
