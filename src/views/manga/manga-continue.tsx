import { Loader2, X, ListX } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import anilistLogo from "@/assets/anilist.png";
import { useT } from "@/lib/i18n";
import { useMangaContext } from "@/lib/use-manga-context";
import { Poster } from "@/components/poster";
import { RailChevron } from "@/components/nav-arrow";
import {
  anilistReading,
  hiddenReading,
  hideReading,
  mergeReading,
  type AnilistReading,
} from "@/lib/manga/anilist-reading";
import { listingId } from "@/lib/manga/catalogue-title";
import { continueReading, placesFor } from "@/lib/manga/reading-links";
import { useAnilistMangaLists } from "@/lib/manga/use-manga-catalogue";
import { useProfiles } from "@/lib/profiles";
import {
  CONTINUE_READING_LIMIT,
  removeMangaProgressEntry,
  useMangaProgressList,
  type MangaProgressEntry,
} from "@/lib/manga-progress";

export function MangaContinue({
  onResume,
  onOpen,
  title,
}: {
  /** Already translated. "Continue reading" when left out. */
  title?: string;
  onResume: (entry: MangaProgressEntry) => void | Promise<void>;
  onOpen: (mangaId: string) => void;
}) {
  const t = useT();
  const { activeId } = useProfiles();
  const pid = activeId ?? "default";
  const progress = useMangaProgressList();
  const { groups } = useAnilistMangaLists();
  const [hides, setHides] = useState(0);
  const anilist = useMemo(() => anilistReading(groups), [groups]);
  const items = useMemo(
    () => mergeReading(progress, anilist, hiddenReading(pid)).slice(0, CONTINUE_READING_LIMIT),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [progress, anilist, pid, hides],
  );
  const hide = (reading: AnilistReading) => {
    hideReading(pid, reading);
    setHides((n) => n + 1);
  };
  const remove = (entry: MangaProgressEntry) => {
    const listing = continueReading([entry])[0].listing;
    const onAnilist = anilist.find(
      (one) => one.listing.id === listing.id || placesFor(one.listing, [entry]).length > 0,
    );
    if (onAnilist) hide(onAnilist);
    // The copies read in other sources belong to the same card.
    const ids = new Set([entry, ...placesFor(listing, progress)].map((place) => place.id));
    for (const id of ids) removeMangaProgressEntry(pid, id);
  };
  const scrollRef = useRef<HTMLDivElement>(null);
  if (!items.length) return null;
  const scrollBy = (dir: number) =>
    scrollRef.current?.scrollBy({ left: dir * 340, behavior: "smooth" });
  return (
    <section className="group/continue mb-9 flex flex-col gap-3.5">
      <h2 className="text-[22px] font-medium tracking-tight text-ink">{title ?? t("Continue reading")}</h2>
      <div className="relative">
        <div
          ref={scrollRef}
          className="flex gap-3.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [overflow-anchor:none] [overscroll-behavior-x:contain]"
          style={{ contain: "layout style", transform: "translateZ(0)" }}
        >
          {items.map((item) =>
            item.kind === "local" ? (
              <ContinueCard
                key={item.entry.id}
                entry={item.entry}
                onResume={onResume}
                onRemove={() => remove(item.entry)}
              />
            ) : (
              <AnilistCard
                key={item.reading.listing.key}
                reading={item.reading}
                onOpen={() => onOpen(listingId(item.reading.listing))}
                onRemove={() => hide(item.reading)}
              />
            ),
          )}
        </div>
        {items.length > 3 && (
          <>
            <RailChevron side="left" visible onClick={() => scrollBy(-1)} outset={44} size={44} />
            <RailChevron side="right" visible onClick={() => scrollBy(1)} outset={44} size={44} />
          </>
        )}
      </div>
    </section>
  );
}

function AnilistCard({
  reading,
  onOpen,
  onRemove,
}: {
  reading: AnilistReading;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const { listing, progress } = reading;
  const id = listingId(listing);
  const context = useMangaContext(
    { id, title: listing.title, cover: listing.cover },
    {
      open: onOpen,
      extra: () => [
        {
          id: `manga:remove-progress:${id}`,
          icon: <ListX size={16} />,
          label: t("Remove from continue reading"),
          run: onRemove,
        },
      ],
    },
  );
  return (
    <div className="group relative w-[310px] shrink-0">
      <button
        ref={context.ref}
        type="button"
        onClick={onOpen}
        className="flex w-full items-stretch gap-3.5 rounded-2xl border border-edge-soft/60 bg-elevated/40 p-3 text-start transition-[transform,background-color] duration-200 hover:bg-elevated/70 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
      >
        <div className="w-[68px] shrink-0">
          <Poster src={listing.cover} seed={id} className="rounded-lg ring-1 ring-edge-soft" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
          <p className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-ink">
            {listing.title}
          </p>
          <p className="text-[14px] font-semibold text-accent">
            {t("Chapter {n} · Up Next", { n: progress + 1 })}
          </p>
          <p className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
            <img src={anilistLogo} alt="" className="h-3.5 w-3.5 rounded-[3px] object-contain" />
            {t("From your AniList")}
          </p>
        </div>
      </button>
      <RemoveButton onRemove={onRemove} />
    </div>
  );
}

function RemoveButton({ onRemove }: { onRemove: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={t("Remove from continue reading")}
      className="absolute end-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-canvas/70 text-ink-subtle opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 hover:text-ink"
    >
      <X size={13} strokeWidth={2.4} />
    </button>
  );
}

function ContinueCard({
  entry,
  onResume,
  onRemove,
}: {
  entry: MangaProgressEntry;
  onResume: (entry: MangaProgressEntry) => void | Promise<void>;
  onRemove: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const t = useT();
  const pct =
    entry.totalPages > 0 ? Math.min(100, Math.round((entry.page / entry.totalPages) * 100)) : 0;
  const open = () => {
    if (busy) return;
    setBusy(true);
    /**
     * The "Opening…" state shows while we hand off to the reader. A stalled
     * chapter lookup would otherwise keep the button stuck on "Opening…" until
     * the app restarts, so we clear it on the promise settling (fast path) and
     * force it back off after a bounded window so it can never wedge.
     */
    let settled = false;
    const clear = () => {
      if (settled) return;
      settled = true;
      setBusy(false);
    };
    const guard = setTimeout(clear, 8_000);
    return Promise.resolve(onResume(entry)).finally(() => {
      clearTimeout(guard);
      clear();
    });
  };
  const context = useMangaContext(entry, {
    resume: onResume,
    disabled: busy,
    extra: () => [
      {
        id: `manga:remove-progress:${entry.id}`,
        icon: <ListX size={16} />,
        label: t("Remove from continue reading"),
        disabled: busy,
        run: onRemove,
      },
    ],
  });
  return (
    <div className="group relative w-[310px] shrink-0">
      <button
        ref={context.ref}
        type="button"
        onClick={open}
        aria-busy={busy}
        className={`flex w-full items-stretch gap-3.5 rounded-2xl border p-3 text-start transition-[transform,background-color,box-shadow] duration-200 active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100 ${
          busy
            ? "border-accent/50 bg-elevated/70 ring-1 ring-accent/40"
            : "border-edge-soft/60 bg-elevated/40 hover:bg-elevated/70"
        }`}
      >
        <div className="relative w-[68px] shrink-0">
          <Poster src={entry.cover} seed={entry.id} className="rounded-lg ring-1 ring-edge-soft" />
          {busy && (
            <div className="absolute inset-0 grid place-items-center rounded-lg bg-canvas/55 backdrop-blur-[1px]">
              <Loader2 className="h-4 w-4 animate-spin text-ink motion-reduce:animate-none" />
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
          <p className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-ink">
            {entry.title}
          </p>
          {!busy && (entry.titleStatus === "caught-up" || entry.completed) ? (
            <p className="mt-1.5 text-[14px] font-semibold text-accent">
              {entry.titleStatus === "caught-up" ? t("Caught up") : t("Chapter read")}
            </p>
          ) : entry.upNext && !busy ? (
            <p className="mt-1.5 text-[14px] font-semibold text-accent">
              {t("{label} · Up Next", { label: entry.chapterLabel })}
            </p>
          ) : (
            <p className="text-[12.5px] text-ink-muted">
              {busy
                ? t("Opening…")
                : t("{label} · page {page}/{total}", {
                    label: entry.chapterLabel,
                    page: entry.page,
                    total: entry.totalPages,
                  })}
            </p>
          )}
          {!entry.upNext && !entry.completed && (
            <div className="mt-1 flex items-center gap-2.5">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-edge-soft/60">
                <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-[11.5px] font-semibold tabular-nums text-ink-subtle">
                {pct}%
              </span>
            </div>
          )}
        </div>
      </button>
      <RemoveButton onRemove={onRemove} />
    </div>
  );
}
