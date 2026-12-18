import type { Json, SyncLine } from "./sync";
import { ADDON_PREFIX, addonKey } from "./vault-lines";

/** Extensions made for reading and watching, the ones that aren't Stremio addons. */
export const EXTENSION_PREFIX = "key|ext|";

/**
 * One extension as every Harbor names it: the format's shared name, the extension's own id without
 * any app's prefix, and the address it (or the list it is in) is installed from.
 */
export type SharedExtension = { format: string; id: string; url: string; off?: boolean };

/**
 * Stands for an extension: the hash `addonKey` uses, over its format and id. A Sora module has no id
 * of its own, so its address is what tells it apart. Seanime's ids ignore case.
 */
export function extensionKey({ format, id, url }: SharedExtension): string {
  const name = format === "sora" ? url : format === "seanime-manga" ? id.toLowerCase() : id;
  return EXTENSION_PREFIX + addonKey(`${format}\n${name}`).slice(ADDON_PREFIX.length);
}

const isAddress = (url: unknown): url is string =>
  typeof url === "string" && url.length <= 4000 && /^https?:\/\/[^\s/]+/i.test(url);

/** What came under a key, or null when it isn't an extension or isn't the one the key stands for. */
export function readExtension(key: string, value: Json): SharedExtension | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { format, id, url, off } = value;
  if (typeof format !== "string" || !format || format.length > 40) return null;
  if (typeof id !== "string" || !id || id.length > 400 || !isAddress(url)) return null;
  const extension: SharedExtension = { format, id, url, off: off === true };
  return extensionKey(extension) === key ? extension : null;
}

export function extensionLine(stores: {
  /** Null while the installed extensions aren't known yet. */
  read: () => SharedExtension[] | null;
  place: (changes: Record<string, Json>) => void;
}): SyncLine {
  return {
    key: EXTENSION_PREFIX,
    read: () => {
      const list = stores.read();
      if (!list) return null;
      const out: Record<string, Json> = {};
      for (const extension of list) {
        const { format, id, url, off } = extension;
        // One pasted in as text has no address another device could get it from.
        if (!isAddress(url)) continue;
        out[extensionKey(extension)] = off ? { format, id, url, off: true } : { format, id, url };
      }
      return out;
    },
    // One that couldn't be installed yet, or that this app can't run, stays known and is offered again.
    retry: true,
    write: stores.place,
  };
}
