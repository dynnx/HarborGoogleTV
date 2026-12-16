import type { InstalledPlugin } from "../plugins/types";

/** A field a Seanime extension asks its user to fill in. */
export type SeanimeField = { name: string; label: string; default: string };

/** What Harbor reads from a Seanime extension manifest. */
export type SeanimeManifest = {
  id: string;
  name: string;
  version: string;
  type: string;
  language: string;
  manifestUrl: string;
  description?: string;
  icon?: string;
  website?: string;
  lang?: string;
  payload?: string;
  payloadUrl?: string;
  development: boolean;
  fields: SeanimeField[];
  requiresConfig: boolean;
};

export const SEANIME_PREFIX = "sx-";

const VALID_ID = /^[A-Za-z][A-Za-z0-9-]{1,38}[A-Za-z0-9]$/;

function text(value: unknown, max = 2048): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function webUrl(value: unknown): string | undefined {
  const raw = text(value);
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function parseFields(raw: unknown): SeanimeField[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).flatMap((field) => {
    const name = text(field?.name, 80);
    if (!name) return [];
    return [
      {
        name,
        label: text(field.label, 120) ?? name,
        default: field.default == null ? "" : String(field.default).slice(0, 2048),
      },
    ];
  });
}

export function parseSeanimeManifest(raw: unknown, manifestUrl: string): SeanimeManifest | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const id = text(o.id, 64);
  const name = text(o.name, 120);
  const type = text(o.type, 64);
  if (!id || !name || !type) return null;
  const config = (o.userConfig ?? {}) as Record<string, unknown>;
  return {
    id,
    name,
    type,
    version: text(o.version, 40) ?? "0",
    language: (text(o.language, 24) ?? "javascript").toLowerCase(),
    manifestUrl: webUrl(o.manifestURI) ?? manifestUrl,
    description: text(o.description, 600),
    icon: webUrl(o.icon),
    website: webUrl(o.website),
    lang: text(o.lang, 24),
    payload: typeof o.payload === "string" && o.payload.trim() ? o.payload : undefined,
    payloadUrl: webUrl(o.payloadURI),
    development: o.isDevelopment === true,
    fields: parseFields(config?.fields),
    requiresConfig: config?.requiresConfig === true,
  };
}

/** Why this extension can't run here, or null when it can. Shown as it is. */
export function seanimeProblem(manifest: SeanimeManifest): string | null {
  if (manifest.type !== "manga-provider") return "Harbor runs manga extensions only.";
  if (manifest.language !== "javascript" && manifest.language !== "typescript")
    return "This extension is written in a language Harbor can't run.";
  if (manifest.development) return "This is a development copy, which can't be installed.";
  if (!VALID_ID.test(manifest.id)) return "The extension's manifest has an invalid id.";
  if (manifest.requiresConfig && manifest.fields.some((field) => !field.default))
    return "This extension needs settings of its own, which Harbor on TV can't enter yet.";
  return null;
}

/** github.com's page about a file is not the file; the raw host has that. */
export function rawFileUrl(address: string): string {
  const typed = address.trim();
  const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("not a web address");
  const parts = url.pathname.split("/");
  if (url.hostname === "github.com" && parts.length > 5 && /^(blob|raw)$/.test(parts[3] ?? "")) {
    parts.splice(3, 1);
    return `https://raw.githubusercontent.com${parts.join("/")}`;
  }
  return url.href;
}

export function seanimePreferences(manifest: SeanimeManifest): Record<string, string> {
  return Object.fromEntries(manifest.fields.map((field) => [field.name, field.default]));
}

export function isSeanimePlugin(plugin: InstalledPlugin): boolean {
  return plugin.format === "seanime";
}

/** "1.10.0" is newer than "1.9.2". */
export function isNewerVersion(offered: string, held: string): boolean {
  return offered.localeCompare(held, undefined, { numeric: true, sensitivity: "base" }) > 0;
}
