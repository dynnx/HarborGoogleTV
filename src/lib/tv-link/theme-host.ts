import {
  getCustomThemes,
  hydrateCustomThemes,
  removeCustomTheme,
  saveCustomTheme,
  subscribeCustomThemes,
} from "@/lib/custom-themes";
import type { Settings } from "@/lib/settings";
import { safeFetch } from "@/lib/safe-fetch";
import { setItemWithRecovery } from "@/lib/storage-recovery";
import { DEFAULT_THEME, fontPairForTheme, getThemeById, type ActiveThemeId } from "@/lib/theme";
import { nextBackgroundImage } from "@/lib/theme-background";
import { canonical } from "./sync";
import { pictureStamp, themeLines } from "./theme-lines";
import {
  ART_MAX,
  parseColor,
  portableColors,
  sharedThemes,
  type PortableTheme,
  type ThemeStores,
} from "./theme-share";

const FOLLOWS_KEY = "harbor.tvlink.theme.follows.v1";
const SHOWN_KEY = "harbor.tvlink.theme.shown.v1";
const LONGEST_SIDE = 1600;

// ── "Use the same theme on all devices", for this device only ───────────────────────────

const watchers = new Set<() => void>();

export function themeFollows(): boolean {
  try {
    return localStorage.getItem(FOLLOWS_KEY) === "1";
  } catch {
    return false;
  }
}

export function setThemeFollows(on: boolean): void {
  setItemWithRecovery(FOLLOWS_KEY, on ? "1" : "0");
  watchers.forEach((notify) => notify());
}

/** Someone who signs in wants their devices alike, unless they have said otherwise here. */
export function followThemesUnlessTold(): void {
  try {
    if (localStorage.getItem(FOLLOWS_KEY) !== null) return;
  } catch {
    return;
  }
  setThemeFollows(true);
}

export function subscribeThemeFollows(notify: () => void): () => void {
  watchers.add(notify);
  return () => void watchers.delete(notify);
}

// ── what the page shows ─────────────────────────────────────────────────────────────────

/** Any CSS colour as it is painted, for the forms that can't be read from their text. */
function painted(text: string): ReturnType<typeof parseColor> {
  const known = parseColor(text);
  if (known || !text.trim()) return known;
  const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!pen) return null;
  // An unreadable colour leaves the last one in place, so two tries tell them apart.
  pen.fillStyle = "#010203";
  pen.fillStyle = text;
  const first = pen.fillStyle;
  pen.fillStyle = "#030201";
  pen.fillStyle = text;
  if (pen.fillStyle !== first) return null;
  pen.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255, a / 255];
}

type Shown = Record<string, { of: string; colors: PortableTheme["colors"] }>;

function readShown(): Shown {
  try {
    return (JSON.parse(localStorage.getItem(SHOWN_KEY) ?? "{}") as Shown | null) ?? {};
  } catch {
    return {};
  }
}

/** A theme's CSS may repaint what its tokens say. Only the page knows, while the theme is on. */
function noteShown(settings: Settings, festive: boolean): void {
  const theme = getCustomThemes().find(({ id }) => id === settings.theme.preset);
  if (!theme?.css || festive) return;
  const style = getComputedStyle(document.body);
  const colors = portableColors(
    Object.fromEntries(
      Object.keys(theme.tokens).map((name) => [name, style.getPropertyValue(name)]),
    ),
    painted,
  );
  if (!colors) return;
  const known = new Set(getCustomThemes().map(({ id }) => id));
  const next = Object.fromEntries(Object.entries(readShown()).filter(([id]) => known.has(id)));
  next[theme.id] = { of: pictureStamp(canonical(theme.tokens) + theme.css), colors };
  setItemWithRecovery(SHOWN_KEY, JSON.stringify(next));
}

// ── pictures ────────────────────────────────────────────────────────────────────────────

async function pictureBlob(image: string): Promise<Blob> {
  const response = await (image.startsWith("https://") ? safeFetch(image) : fetch(image));
  if (!response.ok) throw new Error(`picture ${response.status}`);
  return response.blob();
}

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^[^,]*,/, ""));
    reader.onerror = () => reject(reader.error ?? new Error("unreadable"));
    reader.readAsDataURL(blob);
  });
}

async function toJpeg(image: string): Promise<string | null> {
  const ready = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(image)?.[1];
  if (ready && ready.length * 0.75 <= ART_MAX) return ready;
  const picture = await createImageBitmap(await pictureBlob(image));
  try {
    for (const [side, quality] of [
      [LONGEST_SIDE, 0.82],
      [LONGEST_SIDE, 0.65],
      [1280, 0.6],
      [960, 0.5],
    ]) {
      const scale = Math.min(1, side / Math.max(picture.width, picture.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(picture.width * scale));
      canvas.height = Math.max(1, Math.round(picture.height * scale));
      const pen = canvas.getContext("2d");
      if (!pen) return null;
      pen.fillStyle = "#000";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) =>
        canvas.toBlob(done, "image/jpeg", quality),
      );
      if (blob && blob.size <= ART_MAX) return await base64(blob);
    }
    return null;
  } finally {
    picture.close();
  }
}

// ── the host ────────────────────────────────────────────────────────────────────────────

export function createThemeHost(live: {
  settings: () => Settings;
  update: (patch: Partial<Settings>) => void;
  changed: () => void;
}) {
  // The themes are read from disk in their own time, and until then the list looks empty.
  let loaded = false;
  const jpegs = new Map<string, { of: string; jpeg: string | null }>();

  const setTheme = (preset: ActiveThemeId): void => {
    const { theme } = live.settings();
    const before = theme.preset === "custom" ? null : getThemeById(theme.preset);
    const after = preset === "custom" ? null : getThemeById(preset);
    const backgroundImage = nextBackgroundImage(theme.backgroundImage, before, after);
    const fontPair = fontPairForTheme(preset, theme.fontPair);
    live.update({ theme: { ...theme, preset, fontPair, backgroundImage } });
  };

  const stores: ThemeStores = {
    loaded: () => loaded,
    themes: getCustomThemes,
    save: (theme) => {
      const held = getCustomThemes().find(({ id }) => id === theme.id);
      const { theme: current } = live.settings();
      const wears =
        current.preset === theme.id && current.backgroundImage === held?.background?.image;
      saveCustomTheme(theme);
      if (wears && current.backgroundImage !== (theme.background?.image ?? null))
        live.update({ theme: { ...current, backgroundImage: theme.background?.image ?? null } });
    },
    remove: (id) => {
      if (live.settings().theme.preset === id) setTheme(DEFAULT_THEME.preset);
      removeCustomTheme(id);
    },
    shown: (theme) => {
      const held = theme.css ? readShown()[theme.id] : undefined;
      return held?.of === pictureStamp(canonical(theme.tokens) + theme.css)
        ? held?.colors
        : (portableColors(theme.tokens, painted) ?? undefined);
    },
    own: () => {
      const { theme } = live.settings();
      if (!theme.customColors) return null;
      const image = theme.preset === "custom" ? theme.backgroundImage : null;
      return {
        colors: theme.customColors,
        fontPair: theme.fontPair,
        image,
        dim: theme.backgroundDim,
      };
    },
    jpeg: (id) => jpegs.get(id)?.jpeg ?? undefined,
    active: () => live.settings().theme.preset,
    use: (id) => setTheme(id as ActiveThemeId),
    known: (id) => getThemeById(id) !== null,
    follows: themeFollows,
  };

  let making: Promise<void> = Promise.resolve();
  /** Makes the pictures that are missing, one at a time, and looks again when one is ready. */
  const prepare = (): void => {
    making = making.then(async () => {
      if (!loaded) return;
      for (const { theme, image } of sharedThemes(stores)) {
        const of = image ? pictureStamp(image) : "";
        if (!image || jpegs.get(theme.id)?.of === of) continue;
        const jpeg = await toJpeg(image).catch(() => null);
        jpegs.set(theme.id, { of, jpeg });
        if (jpeg) live.changed();
      }
    });
  };

  return {
    lines: themeLines(stores),
    prepare,
    note: noteShown,
    listen: (): Array<() => void> => {
      void hydrateCustomThemes().then(() => {
        loaded = true;
        prepare();
        live.changed();
      });
      return [
        subscribeThemeFollows(live.changed),
        subscribeCustomThemes(() => {
          prepare();
          live.changed();
        }),
      ];
    },
  };
}
