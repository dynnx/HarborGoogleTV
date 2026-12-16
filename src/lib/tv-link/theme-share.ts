import type { CustomTheme } from "@/lib/custom-themes";
import { customColorsToTokens, type CustomColors, type FontPairId } from "@/lib/theme";
import type { Json } from "./sync";
import { cleanNumber, cleanText } from "./types";

// A theme as every Harbor app understands it: colours, a background picture and the kind of
// headings. Its CSS, scripts, HTML and layout are for this app only and never leave it.

/** The person's own colours, which have no id of their own here. */
export const OWN_COLORS = "user:own-colors";
export const ART_MAX = 300 * 1024;
const ART_ACCEPTED = 600 * 1024;

const FIELDS = {
  canvas: "--color-canvas",
  surface: "--color-surface",
  elevated: "--color-elevated",
  raised: "--color-raised",
  ink: "--color-ink",
  inkMuted: "--color-ink-muted",
  inkSubtle: "--color-ink-subtle",
  edge: "--color-edge",
  edgeSoft: "--color-edge-soft",
  accent: "--color-accent",
  danger: "--color-danger",
} as const;
type Field = keyof typeof FIELDS;
const names = Object.keys(FIELDS) as Field[];
/** These stay see-through: they are lines drawn over whatever is below. */
const THIN = new Set<Field>(["edge", "edgeSoft"]);

export type PortableTheme = {
  id: string;
  name: string;
  credit: string;
  colors: Record<Field, string>;
  background: { dim: number } | null;
  serif: boolean;
};

type Rgba = [r: number, g: number, b: number, a: number];

const clamp = (value: number): number => Math.min(1, Math.max(0, value));
const gamma = (x: number): number => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

/** CSS writes a number, a percentage of `whole`, or an angle. */
function amount(text: string | undefined, whole: number): number {
  if (!text || text === "none") return 0;
  const value = Number.parseFloat(text);
  return text.endsWith("%") ? (value / 100) * whole : value;
}

function fromOklab(l: number, a: number, b: number, alpha: number): Rgba {
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clamp(gamma(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S)),
    clamp(gamma(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S)),
    clamp(gamma(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S)),
    alpha,
  ];
}

/** A CSS colour as sRGB, or null for a form only the page itself can work out. */
export function parseColor(text: string): Rgba | null {
  const value = text.trim().toLowerCase();
  // A gradient stands for its first colour.
  if (/^[a-z-]*gradient\(/.test(value)) {
    const first = /#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|oklch|oklab|color)\([^()]*\)/.exec(value);
    return first ? parseColor(first[0]) : null;
  }
  const hex = /^#([0-9a-f]{3,8})$/.exec(value)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? hex.replace(/./g, "$&$&") : hex;
    if (full.length !== 6 && full.length !== 8) return null;
    const part = (at: number) => Number.parseInt(full.slice(at, at + 2), 16) / 255;
    return [part(0), part(2), part(4), full.length === 8 ? part(6) : 1];
  }
  const call = /^(rgba?|hsla?|oklch|oklab|color)\(([^()]*)\)$/.exec(value);
  if (!call) return null;
  const parts = call[2].split(/[\s,/]+/).filter(Boolean);
  const space = call[1] === "color" ? parts.shift() : "";
  if (parts.length < 3 || parts.some((part) => part !== "none" && Number.isNaN(parseFloat(part))))
    return null;
  const alpha = parts[3] === undefined ? 1 : clamp(amount(parts[3], 1));
  switch (call[1].replace(/a$/, "")) {
    case "rgb":
      return [0, 1, 2].map((i) => clamp(amount(parts[i], 255) / 255)).concat(alpha) as Rgba;
    case "color":
      if (space !== "srgb") return null;
      return [0, 1, 2].map((i) => clamp(amount(parts[i], 1))).concat(alpha) as Rgba;
    case "hsl": {
      const hue = amount(parts[0], 360);
      const s = clamp(Number.parseFloat(parts[1]) / 100);
      const l = clamp(Number.parseFloat(parts[2]) / 100);
      const part = (n: number) => {
        const k = (n + hue / 30 + 1200) % 12;
        return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      };
      return [part(0), part(8), part(4), alpha];
    }
    case "oklch": {
      const turn = (amount(parts[2], 360) * Math.PI) / 180;
      const chroma = amount(parts[1], 0.4);
      const l = amount(parts[0], 1);
      return fromOklab(l, chroma * Math.cos(turn), chroma * Math.sin(turn), alpha);
    }
    default:
      return fromOklab(amount(parts[0], 1), amount(parts[1], 0.4), amount(parts[2], 0.4), alpha);
  }
}

const over = ([r, g, b, a]: Rgba, below: Rgba): Rgba => [
  r * a + below[0] * (1 - a),
  g * a + below[1] * (1 - a),
  b * a + below[2] * (1 - a),
  1,
];

const toHex = (color: Rgba): string =>
  `#${color.map((part) => Math.round(clamp(part) * 255).toString(16).padStart(2, "0")).join("")}`;

/** The theme's colours worked out for good, or null when one of them can't be. */
export function portableColors(
  tokens: Record<string, string>,
  resolve: (text: string) => Rgba | null = parseColor,
): PortableTheme["colors"] | null {
  const found = {} as Record<Field, Rgba>;
  for (const name of names) {
    const color = resolve(tokens[FIELDS[name]] ?? "");
    if (!color) return null;
    found[name] = color;
  }
  const canvas = over(found.canvas, [0, 0, 0, 1]);
  return Object.fromEntries(
    names.map((name) => [
      name,
      toHex(THIN.has(name) ? found[name] : name === "canvas" ? canvas : over(found[name], canvas)),
    ]),
  ) as PortableTheme["colors"];
}

const SERIF_PAIRS = new Set<string>(["sentient-switzer", "fraunces-inter"]);

function portable(
  theme: Pick<CustomTheme, "id" | "name" | "tokens" | "credit" | "background">,
  fontPair: FontPairId | undefined,
  shown: PortableTheme["colors"] | undefined,
): PortableTheme | null {
  const colors = shown ?? portableColors(theme.tokens);
  if (!colors) return null;
  return {
    id: theme.id,
    name: theme.name.slice(0, 60),
    credit: cleanText(theme.credit?.name, 80) ?? "",
    colors,
    background: pictureOf(theme.background?.image)
      ? { dim: clamp(theme.background?.dim ?? 0.65) }
      : null,
    serif: SERIF_PAIRS.has(fontPair ?? "sentient-switzer"),
  };
}

/** A background that is a picture. Gradients stay here. */
export function pictureOf(image: string | undefined | null): string | null {
  const text = image?.trim() ?? "";
  const inside = /^url\((["']?)([\s\S]*)\1\)$/.exec(text)?.[2] ?? text;
  return /^(?:data:image\/|https:\/\/|blob:)/.test(inside) ? inside : null;
}

export type ThemeStores = {
  loaded: () => boolean;
  themes: () => CustomTheme[];
  save: (theme: CustomTheme) => void;
  remove: (id: string) => void;
  /** Colours the page really shows for a theme whose CSS changes them. */
  shown: (theme: CustomTheme) => PortableTheme["colors"] | undefined;
  own: () => { colors: CustomColors; fontPair: FontPairId; image: string | null; dim: number } | null;
  /** The picture as a JPEG, once it has been made. */
  jpeg: (id: string) => string | undefined;
  /** The theme in use, by this app's name. */
  active: () => string;
  use: (id: string) => void;
  known: (id: string) => boolean;
  follows: () => boolean;
};

/** Every theme that can travel, with the picture it has. */
export function sharedThemes(
  stores: Pick<ThemeStores, "themes" | "own" | "shown">,
): Array<{ theme: PortableTheme; image: string | null }> {
  const out = stores
    .themes()
    .filter((theme) => theme.id !== OWN_COLORS)
    .flatMap((theme) => {
      const made = portable(theme, theme.fontPair, stores.shown(theme));
      return made ? [{ theme: made, image: pictureOf(theme.background?.image) }] : [];
    });
  const own = stores.own();
  if (own) {
    const image = pictureOf(own.image);
    const made = portable(
      {
        id: OWN_COLORS,
        name: "My colors",
        tokens: customColorsToTokens(own.colors),
        ...(image ? { background: { image, dim: own.dim } } : {}),
      },
      own.fontPair,
      undefined,
    );
    if (made) out.push({ theme: made, image });
  }
  return out.slice(0, 40);
}

// ── taking one in ───────────────────────────────────────────────────────────────────────

const luminance = ([r, g, b]: Rgba): number => {
  const line = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b);
};

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(parseColor(a)!), luminance(parseColor(b)!)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Moves a text colour towards white or black until it can be read. */
function readable(color: string, canvas: string, atLeast: number): string {
  if (contrast(color, canvas) >= atLeast) return color;
  const start = parseColor(color)!;
  const end = contrast("#ffffff", canvas) >= contrast("#000000", canvas) ? 1 : 0;
  for (let step = 1; step <= 20; step++) {
    const mixed = start.map((part, i) => (i === 3 ? 1 : part + (end - part) * (step / 20)));
    const next = toHex(mixed as Rgba);
    if (contrast(next, canvas) >= atLeast) return next;
  }
  return end ? "#ffffffff" : "#000000ff";
}

const HEX8 = /^#[0-9a-f]{8}$/i;

/** A theme from another device with only sound values in it, or null. */
export function readPortable(value: Json): PortableTheme | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { id, colors: raw, background } = value;
  const name = cleanText(value.name, 60);
  if (typeof id !== "string" || !/^user:[A-Za-z0-9:._-]{1,115}$/.test(id) || !name) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const colors = {} as PortableTheme["colors"];
  for (const field of names) {
    const color = raw[field];
    if (typeof color !== "string" || !HEX8.test(color)) return null;
    colors[field] = color.toLowerCase();
  }
  const canvas = toHex(over(parseColor(colors.canvas)!, [0, 0, 0, 1]));
  for (const field of names)
    if (!THIN.has(field)) colors[field] = toHex(over(parseColor(colors[field])!, parseColor(canvas)!));
  colors.ink = readable(colors.ink, canvas, 4.5);
  colors.inkMuted = readable(colors.inkMuted, canvas, 3);
  const dim =
    background && typeof background === "object" && !Array.isArray(background)
      ? clamp(cleanNumber(background.dim) ?? 0.65)
      : null;
  return {
    id,
    name,
    credit: cleanText(value.credit, 80) ?? "",
    colors,
    background: dim === null ? null : { dim },
    serif: value.serif === true,
  };
}

const six = (color: string): string => color.slice(0, 7);

/** The theme as this app lists it. What it already had beyond colours stays. */
export function toCustomTheme(theme: PortableTheme, held: CustomTheme | undefined): CustomTheme {
  const tokens: Record<string, string> = { ...held?.tokens };
  for (const name of names) tokens[FIELDS[name]] = theme.colors[name];
  tokens["--color-accent-soft"] = `${six(theme.colors.accent)}2e`;
  const next: CustomTheme = {
    ...held,
    id: theme.id,
    name: theme.name,
    blurb: held?.blurb || "From another of your devices.",
    swatch: [six(theme.colors.canvas), six(theme.colors.elevated), six(theme.colors.accent)],
    tokens,
  };
  if (!held) next.fontPair = theme.serif ? "sentient-switzer" : "general-sans";
  if (theme.credit && !held?.credit) next.credit = { name: theme.credit };
  if (!theme.background && pictureOf(held?.background?.image)) delete next.background;
  else if (theme.background && next.background)
    next.background = { ...next.background, dim: theme.background.dim };
  return next;
}

/** A picture from another device as a data address, when it really is one. */
export function readArt(value: Json): string | null {
  const text =
    value && typeof value === "object" && !Array.isArray(value) ? value.jpeg : undefined;
  if (typeof text !== "string" || text.length > ART_ACCEPTED || !/^[A-Za-z0-9+/]+=*$/.test(text))
    return null;
  if (text.startsWith("/9j/")) return `data:image/jpeg;base64,${text}`;
  return text.startsWith("iVBORw0KGgo") ? `data:image/png;base64,${text}` : null;
}

// Two apps name some built-in themes differently. The desktop's names are the shared ones.
const OTHER_NAMES: Record<string, string> = {
  harbor: "cool-grey",
  crunchy: "crunch",
  royal: "tokyo-night",
  midnight: "tokyo-night",
};
export const ownThemeName = (id: string): string => OTHER_NAMES[id] ?? id;
