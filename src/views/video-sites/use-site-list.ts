import { useCallback, useEffect, useRef, useState } from "react";
import type { SitePage } from "@/lib/addon-formats/grayjay";
import { askSite } from "@/lib/video-sites/runtime";

/** Some plugins answer with pages that hold nothing but promise more. */
const MAX_EMPTY = 4;

export type SiteList<I> = {
  items: I[];
  /** Nothing has come back yet. */
  starting: boolean;
  loading: boolean;
  more: boolean;
  error: unknown;
  next: () => void;
  restart: () => void;
};

/** A list a site hands out page by page. `first` must keep its identity while the list is the same. */
export function useSiteList<I>(
  siteId: string,
  first: ((signal: AbortSignal) => Promise<SitePage<I>>) | null,
): SiteList<I> {
  const [items, setItems] = useState<I[]>([]);
  const [pager, setPager] = useState("");
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [run, setRun] = useState(0);
  const control = useRef<AbortController | null>(null);

  const take = useCallback(
    async (ask: (signal: AbortSignal) => Promise<SitePage<I>>, { signal }: AbortController) => {
      setLoading(true);
      setError(null);
      try {
        let page = await ask(signal);
        for (let empty = 0; !page.items.length && page.more && empty < MAX_EMPTY; empty++)
          page = await askSite<SitePage<I>>(siteId, "next", { pager: page.pager }, signal);
        if (signal.aborted) return;
        setItems((before) => [...before, ...page.items]);
        setPager(page.more ? page.pager : "");
      } catch (problem) {
        if (signal.aborted) return;
        setError(problem);
      }
      setLoading(false);
      setStarting(false);
    },
    [siteId],
  );

  useEffect(() => {
    setItems([]);
    setPager("");
    setStarting(true);
    setLoading(true);
    setError(null);
    if (!first) return;
    const mine = new AbortController();
    control.current = mine;
    void take(first, mine);
    return () => mine.abort();
  }, [first, take, run]);

  const next = useCallback(() => {
    const mine = control.current;
    if (!pager || !mine || mine.signal.aborted) return;
    void take((signal) => askSite<SitePage<I>>(siteId, "next", { pager }, signal), mine);
  }, [pager, siteId, take]);

  return {
    items,
    starting,
    loading,
    more: pager !== "",
    error,
    next,
    restart: useCallback(() => setRun((n) => n + 1), []),
  };
}
