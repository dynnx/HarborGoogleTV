/** What a Grayjay plugin's JSON config says, read without trusting any of it. */
export type GrayjaySetting = {
  key: string;
  name: string;
  description: string;
  kind: "toggle" | "choice" | "text" | "heading";
  /** As Grayjay stores it: "true", "0" for the first choice, or plain text. */
  fallback: string;
  options: string[];
  /** Only shown while this other setting is on. */
  needs: string;
  warning: string;
};

export type GrayjayConfig = {
  id: string;
  name: string;
  description: string;
  author: string;
  authorUrl: string;
  platformUrl: string;
  sourceUrl: string;
  scriptUrl: string;
  icon: string;
  version: number;
  packages: string[];
  optionalPackages: string[];
  allowUrls: string[];
  allowEval: boolean;
  usesSignIn: boolean;
  usesCaptcha: boolean;
  signature: string;
  publicKey: string;
  settings: GrayjaySetting[];
  changelog: Record<string, string[]>;
  /** The file itself, which the plugin is handed when it starts. */
  raw: Record<string, unknown>;
};

export type GrayjayEntry = { name: string; configUrl: string; description: string; icon: string };
export type GrayjayListing =
  | { kind: "config"; config: GrayjayConfig }
  | { kind: "list"; entries: GrayjayEntry[] };

const SUPPORTED_PACKAGES = new Set(["http", "httpimp", "domparser", "utilities"]);

const text = (value: unknown, max = 500): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const words = (value: unknown, max = 200): string[] =>
  Array.isArray(value)
    ? value
        .map((v) => text(v))
        .filter(Boolean)
        .slice(0, max)
    : [];

/** Resolves a link in a config against the config's own address. Only https is ever used. */
export function webAddress(value: unknown, base?: string): string {
  const raw = text(value, 2000);
  if (!raw) return "";
  if (/^https:\/\//i.test(raw)) return raw;
  if (/^http:\/\//i.test(raw)) return raw.replace(/^http:/i, "https:");
  if (!base || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return "";
  const at = /^(https:\/\/[^/?#]+)([^?#]*)/i.exec(base);
  if (!at) return "";
  if (raw.startsWith("//")) return `https:${raw}`;
  const folder = at[2].replace(/[^/]*$/, "") || "/";
  const parts: string[] = [];
  for (const bit of (raw.startsWith("/") ? raw : folder + raw).split("/")) {
    if (bit === "..") parts.pop();
    else if (bit !== "." && bit !== "") parts.push(bit);
  }
  return `${at[1]}/${parts.join("/")}`;
}

function readSetting(value: unknown): GrayjaySetting | null {
  if (!value || typeof value !== "object") return null;
  const s = value as Record<string, unknown>;
  const type = text(s.type).toLowerCase();
  const kind =
    type === "boolean"
      ? "toggle"
      : type === "dropdown"
        ? "choice"
        : type === "header"
          ? "heading"
          : type === "text" || type === "string" || type === "number"
            ? "text"
            : null;
  const key = text(s.variable);
  if (!kind || (!key && kind !== "heading")) return null;
  const given = s.default;
  return {
    key,
    name: text(s.name) || key,
    description: text(s.description, 2000),
    kind,
    fallback: given == null ? (kind === "toggle" ? "false" : kind === "choice" ? "0" : "") : String(given),
    options: words(s.options, 500),
    needs: text(s.dependency),
    warning: text(s.warningDialog, 1000),
  };
}

export function parseConfig(value: unknown, url: string): GrayjayConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not-a-config");
  const c = value as Record<string, unknown>;
  const name = text(c.name, 120);
  const scriptUrl = webAddress(c.scriptUrl, url);
  if (!name || !scriptUrl) throw new Error("not-a-config");
  const changelog: Record<string, string[]> = {};
  if (c.changelog && typeof c.changelog === "object" && !Array.isArray(c.changelog)) {
    for (const [version, notes] of Object.entries(c.changelog as Record<string, unknown>)) {
      changelog[version] = typeof notes === "string" ? [text(notes)] : words(notes, 20);
    }
  }
  return {
    id: text(c.id, 80) || scriptUrl,
    name,
    description: text(c.description, 1000),
    author: text(c.author, 120),
    authorUrl: webAddress(c.authorUrl, url),
    platformUrl: webAddress(c.platformUrl, url),
    sourceUrl: webAddress(c.sourceUrl, url) || url,
    scriptUrl,
    icon: webAddress(c.iconUrl, url),
    version: Math.max(0, Math.floor(Number(c.version)) || 0),
    packages: words(c.packages),
    optionalPackages: words(c.packagesOptional),
    allowUrls: words(c.allowUrls),
    allowEval: c.allowEval === true,
    usesSignIn: !!c.authentication || !!c.authenticationDesktop,
    usesCaptcha: !!c.captcha || !!c.captchaDesktop,
    signature: text(c.scriptSignature, 4000),
    publicKey: text(c.scriptPublicKey, 4000),
    settings: (Array.isArray(c.settings) ? c.settings : [])
      .map(readSetting)
      .filter((s): s is GrayjaySetting => s !== null),
    changelog,
    raw: c,
  };
}

/** Required packages Harbor has no equivalent for. The plugin cannot be added while any is listed. */
export function missingPackages(config: GrayjayConfig): string[] {
  return config.packages.filter((name) => !SUPPORTED_PACKAGES.has(name.toLowerCase()));
}

/** A link leads to one plugin's config, or to a list of them in any of the shapes lists come in. */
export function parseListing(json: unknown, url: string): GrayjayListing {
  let value = json;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value.replace(/^﻿/, ""));
    } catch {
      throw new Error("not-a-config");
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const box = value as Record<string, unknown>;
    if (box.scriptUrl) return { kind: "config", config: parseConfig(box, url) };
    value = box.sources ?? box.plugins ?? box.configs;
  }
  if (!Array.isArray(value)) throw new Error("not-a-config");
  const seen = new Set<string>();
  const entries: GrayjayEntry[] = [];
  for (const row of value.slice(0, 1000)) {
    const r = (typeof row === "string" ? { sourceUrl: row } : row) as Record<string, unknown> | null;
    if (!r || typeof r !== "object") continue;
    const configUrl = webAddress(r.sourceUrl ?? r.configUrl ?? r.url, url);
    if (!configUrl || seen.has(configUrl)) continue;
    seen.add(configUrl);
    entries.push({
      name: text(r.name, 120) || configUrl.replace(/^https:\/\//, "").split("/")[0],
      configUrl,
      description: text(r.description, 300),
      icon: webAddress(r.iconUrl ?? r.icon, configUrl),
    });
  }
  if (!entries.length) throw new Error("not-a-config");
  return { kind: "list", entries };
}

/** Grayjay's own rule: a plain entry is that host only, a leading dot adds every host under it. */
export function addressAllowed(url: string, allowUrls: readonly string[]): boolean {
  const m = /^https?:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(url);
  if (!m) return false;
  const host = m[1].toLowerCase();
  return allowUrls.some((entry) => {
    const rule = entry
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/[/:].*$/, "");
    if (rule === "everywhere") return true;
    if (rule.startsWith(".")) return host === rule.slice(1) || host.endsWith(rule);
    return rule !== "" && host === rule;
  });
}

/** A pasted link as a web address, or "" when it isn't one. Grayjay's own link form works too. */
export function cleanLink(link: string): string {
  let raw = link.trim().replace(/^grayjay:\/\/plugin\//i, "");
  try {
    if (/^https?%3A/i.test(raw)) raw = decodeURIComponent(raw);
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;
    const url = new URL(raw);
    if (url.protocol === "http:") url.protocol = "https:";
    return url.protocol === "https:" && url.hostname.includes(".") ? url.href : "";
  } catch {
    return "";
  }
}

type Placed = { config: GrayjayConfig; configUrl: string };

/** What an installed plugin would become. Anyone can write any id into a config, so only the key
 *  proves it is the same author; without a key the address has to be the same. */
export function compareConfigs(installed: Placed, offered: Placed) {
  const known = new Set(installed.config.allowUrls);
  return {
    samePlugin: installed.config.id === offered.config.id,
    sameAuthor: installed.config.publicKey
      ? installed.config.publicKey === offered.config.publicKey
      : installed.configUrl === offered.configUrl,
    newer: offered.config.version > installed.config.version,
    newAddresses: offered.config.allowUrls.filter((entry) => !known.has(entry)),
  };
}

/** The script can fetch code from its site and run it, still inside Harbor's sandbox. */
export function runsFetchedCode(config: GrayjayConfig, script: string): boolean {
  return config.allowEval || /\beval\s*\(|\bnew\s+Function\s*\(|\bFunction\s*\(/.test(script);
}
