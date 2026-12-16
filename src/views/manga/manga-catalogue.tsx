import {
  ArrowDownToLine,
  ChevronRight,
  Loader2,
  Server,
  Shuffle,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Search } from "@/components/icons/search-icon";
import { useT } from "@/lib/i18n";
import {
  filterCount,
  MANGA_COUNTRIES,
  MANGA_GENRES,
  MANGA_SCORES,
  MANGA_SHELVES,
  MANGA_SORTS,
  MANGA_STATUSES,
  type MangaFilter,
  type MangaListing,
} from "@/lib/manga/directory";
import { searchCatalogue } from "@/lib/manga/search-catalogue";
import { surpriseManga, useMangaBrowse } from "@/lib/manga/use-manga-catalogue";
import { useMangaDownloadsCount } from "@/lib/manga-downloads";
import { useSessionState } from "@/lib/session-state";
import { ManageServersButton } from "./manga-browse/filters";
import { MangaCard } from "./manga-browse/manga-card";
import { BrowseEmpty, SkeletonGrid } from "./manga-browse/states";
import { PrivateReadingToggle } from "./private-reading-toggle";
import { useListingCards } from "./use-listing-cards";

const GRID = "repeat(auto-fill, minmax(150px, 1fr))";
const TYPING_MS = 350;

function Chip({
  active = false,
  onClick,
  icon,
  disabled,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      disabled={disabled}
      className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition-colors disabled:opacity-60 ${
        active
          ? "bg-ink text-canvas"
          : "bg-elevated/40 text-ink-muted ring-1 ring-edge-soft/60 hover:bg-elevated hover:text-ink"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function FilterGroup({
  heading,
  options,
  selected,
  onPick,
}: {
  heading: string;
  options: Array<{ id: string; label: string }>;
  selected: (id: string) => boolean;
  onPick: (id: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={heading}
      className="flex flex-wrap items-center gap-2 sm:flex-nowrap sm:items-start"
    >
      <span className="w-20 shrink-0 text-[12.5px] font-medium text-ink-subtle sm:pt-2.5">
        {heading}
      </span>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Chip key={option.id} active={selected(option.id)} onClick={() => onPick(option.id)}>
            {option.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

function Filters({
  filter,
  onChange,
}: {
  filter: MangaFilter;
  onChange: (next: MangaFilter) => void;
}) {
  const t = useT();
  const say = <T extends { label: string }>(list: T[]) =>
    list.map((one) => ({ ...one, label: t(one.label) }));
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-edge-soft bg-elevated/30 p-5">
      <FilterGroup
        heading={t("Sort")}
        options={say(MANGA_SORTS)}
        selected={(id) => filter.sort === id}
        onPick={(sort) => onChange({ ...filter, sort })}
      />
      <FilterGroup
        heading={t("Genres")}
        options={MANGA_GENRES.map((id) => ({ id, label: t(id) }))}
        selected={(id) => filter.genres.includes(id)}
        onPick={(id) =>
          onChange({
            ...filter,
            genres: filter.genres.includes(id)
              ? filter.genres.filter((genre) => genre !== id)
              : [...filter.genres, id],
          })
        }
      />
      <FilterGroup
        heading={t("From")}
        options={say(MANGA_COUNTRIES)}
        selected={(id) => (filter.country ?? "") === id}
        onPick={(id) => onChange({ ...filter, country: id || undefined })}
      />
      <FilterGroup
        heading={t("Status")}
        options={say(MANGA_STATUSES)}
        selected={(id) => (filter.status ?? "") === id}
        onPick={(id) => onChange({ ...filter, status: id || undefined })}
      />
      <FilterGroup
        heading={t("Rating")}
        options={MANGA_SCORES.map((n) => ({ id: String(n), label: n ? `${n / 10}+` : t("Any") }))}
        selected={(id) => String(filter.minScore) === id}
        onPick={(id) => onChange({ ...filter, minScore: Number(id) })}
      />
    </div>
  );
}

type Found = { query: string; items: MangaListing[]; state: "busy" | "done" | "failed" };

function useCatalogueSearch(query: string): Found | null {
  const asked = query.trim();
  const [found, setFound] = useState<Found | null>(null);
  useEffect(() => {
    if (asked.length < 2) {
      setFound(null);
      return;
    }
    let stopped = false;
    setFound({ query: asked, items: [], state: "busy" });
    const timer = window.setTimeout(() => {
      void searchCatalogue(asked, (items) => {
        if (!stopped) setFound({ query: asked, items, state: "busy" });
      }).then(({ failed }) => {
        if (!stopped) setFound((held) => held && { ...held, state: failed ? "failed" : "done" });
      });
    }, TYPING_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [asked]);
  return found;
}

/** Every manga in one list, whichever sources carry it. */
export function MangaCatalogue({
  onOpen,
  onManageSources,
  onOpenDownloads,
  onBrowseSources,
}: {
  onOpen: (mangaId: string) => void;
  onManageSources: () => void;
  onOpenDownloads: () => void;
  onBrowseSources: () => void;
}) {
  const t = useT();
  const browse = useMangaBrowse();
  const card = useListingCards();
  const downloads = useMangaDownloadsCount();
  const [query, setQuery] = useSessionState<string>("manga.catalogue.query", "");
  const [filtering, setFiltering] = useState(false);
  const [surprising, setSurprising] = useState(false);
  const found = useCatalogueSearch(query);

  const surprise = async () => {
    setSurprising(true);
    try {
      const pick = await surpriseManga(browse.filter, browse.items);
      if (pick) onOpen(card(pick).id);
    } finally {
      setSurprising(false);
    }
  };

  const sentinel = useRef<HTMLDivElement>(null);
  const more = useRef(browse.more);
  more.current = browse.more;
  const hasMore = !found && browse.hasMore && !browse.failed;
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) more.current();
      },
      { rootMargin: "800px 0px" },
    );
    watcher.observe(el);
    return () => watcher.disconnect();
    // Watched anew after each page, so a page too short to push it out of view asks again.
  }, [hasMore, browse.items.length]);

  const items = found ? found.items : browse.items;
  const loading = found ? found.state === "busy" : browse.loading;
  const failed = found ? found.state === "failed" : browse.failed;
  const filters = filterCount(browse.filter);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[160px] max-w-sm flex-1">
          <Search
            size={16}
            className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-ink-subtle"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("Search manga...")}
            className="w-full rounded-full bg-elevated/40 py-2.5 ps-10 pe-4 text-[13.5px] text-ink outline-none ring-1 ring-edge-soft/60 placeholder:text-ink-subtle focus:ring-edge"
          />
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <PrivateReadingToggle />
          <button
            type="button"
            onClick={onOpenDownloads}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-edge-soft bg-elevated/40 px-3 text-[13px] text-ink transition-colors hover:bg-elevated/70"
          >
            <ArrowDownToLine size={16} strokeWidth={2} />
            {t("Downloads")}
            {downloads > 0 && (
              <span className="rounded-full bg-elevated px-2 py-0.5 text-[11.5px] font-semibold tabular-nums text-ink ring-1 ring-edge-soft">
                {downloads}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onBrowseSources}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-edge-soft bg-elevated/40 px-3 text-[13px] text-ink transition-colors hover:bg-elevated/70"
          >
            <Server size={16} strokeWidth={2} />
            {t("Browse one source")}
            <ChevronRight size={14} className="text-ink-subtle rtl:rotate-180" />
          </button>
          <ManageServersButton onClick={onManageSources} className="shrink-0" />
        </div>
      </div>

      {!found && (
        <div className="flex flex-wrap items-center gap-2 border-b border-edge-soft/60 pb-4">
          <Chip
            active={filtering || browse.shelf === "custom"}
            onClick={() => setFiltering((open) => !open)}
            icon={<SlidersHorizontal size={14} />}
          >
            {t("Filters")}
            {filters > 0 && <span className="tabular-nums opacity-70">{filters}</span>}
          </Chip>
          <Chip
            onClick={() => void surprise()}
            disabled={surprising}
            icon={
              surprising ? (
                <Loader2 size={14} className="animate-spin motion-reduce:animate-none" />
              ) : (
                <Shuffle size={14} />
              )
            }
          >
            {t("Surprise me")}
          </Chip>
          <span className="mx-1 h-5 w-px bg-edge-soft" />
          {MANGA_SHELVES.map((shelf) => (
            <Chip
              key={shelf.id}
              active={browse.shelf === shelf.id}
              onClick={() => browse.pick(shelf.id, shelf.filter)}
            >
              {t(shelf.label)}
            </Chip>
          ))}
        </div>
      )}

      {!found && filtering && (
        <Filters filter={browse.filter} onChange={(next) => browse.pick("custom", next)} />
      )}

      {items.length > 0 ? (
        <div className="grid gap-x-4 gap-y-7" style={{ gridTemplateColumns: GRID }}>
          {items.map((listing) => (
            <MangaCard key={listing.key} manga={card(listing)} onOpen={onOpen} />
          ))}
        </div>
      ) : failed ? (
        <div className="flex flex-col items-center gap-3 py-24 text-center">
          <p className="text-[15px] font-medium text-ink">
            {t("AniList isn't answering right now.")}
          </p>
          {!found && (
            <button
              type="button"
              onClick={browse.retry}
              className="inline-flex h-11 items-center rounded-xl bg-ink px-5 text-[14px] font-semibold text-canvas transition-transform hover:scale-[1.02] active:scale-[0.97] motion-reduce:transition-none motion-reduce:hover:scale-100"
            >
              {t("Try again")}
            </button>
          )}
        </div>
      ) : loading || (!found && browse.hasMore) ? (
        <SkeletonGrid />
      ) : (
        <BrowseEmpty kind="search" onRetry={browse.retry} />
      )}
      <div ref={sentinel} className="h-4" />
      {loading && items.length > 0 && (
        <div className="flex justify-center py-6">
          <Loader2 className="h-6 w-6 animate-spin text-ink-subtle motion-reduce:animate-none" />
        </div>
      )}
    </div>
  );
}
