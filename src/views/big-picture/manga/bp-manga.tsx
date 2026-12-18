import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Library, Puzzle, Search, Shuffle, SlidersHorizontal } from "lucide-react";
import { pushBigPicture } from "@/lib/big-picture";
import {
  filterCount,
  listingKeys,
  MANGA_COUNTRIES,
  MANGA_GENRES,
  MANGA_SCORES,
  MANGA_SHELVES,
  MANGA_SORTS,
  MANGA_STATUSES,
  type MangaFilter,
  type MangaListing,
} from "@/lib/manga/directory";
import { continueReading, linkedListing } from "@/lib/manga/reading-links";
import { surpriseManga } from "@/lib/manga/use-manga-catalogue";
import { RECOMMENDED_EXTENSIONS } from "@/lib/manga/seanime/recommended";
import { useMangaFavorites } from "@/lib/manga-favorites";
import { CONTINUE_READING_LIMIT, useMangaProgressList } from "@/lib/manga-progress";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { observe } from "@/lib/visibility";
import { BP_POSTER_COLUMNS, BpGrid } from "../bp-grid";
import { useBpNoTitle } from "../bp-focus-meta";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipDivider, BpChipRow } from "../bp-library-chips";
import { BpLibraryFilters, type BpFilterGroup } from "../bp-library-filters";
import { BP_ROW_TITLE } from "../bp-row-header";
import { BP_STUDIO_GAP, BpCoversLoading } from "../extensions/bp-room";
import { BpsButton, BpsButtonRow, BpsEmptyState, useBpStudio } from "../studio";
import { BpMangaCard, BpMangaRow } from "./bp-manga-card";
import { bpMangaFacts } from "./bp-manga-facts";
import {
  focusBpManga,
  useBpMangaBrowse,
  useBpMangaLists,
  useBpMangaPicks,
  useBpMangaSourceList,
  useFocusedBpManga,
} from "./use-bp-manga";

const ICON = { size: 18, strokeWidth: 2.2 } as const;

function BpMangaHeader() {
  const t = useBpT();
  const studio = useBpStudio();
  const listing = useFocusedBpManga();
  const art = useProxiedImageSrc(listing?.banner ?? listing?.cover);
  return (
    <header className="relative h-[clamp(128px,25vh,300px)] shrink-0 px-[var(--bp-gutter)]">
      {studio && !listing && <h1 className="bp-page-title">{t("Manga")}</h1>}
      {listing && (
        <div
          key={listing.key}
          className="[animation:bp-fade_var(--bp-dur)_var(--bp-ease)_both] motion-reduce:[animation:none]"
        >
          {art && (
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-0 end-0 top-[calc(var(--bp-page-top)*-1)] w-[62%] bg-cover bg-center opacity-45"
              style={{
                backgroundImage: `url("${art}")`,
                WebkitMaskImage:
                  "linear-gradient(to left, #000 20%, transparent), linear-gradient(to top, transparent, #000 45%)",
                WebkitMaskComposite: "source-in",
              }}
            />
          )}
          <div className="relative flex max-w-[min(62ch,56vw)] flex-col gap-[clamp(4px,0.7vh,10px)]">
            <h1 className="line-clamp-2 font-display text-[clamp(22px,4vh,54px)] font-semibold leading-[1.08] tracking-[-0.02em] text-ink">
              {listing.title}
            </h1>
            <p className="truncate text-[clamp(12px,1.7vh,20px)] font-semibold text-ink-muted [[data-bp-studio]_&]:text-[clamp(13.5px,1.95vh,21px)] [[data-bp-studio]_&]:font-medium">
              {bpMangaFacts(listing, t)}
            </p>
            {listing.synopsis && (
              <p className="line-clamp-3 text-[clamp(12px,1.7vh,20px)] leading-[1.45] text-ink-subtle [[data-bp-studio]_&]:line-clamp-2 [[data-bp-studio]_&]:text-[clamp(13.5px,1.95vh,21px)] [[data-bp-studio]_&]:text-ink-muted">
                {listing.synopsis}
              </p>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

function BpMangaFilters({
  filter,
  onChange,
  onClose,
}: {
  filter: MangaFilter;
  onChange: (next: MangaFilter) => void;
  onClose: () => void;
}) {
  const t = useBpT();
  const say = <T extends { label: string }>(list: T[]) =>
    list.map((one) => ({ ...one, label: t(one.label) }));
  const groups: BpFilterGroup[] = [
    {
      key: "sort",
      heading: t("Sort"),
      options: say(MANGA_SORTS),
      active: filter.sort,
      onPick: (sort) => onChange({ ...filter, sort }),
    },
    {
      key: "genre",
      heading: t("Genres"),
      options: MANGA_GENRES.map((id) => ({ id, label: t(id) })),
      active: "",
      selected: (id) => filter.genres.includes(id),
      onPick: (id) =>
        onChange({
          ...filter,
          genres: filter.genres.includes(id)
            ? filter.genres.filter((g) => g !== id)
            : [...filter.genres, id],
        }),
    },
    {
      key: "country",
      heading: t("From"),
      options: say(MANGA_COUNTRIES),
      active: filter.country ?? "",
      onPick: (id) => onChange({ ...filter, country: id || undefined }),
    },
    {
      key: "status",
      heading: t("Status"),
      options: say(MANGA_STATUSES),
      active: filter.status ?? "",
      onPick: (id) => onChange({ ...filter, status: id || undefined }),
    },
    {
      key: "score",
      heading: t("Rating"),
      options: MANGA_SCORES.map((n) => ({ id: String(n), label: n ? `${n / 10}+` : t("Any") })),
      active: String(filter.minScore),
      onPick: (id) => onChange({ ...filter, minScore: Number(id) }),
    },
  ];
  return <BpLibraryFilters groups={groups} onClose={onClose} />;
}

export function BpManga() {
  useBpNoTitle();
  const t = useBpT();
  const studio = useBpStudio();
  const browse = useBpMangaBrowse();
  const { any, ready } = useBpMangaSourceList();
  const progress = useMangaProgressList();
  const favorites = useMangaFavorites();
  const { reading, planned } = useBpMangaLists();
  const [draft, setDraft] = useState<MangaFilter | null>(null);
  const [surprising, setSurprising] = useState(false);

  const open = useCallback(
    (listing: MangaListing) => pushBigPicture({ kind: "manga-title", listing }),
    [],
  );
  const resume = useCallback(
    (listing: MangaListing) => pushBigPicture({ kind: "manga-title", listing, resume: true }),
    [],
  );

  const reads = useMemo(
    () => continueReading(progress).slice(0, CONTINUE_READING_LIMIT),
    [progress],
  );
  const following = useMemo(
    () =>
      [...favorites.items.values()]
        .sort((a, b) => b.addedAt - a.addedAt)
        .map(
          (fav): MangaListing =>
            linkedListing(fav.id) ?? {
              key: `s:${fav.id}`,
              id: 0,
              title: fav.title,
              altTitles: fav.altTitle ? [fav.altTitle] : [],
              cover: fav.cover,
              genres: [],
            },
        ),
    [favorites.items],
  );
  // Titles being read on AniList count as followed, without being listed twice.
  const followed = useMemo(() => {
    const taken = new Set(following.flatMap(listingKeys));
    return [
      ...following,
      ...reading.filter((one) => !listingKeys(one).some((key) => taken.has(key))),
    ];
  }, [following, reading]);
  const known = useMemo(
    () => new Set([...reads.map((r) => r.listing), ...followed, ...planned].map((one) => one.key)),
    [reads, followed, planned],
  );
  const readIds = useMemo(
    () => [...reads.map((r) => r.listing), ...followed].map((m) => m.id).filter((id) => id > 0),
    [reads, followed],
  );
  const picks = useBpMangaPicks(readIds, known);

  const first = reads[0]?.listing ?? followed[0] ?? browse.items[0];
  useEffect(() => {
    if (first) focusBpManga(first);
    // Only to have a title up there before the ring reaches a card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first === undefined]);

  const sentinel = useRef<HTMLDivElement | null>(null);
  const near = useRef(false);
  const more = useRef(browse.more);
  more.current = browse.more;
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    return observe(el, (visible) => {
      near.current = visible;
      if (visible) more.current();
    });
  }, []);
  useEffect(() => {
    if (near.current && browse.hasMore) more.current();
  }, [browse.items.length, browse.hasMore]);

  const surprise = async () => {
    if (surprising) return;
    setSurprising(true);
    try {
      const pick = await surpriseManga(browse.filter, browse.items);
      if (pick) open(pick);
    } finally {
      setSurprising(false);
    }
  };

  const filters = filterCount(browse.filter);
  const root = document.querySelector("[data-bp-root]");
  let rows = 0;
  const row = () => rows++;

  return (
    <div className="relative flex h-full flex-col pt-[var(--bp-page-top)]">
      <BpMangaHeader />
      <div
        data-bp-scroll-y
        className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[var(--bp-hint-h)] pt-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* Numbered rows: Up and Down step from one to the next, however far apart
            their cards sit sideways. */}
        <div
          className={`flex flex-col ${
            studio ? "gap-[var(--bp-row-gap)]" : "gap-[clamp(12px,2vh,28px)]"
          }`}
        >
          <div data-bp-rail-row={row()}>
            <BpChipRow>
              <BpChip
                label={t("Search")}
                icon={<Search {...ICON} />}
                restoreKey="manga:search"
                autofocus={reads.length === 0}
                onSelect={() => pushBigPicture({ kind: "manga-search" })}
              />
              <BpChip
                label={t("Sources")}
                icon={<Puzzle {...ICON} />}
                restoreKey="manga:sources"
                onSelect={() => pushBigPicture({ kind: "manga-sources" })}
              />
            </BpChipRow>
          </div>

          {ready && !any && (
            <div data-bp-rail-row={row()}>
              <div data-bp-row style={{ containIntrinsicSize: "auto 90px" }}>
                <button
                  type="button"
                  data-bp-focusable
                  data-bp-tile="wide"
                  data-bp-restore-key="manga:recommended"
                  onClick={() => pushBigPicture({ kind: "manga-sources" })}
                  className="group flex w-full items-center gap-[clamp(14px,1.4vw,28px)] rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] p-[clamp(16px,2.2vh,32px)] text-start"
                >
                  <Library
                    size={34}
                    strokeWidth={1.8}
                    className="shrink-0 text-[var(--bp-touch)]"
                  />
                  <span className="flex flex-col gap-[4px]">
                    <span className="text-[clamp(15px,2.2vh,26px)] font-semibold text-ink">
                      {t("Add a source to start reading")}
                    </span>
                    <span className="text-[clamp(12px,1.7vh,20px)] text-ink-subtle group-data-[bp-focus=true]:text-ink [[data-bp-studio]_&]:text-[clamp(13.5px,1.95vh,21px)]">
                      {t(
                        "Harbor lists the titles. Extensions such as {names} bring the chapters.",
                        {
                          names: RECOMMENDED_EXTENSIONS.map((e) => e.name).join(", "),
                        },
                      )}
                    </span>
                  </span>
                </button>
              </div>
            </div>
          )}

          {reads.length > 0 && (
            <BpMangaRow index={row()} title={t("Continue reading")} rowKey="manga-continue">
              {reads.map(({ entry, listing }, i) => (
                <BpMangaCard
                  key={listing.key}
                  listing={listing}
                  row="continue"
                  autofocus={i === 0}
                  caption={entry.chapterLabel}
                  progress={entry.totalPages > 0 ? entry.page / entry.totalPages : undefined}
                  onOpen={resume}
                />
              ))}
            </BpMangaRow>
          )}
          {followed.length > 0 && (
            <BpMangaRow index={row()} title={t("Following")} rowKey="manga-following">
              {followed.slice(0, 40).map((listing) => (
                <BpMangaCard key={listing.key} listing={listing} row="following" onOpen={open} />
              ))}
            </BpMangaRow>
          )}
          {planned.length > 0 && (
            <BpMangaRow index={row()} title={t("Plan to read")} rowKey="manga-planned">
              {planned.slice(0, 40).map((listing) => (
                <BpMangaCard key={listing.key} listing={listing} row="planned" onOpen={open} />
              ))}
            </BpMangaRow>
          )}
          {picks.length > 0 && (
            <BpMangaRow index={row()} title={t("Picked for you")} rowKey="manga-picks">
              {picks.map((listing) => (
                <BpMangaCard key={listing.key} listing={listing} row="picks" onOpen={open} />
              ))}
            </BpMangaRow>
          )}

          <div data-bp-rail-row={row()} className="flex flex-col gap-[clamp(8px,1.2vh,18px)]">
            <h2 className={BP_ROW_TITLE}>{t("All manga")}</h2>
            <BpChipRow>
              <BpChip
                label={t("Filters")}
                count={filters || undefined}
                icon={<SlidersHorizontal {...ICON} />}
                selected={browse.shelf === "custom"}
                restoreKey="manga:filters"
                onSelect={() => setDraft(browse.filter)}
              />
              <BpChip
                label={t("Surprise me")}
                icon={<Shuffle {...ICON} />}
                restoreKey="manga:surprise"
                disabled={surprising}
                onSelect={() => void surprise()}
              />
              <BpChipDivider />
              {MANGA_SHELVES.map((shelf) => (
                <BpChip
                  key={shelf.id}
                  label={t(shelf.label)}
                  selected={browse.shelf === shelf.id}
                  restoreKey={`manga:shelf:${shelf.id}`}
                  onSelect={() => browse.pick(shelf.id, shelf.filter)}
                />
              ))}
            </BpChipRow>
          </div>
        </div>
        {browse.items.length > 0 && (
          <BpGrid columns={BP_POSTER_COLUMNS} gap={studio ? BP_STUDIO_GAP : undefined}>
            {browse.items.map((listing) => (
              <BpMangaCard key={listing.key} listing={listing} row="all" fluid onOpen={open} />
            ))}
          </BpGrid>
        )}
        <div ref={sentinel} className="h-px w-full" />
        {studio && browse.items.length === 0 ? (
          browse.failed ? (
            <BpsEmptyState
              icon={<BookOpen size={28} strokeWidth={1.8} />}
              title={t("AniList isn't answering right now.")}
              action={
                <BpsButton tone="primary" restoreKey="manga:retry" onSelect={browse.retry}>
                  {t("Try again")}
                </BpsButton>
              }
            />
          ) : browse.loading || browse.hasMore ? (
            <BpCoversLoading columns={BP_POSTER_COLUMNS} />
          ) : (
            <BpsEmptyState
              icon={<Search size={28} strokeWidth={1.8} />}
              title={t("Nothing matches.")}
              action={
                <BpsButton
                  restoreKey="manga:empty-filters"
                  onSelect={() => setDraft(browse.filter)}
                >
                  {t("Filters")}
                </BpsButton>
              }
            />
          )
        ) : studio && browse.failed ? (
          <BpsButtonRow className="pb-[clamp(14px,2.4vh,28px)]">
            <p className="text-[clamp(14.5px,2.05vh,22px)] text-ink-muted">
              {t("AniList isn't answering right now.")}
            </p>
            <BpsButton restoreKey="manga:retry" onSelect={browse.retry}>
              {t("Try again")}
            </BpsButton>
          </BpsButtonRow>
        ) : browse.failed ? (
          <BpChipRow>
            <p className="text-[clamp(13px,1.8vh,21px)] text-ink-subtle">
              {t("AniList isn't answering right now.")}
            </p>
            <BpChip label={t("Try again")} restoreKey="manga:retry" onSelect={browse.retry} />
          </BpChipRow>
        ) : (
          browse.items.length === 0 && (
            <p className="py-[6vh] text-center text-[clamp(13px,1.8vh,21px)] text-ink-subtle">
              {browse.loading || browse.hasMore ? t("Loading…") : t("Nothing matches.")}
            </p>
          )
        )}
      </div>
      {draft &&
        root &&
        createPortal(
          <BpMangaFilters
            filter={draft}
            onChange={setDraft}
            onClose={() => {
              if (JSON.stringify(draft) !== JSON.stringify(browse.filter)) {
                browse.pick("custom", draft);
              }
              setDraft(null);
            }}
          />,
          root,
        )}
    </div>
  );
}
