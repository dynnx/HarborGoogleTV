import { useEffect, useState } from "react";
import { cacheGet, cachePeek, cacheSet } from "@/lib/providers/tmdb/brand-cache";
import { safeFetchBytes } from "@/lib/safe-fetch";

/** "mixed": mostly dark, but with colours of its own that an inverted copy would spoil. */
export type LogoTone = "light" | "dark" | "mixed";

export const LOGO_FILTER: Record<LogoTone, string> = {
  light: "drop-shadow(0 4px 18px rgba(0,0,0,0.55))",
  dark: "grayscale(1) invert(1) contrast(1.15) drop-shadow(0 4px 18px rgba(0,0,0,0.55))",
  mixed: "drop-shadow(0 0 1px rgba(255,255,255,0.9)) drop-shadow(0 0 5px rgba(255,255,255,0.5))",
};

/** "tone2": the first version also remembered "light" for logos it could not read. */
const toneKey = (src: string) => `tone2:${src}`;

const SAMPLE = 64;
const pending = new Map<string, Promise<LogoTone>>();
/** Logos that could not be read. They get another try the next time the app starts. */
const unread = new Set<string>();

function probeUrl(src: string): string {
  const small = src.replace(/\/t\/p\/(w\d+|original)\//, "/t/p/w92/");
  return `${small}${small.includes("?") ? "&" : "?"}tone=1`;
}

function classify(data: Uint8ClampedArray): LogoTone {
  let opaque = 0;
  let faint = 0;
  let vivid = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 96) continue;
    opaque += 1;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    if (Math.max(lum, chroma * 0.9) < 0.42) faint += 1;
    else if (chroma > 0.45) vivid += 1;
  }
  if (opaque === 0 || faint / opaque <= 0.5) return "light";
  return vivid / opaque > 0.08 ? "mixed" : "dark";
}

function measure(url: string): Promise<LogoTone | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) return resolve(null);
      try {
        const scale = Math.min(SAMPLE / img.naturalWidth, SAMPLE / img.naturalHeight, 1);
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(classify(ctx.getImageData(0, 0, w, h).data));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Some picture servers (Metahub is one) send their cross-origin header twice, which makes the
 * picture unreadable to a canvas. The file itself is still readable when the app fetches it, as
 * bytes: the plain fetch hands the app text, which breaks a picture.
 */
async function measureFetched(src: string): Promise<LogoTone | null> {
  try {
    const res = await safeFetchBytes(src, undefined, 15_000, 2 * 1024 * 1024);
    if (!res.ok) return null;
    const url = URL.createObjectURL(await res.blob());
    try {
      return await measure(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

async function resolveTone(src: string): Promise<LogoTone> {
  const key = toneKey(src);
  const stored = await cacheGet<LogoTone>(key);
  if (stored) return stored;
  const tone = (await measure(probeUrl(src))) ?? (await measureFetched(src));
  if (tone) await cacheSet(key, tone);
  else unread.add(src);
  return tone ?? "light";
}

export function logoTone(src: string): LogoTone | Promise<LogoTone> {
  const hit = cachePeek<LogoTone>(toneKey(src));
  if (hit) return hit;
  if (unread.has(src)) return "light";
  const running = pending.get(src);
  if (running) return running;
  const p = resolveTone(src).finally(() => pending.delete(src));
  pending.set(src, p);
  return p;
}

export function useLogoTone(src: string | null): LogoTone | null {
  const [tone, setTone] = useState<LogoTone | null>(() =>
    src ? cachePeek<LogoTone>(toneKey(src)) : null,
  );
  useEffect(() => {
    if (!src) return;
    const hit = logoTone(src);
    if (typeof hit === "string") {
      setTone(hit);
      return;
    }
    let alive = true;
    setTone(null);
    void hit.then((t) => {
      if (alive) setTone(t);
    });
    return () => {
      alive = false;
    };
  }, [src]);
  return src ? tone : null;
}
