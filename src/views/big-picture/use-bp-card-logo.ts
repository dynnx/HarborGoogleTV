import { useEffect, useState, type RefObject } from "react";
import type { Meta } from "@/lib/cinemeta";
import { peekCachedLogo, resolveLogo } from "@/lib/logo";
import { addonOnlyMetadata } from "@/lib/metadata-policy";
import { shouldLocalizePosters } from "@/lib/providers/tmdb/tmdb-image-lang";
import { useSettings } from "@/lib/settings";
import { bpCardArt } from "./bp-art";
import { bpHydrateSlot } from "./bp-art-hydrate";
import { onBpCardVisible } from "./bp-card-visible";

// The cards on screen when a row comes into view. The rest wait for the remote to enter the row.
const FIRST = 5;
const LOGO_WIDTH = 200;
const SVG = /\.svg($|\?)/i;

// A logo that did not load is not asked for again this session.
const broken = new Set<string>();

/** The logo a title has without asking anyone: one already found, or the one filed under its IMDb id. */
function knownLogo(tmdbKey: string, meta: Meta): string | undefined {
  const cached = peekCachedLogo(tmdbKey, meta);
  if (cached && !broken.has(cached)) return cached;
  if (!/^tt\d+$/.test(meta.id) || addonOnlyMetadata()) return undefined;
  if (tmdbKey && shouldLocalizePosters()) return undefined;
  const filed = `https://images.metahub.space/logo/medium/${meta.id}/img`;
  return broken.has(filed) ? undefined : filed;
}

/**
 * The title logo for a wide card, or undefined while there is none, so the card writes the
 * name instead. `index` is the card's place in its row.
 */
export function useBpCardLogo(
  meta: Meta | null,
  ref: RefObject<HTMLElement | null>,
  index: number,
): { logo: string | undefined; onError: () => void } {
  const tmdbKey = useSettings().settings.tmdbKey;
  const [found, setFound] = useState<{ id: string; url: string }>();
  const [, redraw] = useState(0);
  const known = meta ? knownLogo(tmdbKey, meta) : undefined;
  const asked = meta && found?.id === meta.id && !broken.has(found.url) ? found.url : undefined;
  const logo = known ?? asked;
  const id = meta?.id;
  const missing = !!meta && !logo;

  useEffect(() => {
    const el = ref.current;
    if (!meta || !missing || !el) return;
    let alive = true;
    let fired = false;
    const run = () => {
      if (fired) return;
      fired = true;
      bpHydrateSlot(() => resolveLogo(tmdbKey, meta))
        .then((url) => {
          if (alive && url && !broken.has(url)) setFound({ id: meta.id, url });
        })
        .catch(() => {});
    };
    const row = el.closest<HTMLElement>("[data-bp-row]") ?? el;
    const stop = index < FIRST ? onBpCardVisible(el, run) : undefined;
    if (!stop) row.addEventListener("focusin", run, { once: true });
    if (!stop && row.contains(document.activeElement)) run();
    return () => {
      alive = false;
      stop?.();
      row.removeEventListener("focusin", run);
    };
  }, [id, missing, tmdbKey, index, ref]);

  return {
    logo: logo && !SVG.test(logo) ? bpCardArt(logo, LOGO_WIDTH) : logo,
    onError: () => {
      if (!logo) return;
      broken.add(logo);
      redraw((n) => n + 1);
    },
  };
}
