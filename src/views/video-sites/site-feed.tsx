import { useEffect, useRef, type ReactNode } from "react";
import type { SiteItem, SitePage } from "@/lib/addon-formats/grayjay";
import { Spinner } from "@/components/spinner";
import { useT } from "@/lib/i18n";
import { SiteError } from "@/lib/video-sites/site-runner";
import { siteErrorText } from "./copy";
import type { SitePageRef } from "./pages";
import { useSiteList, type SiteList } from "./use-site-list";
import { SiteCard } from "./video-card";

const PILL =
  "inline-flex h-9 items-center rounded-full border border-edge-soft bg-elevated/40 px-4 text-[13px] font-medium text-ink transition-colors hover:bg-elevated/70 disabled:opacity-50";

export function SiteProblemNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useT();
  const detail =
    error instanceof SiteError &&
    !["TooSlow", "Crashed", "Expired", "NotSupported"].includes(error.type) &&
    !/not-allowed/.test(error.message)
      ? error.message.slice(0, 200)
      : "";
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-edge-soft bg-canvas/30 px-6 py-12 text-center"
    >
      <p className="max-w-[60ch] text-[14px] text-ink-muted">{siteErrorText(t, error)}</p>
      {detail && (
        <p className="max-w-[70ch] break-words text-[12px] text-ink-subtle" dir="auto">
          {t("The plugin said: {message}", { message: detail })}
        </p>
      )}
      {onRetry && (
        <button type="button" className={PILL} onClick={onRetry}>
          {t("Try again")}
        </button>
      )}
    </div>
  );
}

/** Loads more as its end comes into view, and shows what went wrong when it can't. */
export function ListEnd<I>({ list, empty }: { list: SiteList<I>; empty: string }) {
  const t = useT();
  const mark = useRef<HTMLDivElement>(null);
  const { next, more, loading, error } = list;
  useEffect(() => {
    if (!more || loading || error || !mark.current) return;
    const watch = new IntersectionObserver(
      (seen) => {
        if (seen.some((entry) => entry.isIntersecting)) next();
      },
      { rootMargin: "600px 0px" },
    );
    watch.observe(mark.current);
    return () => watch.disconnect();
  }, [more, loading, error, next]);

  if (error) {
    const retry = list.items.length && !(error instanceof SiteError && error.type === "Expired");
    return <SiteProblemNote error={error} onRetry={retry ? next : list.restart} />;
  }
  if (!loading && !list.items.length && !more)
    return (
      <p className="rounded-2xl border border-dashed border-edge-soft bg-canvas/30 px-6 py-12 text-center text-[13.5px] text-ink-muted">
        {empty}
      </p>
    );
  return (
    <div ref={mark} className="flex min-h-9 items-center justify-center" aria-busy={loading}>
      {loading ? (
        list.items.length > 0 && <Spinner size={22} className="text-ink-subtle" />
      ) : more ? (
        <button type="button" className={PILL} onClick={next}>
          {t("Load more")}
        </button>
      ) : null}
    </div>
  );
}

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-x-5 gap-y-8";

export function SiteFeed({
  siteId,
  first,
  empty,
  onOpen,
  lead,
}: {
  siteId: string;
  first: ((signal: AbortSignal) => Promise<SitePage<SiteItem>>) | null;
  empty: string;
  onOpen: (page: SitePageRef) => void;
  lead?: ReactNode;
}) {
  const list = useSiteList(siteId, first);
  return (
    <div className="flex flex-col gap-8">
      {lead}
      {list.starting ? (
        <div className={GRID} aria-hidden>
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2.5">
              <div className="aspect-video w-full animate-pulse rounded-xl bg-elevated/35" />
              <div className="h-3.5 w-4/5 animate-pulse rounded-full bg-elevated/35" />
              <div className="h-3 w-1/2 animate-pulse rounded-full bg-elevated/25" />
            </div>
          ))}
        </div>
      ) : (
        list.items.length > 0 && (
          <div className={GRID}>
            {list.items.map((item, i) => (
              <SiteCard key={`${i}:${item.url}`} item={item} onOpen={onOpen} />
            ))}
          </div>
        )
      )}
      <ListEnd list={list} empty={empty} />
    </div>
  );
}
