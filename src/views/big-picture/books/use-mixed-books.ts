import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { installedEBookPlugins, subscribeEBookExtensions } from "@/lib/ebook/extensions";
import { ensureFreeLibraries, freeLibraryFeed, isFreeLibrary } from "@/lib/ebook/free-libraries";
import {
  EMPTY_LIBRARY,
  MixedLibrary,
  type BookFeed,
  type MixedLibraryState,
} from "@/lib/ebook/mixed-library";
import {
  listEBookProviders,
  loadSourceEBookCatalogPage,
  loadSourceEBookPage,
  type EBookCursor,
  type EBookProvider,
} from "@/lib/ebook/providers";
import { isOwnServerSource, listEBookSources, subscribeEBookSources } from "@/lib/ebook/sources";
import { getUiLanguage } from "@/lib/i18n";

/** A person's own server or an extension, read the way the rest of the app reads it. */
function providerFeed(provider: EBookProvider): BookFeed {
  return {
    id: provider.id,
    name: provider.name,
    load: async (query, cursor, signal) => {
      const at = (cursor as EBookCursor | null) ?? {};
      const page = query
        ? await loadSourceEBookPage(query, provider.id, at, undefined, undefined, { signal })
        : await loadSourceEBookCatalogPage(provider.id, at);
      return { items: page.items, next: page.hasMore ? page.cursor : null };
    },
  };
}

async function feeds(locked: boolean): Promise<BookFeed[]> {
  const sources = new Map(listEBookSources().map((source) => [source.id, source]));
  const providers = await listEBookProviders().catch(() => []);
  return providers.flatMap((provider) => {
    if (provider.id === "all") return [];
    const source = sources.get(provider.id);
    if (locked && !(source && isOwnServerSource(source.kind))) return [];
    const free = source && isFreeLibrary(source.kind) ? freeLibraryFeed(source) : null;
    return [free ?? providerFeed(provider)];
  });
}

/** Everything there is to read from right now, or null while that is being looked up. */
export function useBookFeeds(locked: boolean): BookFeed[] | null {
  const [list, setList] = useState<BookFeed[] | null>(null);
  useEffect(() => {
    let gone = false;
    let held = "";
    let plugins: string | null = null;
    const look = () =>
      void feeds(locked).then((next) => {
        const ids = next.map((feed) => feed.id).join("\n");
        if (gone || (held && held === ids)) return;
        held = ids;
        setList(next);
      });
    ensureFreeLibraries();
    look();
    const offSources = subscribeEBookSources(look);
    const offExtensions = subscribeEBookExtensions(() => {
      // Reading the list loads the extensions once more, so only a real change counts.
      const now = installedEBookPlugins()
        .map((plugin) => `${plugin.id}:${plugin.enabled}`)
        .join();
      if (now === plugins) return;
      plugins = now;
      look();
    });
    return () => {
      gone = true;
      offSources();
      offExtensions();
    };
  }, [locked]);
  return list;
}

/** The mixed list for `query`, with a way to ask for more of it. */
export function useMixedBooks(list: BookFeed[] | null, query: string) {
  const [state, setState] = useState<MixedLibraryState>(EMPTY_LIBRARY);
  const library = useRef<MixedLibrary | null>(null);
  const key = useMemo(() => ({ list, query }), [list, query]);
  const shown = useRef(key);

  useEffect(() => {
    if (!list) return;
    shown.current = key;
    setState(EMPTY_LIBRARY);
    const one = new MixedLibrary(list, query, setState, getUiLanguage());
    library.current = one;
    // A search starts once the typing stops.
    const timer = window.setTimeout(() => void one.more(), query ? 600 : 0);
    return () => {
      window.clearTimeout(timer);
      one.stop();
    };
  }, [key, list, query]);

  return {
    // Between a new search and its first render the old books would flash by.
    state: shown.current === key ? state : EMPTY_LIBRARY,
    more: useCallback(() => void library.current?.more(), []),
    retry: useCallback(() => void library.current?.retry(), []),
  };
}
