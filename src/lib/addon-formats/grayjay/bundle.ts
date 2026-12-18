// The same parts for the iPhone and Apple TV apps, inside addon-formats.js: text in, text out.
// README.md beside this file is the contract.
import {
  addressAllowed,
  cleanLink,
  compareConfigs,
  missingPackages,
  parseListing,
  runsFetchedCode,
  type GrayjayConfig,
} from "./config";
import { compose } from "./index";

/** The web address a pasted link stands for, or "". */
export const grayjayLink = (link: string): string => cleanLink(link);

/** What a downloaded file is: `{kind:"config", config, missingPackages}` or `{kind:"list", entries}`.
 *  Throws `not-a-config` when it is neither. */
export function grayjayRead(text: string, url: string): string {
  const found = parseListing(text, url);
  return JSON.stringify(
    found.kind === "config" ? { ...found, missingPackages: missingPackages(found.config) } : found,
  );
}

/** One DER element at `at`: its tag, and where its content starts and ends. */
function element(der: string, at: number) {
  let size = der.charCodeAt(at + 1);
  let start = at + 2;
  if (size & 0x80) {
    const bytes = size & 0x7f;
    if (bytes < 1 || bytes > 3) throw new Error("not a key");
    size = 0;
    for (let i = 0; i < bytes; i++) size = size * 256 + der.charCodeAt(start + i);
    start += bytes;
  }
  if (!(start + size <= der.length)) throw new Error("not a key");
  return { tag: der.charCodeAt(at), start, end: start + size };
}

/** Configs hold the key with a header naming its kind. Apple's Security framework wants it without. */
function bareKey(spki: string): string {
  const der = atob(spki.replace(/-----[^-]+-----|\s+/g, ""));
  const outer = element(der, 0);
  const kind = element(der, outer.start);
  const bits = element(der, kind.end);
  // 1.2.840.113549.1.1.1, RSA
  const rsa = "\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01";
  if (outer.tag !== 0x30 || kind.tag !== 0x30 || bits.tag !== 3 || der.charCodeAt(bits.start) !== 0)
    throw new Error("not a key");
  if (!der.slice(kind.start, kind.end).startsWith(rsa)) throw new Error("not a key");
  return btoa(der.slice(bits.start + 1, bits.end));
}

/** `{state:"unsigned"}`, `{state:"invalid"}`, or `{state:"check", publicKey, signature}` in base64. */
export function grayjaySignature(configJSON: string): string {
  const { signature, publicKey } = JSON.parse(configJSON) as GrayjayConfig;
  if (!signature && !publicKey) return JSON.stringify({ state: "unsigned" });
  try {
    if (!signature || !publicKey) throw new Error("half of it is missing");
    const mark = btoa(atob(signature.replace(/\s+/g, "")));
    return JSON.stringify({ state: "check", publicKey: bareKey(publicKey), signature: mark });
  } catch {
    return JSON.stringify({ state: "invalid" });
  }
}

/** Whether a plugin with this `allowUrls` list may ask for `url`. */
export const grayjayAllowed = (url: string, allowUrlsJSON: string): boolean =>
  addressAllowed(url, JSON.parse(allowUrlsJSON) as string[]);

/** `{samePlugin, sameAuthor, newer, newAddresses}` */
export const grayjayCompare = (
  installedJSON: string,
  installedUrl: string,
  offeredJSON: string,
  offeredUrl: string,
): string =>
  JSON.stringify(
    compareConfigs(
      { config: JSON.parse(installedJSON) as GrayjayConfig, configUrl: installedUrl },
      { config: JSON.parse(offeredJSON) as GrayjayConfig, configUrl: offeredUrl },
    ),
  );

export const grayjayRunsFetchedCode = (configJSON: string, script: string): boolean =>
  runsFetchedCode(JSON.parse(configJSON) as GrayjayConfig, script);

/** The plugin as a whole script that needs one global, `harbor`. `metaJSON` is
 *  `{config, settings?, savedState?}` with `config` as `grayjayRead` gave it. */
export function grayjayCompose(script: string, metaJSON: string): string {
  const meta = JSON.parse(metaJSON) as {
    config: GrayjayConfig;
    settings?: Record<string, string>;
    savedState?: string | null;
  };
  return compose(script, { ...meta, config: meta.config.raw });
}
