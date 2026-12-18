// Reading of loose JSON, with no browser objects: the parsers also run in JavaScriptCore.

export type AddonField = {
  key: string;
  label: string;
  type: "text" | "select" | "toggle";
  defaultValue: string | boolean;
  options?: Array<{ label: string; value: string }>;
  isPassword?: boolean;
  description?: string;
};

/** One add-on found in a link, whatever format it came in. */
export type AddonEntry = {
  format: string;
  id: string;
  name: string;
  /** Empty when a listing doesn't say; the manifest at `manifestUrl` does. */
  version: string;
  manifestUrl?: string;
  codeUrl?: string;
  /** The code itself, when the manifest carries it. */
  code?: string;
  codeLanguage: "javascript" | "typescript";
  icon?: string;
  description?: string;
  author?: string;
  lang: string[];
  /** "movie", "series". Empty for entries that aren't streams. */
  types: string[];
  /** Only titles known to be anime can be asked for. */
  animeOnly: boolean;
  nsfw: boolean;
  fields: AddonField[];
  requiresConfig?: boolean;
  /** Kept with the installed add-on and handed back to `compose`. */
  module?: Record<string, unknown>;
  /** A plain sentence saying why this one can't run here. */
  problem?: string;
};

export function text(value: unknown, max = 2048): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

export function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** A link in a manifest, made whole against the manifest's own address. */
export function linkFrom(value: unknown, base: string): string | undefined {
  const raw = text(value);
  if (!raw || /\s/.test(raw)) return undefined;
  if (/^https?:\/\/[^/]+/i.test(raw)) return raw;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return undefined;
  const origin = /^https?:\/\/[^/?#]+/i.exec(base)?.[0];
  if (!origin) return undefined;
  if (raw.startsWith("//")) return `https:${raw}`;
  const folder = base.replace(/[?#].*$/, "").slice(origin.length).replace(/[^/]*$/, "") || "/";
  const path = (raw.startsWith("/") ? raw : folder + raw).split("/");
  const out: string[] = [];
  for (const part of path) {
    if (part === ".." && out.length > 1) out.pop();
    else if (part !== "." && part !== "..") out.push(part);
  }
  return origin + out.join("/");
}

export function languages(value: unknown): string[] {
  const raw = text(value, 40);
  return raw ? [raw.toLowerCase()] : [];
}
