import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { pageHeadersFor } from "@/lib/manga/plugins/adapter";
import { getMangaReadingPrefs } from "@/lib/manga/reading-prefs";
import { downloadedPages } from "@/lib/manga-downloads";
import { splitRouted } from "@/lib/manga/source-match";
import type { MangaProvider } from "@/lib/manga/types";
import {
  cachedChapterImage,
  chapterImageBlob,
} from "@/views/manga/manga-reader/chapter-image-cache";

const RETRY_MS = [0, 800, 2_500];
const LISTS_KEPT = 8;

const lists = new Map<string, Promise<string[]>>();

/** A chapter's page addresses. `id` is the routed chapter id. */
export function chapterPages(
  provider: MangaProvider,
  id: string,
  refresh = false,
): Promise<string[]> {
  // MangaDex names other files with data saver on.
  const name = getMangaReadingPrefs().dataSaver ? `${id}|small` : id;
  const held = lists.get(name);
  if (held && !refresh) return held;
  const run = (async () => {
    const saved = refresh || !isTauri() ? null : await downloadedPages(id).catch(() => null);
    const urls = saved ?? (await provider.pageUrls(splitRouted(id)?.local ?? id));
    if (urls.length === 0) throw new Error("no pages");
    // A download can be deleted at any time, so its files are looked up anew each time.
    if (saved) lists.delete(name);
    return urls;
  })();
  lists.set(name, run);
  run.catch(() => {
    if (lists.get(name) === run) lists.delete(name);
  });
  for (const key of lists.keys()) {
    if (lists.size <= LISTS_KEPT) break;
    lists.delete(key);
  }
  return run;
}

export function fetchPage(url: string, near = false, refresh = false): Promise<Blob> {
  return chapterImageBlob(url, pageHeadersFor(url), {
    priority: near ? "near" : "visible",
    refresh,
  });
}

// Pages that arrived but would not draw: the kept copy is no use to a second try.
const spoiled = new Set<string>();
export function dropPage(url: string): void {
  spoiled.add(url);
}

export type PageImage = { src: string | null; failed: boolean };

/** One page as something an <img> can show, dropped from memory with its component. */
export function usePageImage(url: string | undefined, attempt: number): PageImage {
  const [image, setImage] = useState<PageImage>({ src: null, failed: false });
  useEffect(() => {
    setImage({ src: null, failed: false });
    if (!url) return;
    // The browser preview has no native fetch; most hosts still answer an <img>.
    if (!isTauri()) {
      setImage({ src: url, failed: false });
      return;
    }
    let stopped = false;
    let held: string | null = null;
    const show = (blob: Blob) => {
      held = URL.createObjectURL(blob);
      setImage({ src: held, failed: false });
    };
    const refresh = spoiled.delete(url);
    const ready = refresh ? null : cachedChapterImage(url, pageHeadersFor(url));
    if (ready) show(ready);
    else
      void (async () => {
        for (const wait of RETRY_MS) {
          if (wait) await new Promise((r) => setTimeout(r, wait));
          if (stopped) return;
          try {
            const blob = await fetchPage(url, false, refresh);
            if (!stopped) show(blob);
            return;
          } catch {
            /* the next try waits longer */
          }
        }
        if (!stopped) setImage({ src: null, failed: true });
      })();
    return () => {
      stopped = true;
      if (held) URL.revokeObjectURL(held);
    };
  }, [url, attempt]);
  return image;
}
