import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  BookOpen,
  Check,
  ChevronDown,
  Download,
  LayoutGrid,
  List,
  Loader2,
  Pause,
  RefreshCw,
  Server,
  Tv,
} from "lucide-react";
import { Play } from "@/components/icons/play-filled";
import { Search } from "@/components/icons/search-icon";
import { t, useT } from "@/lib/i18n";
import { Flag, flagSrc } from "@/components/flag";
import { languageName, type MangaChapter } from "@/lib/manga/model";
import {
  useMangaProgressEntry,
  useReadMangaChapterIds,
  type MangaProgressEntry,
} from "@/lib/manga-progress";
import {
  downloadAllChapters,
  downloadChapter,
  pauseMangaDownloadBatch,
  resumeMangaDownloadBatch,
  useMangaDownloadBatch,
  useMangaDownloadGroup,
  type MangaDownloadInfo,
} from "@/lib/manga-downloads";
import { matchesChapter } from "@/lib/manga/chapter-search";
import { chapterGroupKey } from "@/lib/manga/chapter-identity";
import { setMangaReadingPrefs, useMangaReadingPrefs } from "@/lib/manga/reading-prefs";
import { readableChapters } from "@/lib/manga/source-match";
import { useMangaChapterContext } from "@/lib/use-manga-chapter-context";

function ChapterContextButton({
  mangaId,
  mangaTitle,
  mangaCover,
  chapter,
  readThroughChapters,
  onClick,
  className,
  children,
}: {
  mangaId: string;
  mangaTitle?: string;
  mangaCover?: string;
  chapter: MangaChapter;
  readThroughChapters?: MangaChapter[];
  onClick: () => void;
  className: string;
  children: ReactNode;
}) {
  const ref = useMangaChapterContext<HTMLButtonElement>(
    { id: mangaId, title: mangaTitle ?? "", cover: mangaCover },
    chapter,
    onClick,
    undefined,
    readThroughChapters,
  );
  return (
    <button ref={ref} type="button" onClick={onClick} className={className}>
      {children}
    </button>
  );
}

type ChapterView = "grid" | "list";
const VIEW_KEY = "harbor.manga.chapterview";
const PAGE_SIZE = 200;
const VIRTUALIZE_AT = 200;

function readView(): ChapterView {
  const v = typeof localStorage !== "undefined" ? localStorage.getItem(VIEW_KEY) : null;
  return v === "grid" || v === "list" ? v : "grid";
}

function relativeDate(iso?: string): string | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  const secs = Math.round((Date.now() - then) / 1000);
  if (secs < 60) return t("just now");
  const mins = Math.round(secs / 60);
  if (mins < 60) return t("{n}m ago", { n: mins });
  const hours = Math.round(mins / 60);
  if (hours < 24) return t("{n}h ago", { n: hours });
  const days = Math.round(hours / 24);
  if (days < 7) return t("{n}d ago", { n: days });
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(then);
}

function chapterLabel(chapter: string | null): string {
  return chapter == null ? t("Oneshot") : t("Chapter {n}", { n: chapter });
}

// Scanlator labels used to arrive prefixed with the server name ("My Server ·
// Webtoon") via the aggregate provider; strip that prefix for display and for
// the scanlator filter so the scanlator alone is compared and shown.
function displayGroup(group?: string | null): string {
  const g = (group ?? "").trim();
  return g.replace(/^(?:my\s+server)[\s·|:/-]*/i, "").trim();
}

function flagLanguageName(code: string): string {
  const name = languageName(code);
  if (flagSrc(name)) return name;
  const base = code.split(/[-_]/)[0];
  return languageName(base);
}

function LangFlag({ code }: { code: string }) {
  return <Flag language={flagLanguageName(code)} size="sm" showLabel={false} />;
}

function chapterNum(c: MangaChapter, index: number): number {
  const n = c.chapter == null ? NaN : parseFloat(c.chapter);
  return Number.isFinite(n) ? n : index + 1;
}

function bucketOf(num: number): number {
  return Math.floor((Math.ceil(num) - 1) / 50);
}

function LangDropdown({
  langs,
  selected,
  onSelect,
}: {
  langs: Array<{ code: string; count: number }>;
  selected: string;
  onSelect: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const active = langs.find((l) => l.code === selected);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-11 items-center gap-2 rounded-xl border border-edge-soft bg-surface/60 px-4 text-[14px] text-ink transition-colors hover:border-edge hover:bg-elevated/60"
      >
        <LangFlag code={selected} />
        <span>{languageName(selected)}</span>
        <span className="text-ink-subtle">({active?.count ?? 0})</span>
        <ChevronDown
          size={16}
          className={`text-ink-subtle transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 max-h-80 w-64 overflow-y-auto rounded-xl border border-edge-soft bg-elevated py-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.45)]">
          {langs.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => {
                onSelect(l.code);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-[14px] transition-colors hover:bg-raised ${
                l.code === selected ? "text-ink" : "text-ink-muted"
              }`}
            >
              <span className="flex items-center gap-2">
                {l.code === selected ? (
                  <Check size={15} className="text-accent" />
                ) : (
                  <span className="w-[15px]" />
                )}
                <LangFlag code={l.code} />
                {languageName(l.code)}
              </span>
              <span className="text-[12px] text-ink-subtle">{l.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ChapterMeta({ chapter }: { chapter: MangaChapter }) {
  const rel = relativeDate(chapter.publishAt);
  const group = displayGroup(chapter.group);
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-ink-subtle">
      {group && (
        <span
          title={group}
          className="min-w-0 truncate rounded-full bg-accent/12 px-2 py-[3px] text-[11px] font-semibold text-accent ring-1 ring-inset ring-accent/25"
        >
          {group}
        </span>
      )}
      {group && rel && (
        <span aria-hidden className="shrink-0 text-ink-subtle/50">
          ·
        </span>
      )}
      {rel && <span className="shrink-0 whitespace-nowrap">{rel}</span>}
    </span>
  );
}

function ChapterProgress({ page, total }: { page: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.round((page / total) * 100)) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-edge-soft/60">
        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
      <span className="shrink-0 text-[11px] font-semibold tabular-nums text-accent">
        {page}/{total}
      </span>
    </div>
  );
}

const CHAPTER_SCAN_KEY = "harbor.manga.chapterscan.v1.";

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* storage unavailable — filters simply reset */
  }
}

function isCurrentChapter(progress: MangaProgressEntry | undefined, c: MangaChapter): boolean {
  if (
    !progress ||
    progress.completed ||
    progress.titleStatus === "completed" ||
    !progress.chapterId
  )
    return false;
  return progress.chapterId === c.id;
}

function ChapterDownloadButton({
  mangaId,
  chapterId,
  altChapterIds,
  info,
  serverDownloaded,
}: {
  mangaId: string;
  chapterId: string;
  altChapterIds?: string[];
  info?: MangaDownloadInfo;
  serverDownloaded?: boolean;
}) {
  const rec = useMangaDownloadGroup([chapterId, ...(altChapterIds ?? [])]);
  const t = useT();
  if (rec.status === "done") {
    return <Check size={16} className="shrink-0 text-accent" aria-label={t("Downloaded")} />;
  }
  if (rec.status === "downloading") {
    return (
      <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold tabular-nums text-ink-subtle">
        <Loader2 size={14} className="animate-spin" />
        {rec.total ? `${rec.done}/${rec.total}` : null}
      </span>
    );
  }
  if (rec.status === "paused") {
    return (
      <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold tabular-nums text-ink-subtle">
        <Pause size={14} />
        {rec.total ? `${rec.done}/${rec.total}` : null}
      </span>
    );
  }
  if (serverDownloaded) {
    return (
      <span
        aria-label={t("Saved on your server")}
        title={t("Saved on your server, reads instantly")}
        className="grid h-7 w-7 shrink-0 place-items-center text-accent/75"
      >
        <Server size={15} strokeWidth={2.2} />
      </span>
    );
  }
  return (
    <span
      role="button"
      tabIndex={-1}
      aria-label={t("Download chapter")}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        void downloadChapter(mangaId, chapterId, info);
      }}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-subtle transition-colors hover:bg-elevated hover:text-ink"
    >
      <Download size={16} className={rec.status === "error" ? "text-danger" : ""} />
    </span>
  );
}

function AnimeEndTag() {
  const t = useT();
  return (
    <span
      title={t("The anime adaptation ends at this chapter")}
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent/12 px-2 py-[3px] text-[10px] font-semibold uppercase tracking-wide text-accent ring-1 ring-accent/25"
    >
      <Tv size={11} strokeWidth={2.4} />
      {t("Anime ends")}
    </span>
  );
}

function ReadTag() {
  const t = useT();
  return (
    <span
      title={t("Read")}
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/15 px-2 py-[3px] text-[10px] font-semibold uppercase tracking-wide text-success ring-1 ring-success/25"
    >
      <Check size={11} strokeWidth={2.6} />
      {t("Read")}
    </span>
  );
}

export function ChapterList({
  chapters,
  langs,
  selectedLang,
  onSelectLang,
  onRead,
  mangaId,
  mangaTitle,
  mangaCover,
  animeEndChapter,
  readElsewhere,
  everyCopy = false,
  sources,
  pending = false,
  unanswered = false,
  onRefresh,
  scrollRoot,
}: {
  chapters: MangaChapter[];
  langs: Array<{ code: string; count: number }>;
  selectedLang: string;
  onSelectLang: (code: string) => void;
  onRead: (chapters: MangaChapter[], index: number) => void;
  mangaId?: string;
  mangaTitle?: string;
  mangaCover?: string;
  animeEndChapter?: number;
  /** Chapters read in another source's copy, by their group key. */
  readElsewhere?: ReadonlySet<string>;
  /** List each translation of a chapter instead of one. */
  everyCopy?: boolean;
  /** The choice of source, above the chapters. */
  sources?: ReactNode;
  pending?: boolean;
  /** A source gave no answer, which the sources above already say. */
  unanswered?: boolean;
  onRefresh?: () => void;
  scrollRoot?: RefObject<HTMLElement | null>;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const { newestFirst } = useMangaReadingPrefs();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [view, setView] = useState<ChapterView>(readView);
  const [range, setRange] = useState<number | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [scanFilter, setScanFilterState] = useState("");
  const batch = useMangaDownloadBatch(mangaId ?? "");

  const chooseScan = (name: string) => {
    setScanFilterState(name);
    writeStored(CHAPTER_SCAN_KEY + (mangaId ?? ""), name);
  };

  useEffect(() => {
    localStorage.setItem(VIEW_KEY, view);
  }, [view]);

  useEffect(() => {
    setScanFilterState(readStored(CHAPTER_SCAN_KEY + (mangaId ?? "")) ?? "");
  }, [mangaId]);

  useEffect(() => {
    setRange(null);
    setVisibleCount(PAGE_SIZE);
  }, [selectedLang, scanFilter, mangaId]);

  const progress = useMangaProgressEntry(mangaId, mangaTitle);
  const readIds = useReadMangaChapterIds(mangaId);
  const isRead = (c: MangaChapter) =>
    c.serverRead === true || readIds.has(c.id) || readElsewhere?.has(chapterGroupKey(c)) === true;

  const rawScoped = chapters;

  const sameChapterIds = useMemo(() => {
    const ids = new Map<string, string[]>();
    for (const c of rawScoped) {
      const key = chapterGroupKey(c);
      ids.set(key, [...(ids.get(key) ?? []), c.id]);
    }
    return ids;
  }, [rawScoped]);

  const scanOptions = useMemo(() => {
    const byName = new Map<string, number>();
    for (const c of rawScoped) {
      const name = displayGroup(c.group);
      if (!name) continue;
      byName.set(name, (byName.get(name) ?? 0) + 1);
    }
    return [...byName.entries()].map(([name, count]) => ({ name, count }));
  }, [rawScoped]);

  useEffect(() => {
    if (pending) return;
    if (scanFilter && !scanOptions.some((o) => o.name === scanFilter)) chooseScan("");
  }, [scanOptions, scanFilter, pending]);

  const scoped = useMemo(() => {
    if (scanFilter) return rawScoped.filter((c) => displayGroup(c.group) === scanFilter);
    return everyCopy ? rawScoped : readableChapters(rawScoped, selectedLang);
  }, [rawScoped, scanFilter, everyCopy, selectedLang]);

  const animeEndId = useMemo(() => {
    if (animeEndChapter == null) return null;
    let bestId: string | null = null;
    let bestNum = -Infinity;
    for (const c of scoped) {
      const n = c.chapter == null ? NaN : parseFloat(c.chapter);
      if (!Number.isFinite(n) || n > animeEndChapter || n <= bestNum) continue;
      bestNum = n;
      bestId = c.id;
    }
    return bestId;
  }, [scoped, animeEndChapter]);

  const nums = useMemo(() => {
    const m = new Map<string, number>();
    scoped.forEach((c, i) => m.set(c.id, chapterNum(c, i)));
    return m;
  }, [scoped]);

  const ranges = useMemo(() => {
    const map = new Map<number, { lo: number; hi: number }>();
    let max = 0;
    for (const c of scoped) {
      const num = nums.get(c.id) ?? 0;
      max = Math.max(max, Math.ceil(num));
      const b = bucketOf(num);
      if (!map.has(b)) map.set(b, { lo: b * 50 + 1, hi: b * 50 + 50 });
    }
    return [...map.entries()]
      .map(([b, r]) => ({ b, lo: r.lo, hi: Math.min(r.hi, max) }))
      .sort((a, z) => z.b - a.b);
  }, [scoped, nums]);

  const q = query.trim().toLowerCase();
  const searched = useMemo(() => {
    if (!q) return scoped;
    return scoped.filter((c) => matchesChapter(c, q));
  }, [scoped, q]);

  const showPager = !q && scoped.length > 60 && ranges.length > 1;

  const narrowed = useMemo(() => {
    if (!showPager || range == null) return searched;
    return searched.filter((c) => bucketOf(nums.get(c.id) ?? 0) === range);
  }, [searched, showPager, range, nums]);

  const ascending = useMemo(
    () =>
      narrowed
        .filter((c) => !unreadOnly || !isRead(c))
        .sort((a, b) => (nums.get(a.id) ?? 0) - (nums.get(b.id) ?? 0)),
    // isRead changes with these two.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [narrowed, nums, unreadOnly, readIds, readElsewhere],
  );
  const ordered = useMemo(
    () => (newestFirst ? [...ascending].reverse() : ascending),
    [ascending, newestFirst],
  );
  const visible = useMemo(() => ordered.slice(0, visibleCount), [ordered, visibleCount]);
  const remaining = ordered.length - visible.length;
  const useVirtual = view === "list" && ordered.length > VIRTUALIZE_AT && scrollRoot != null;
  const renderSource = useVirtual ? ordered : visible;
  const listVirtualizer = useVirtualizer({
    count: useVirtual ? ordered.length : 0,
    getScrollElement: () => scrollRoot?.current ?? null,
    estimateSize: () => 92,
    measureElement: (el) => el.getBoundingClientRect().height,
    overscan: 8,
  });
  const readChapter = (chapter: MangaChapter) => {
    const readingList = [...scoped].sort((a, b) => (nums.get(a.id) ?? 0) - (nums.get(b.id) ?? 0));
    const index = readingList.findIndex((c) => c.id === chapter.id);
    onRead(readingList, index >= 0 ? index : 0);
  };
  const showMore = () => setVisibleCount((n) => n + PAGE_SIZE);
  const refreshButton = onRefresh && (
    <button
      type="button"
      onClick={onRefresh}
      disabled={pending}
      className="inline-flex h-11 items-center gap-2 rounded-xl border border-edge-soft bg-surface/60 px-4 text-[14px] text-ink transition-colors hover:border-edge hover:bg-elevated/60 disabled:cursor-default disabled:opacity-50"
    >
      <RefreshCw
        size={16}
        className={pending ? "animate-spin motion-reduce:animate-none" : undefined}
      />
      {t("Refresh")}
    </button>
  );

  if (chapters.length === 0) {
    return (
      <section className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-[22px] font-medium tracking-tight text-ink">{t("Chapters")}</h2>
          {refreshButton}
        </div>
        {sources}
        {(pending || !unanswered) && (
          <div className="rounded-2xl border border-edge-soft bg-surface/40 px-6 py-14 text-center">
            {pending ? (
              <p className="flex items-center justify-center gap-2 text-[15px] text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                {t("Loading chapters...")}
              </p>
            ) : (
              <p className="text-[15px] text-ink-muted">
                {t("No chapters available in {lang} from this source.", {
                  lang: languageName(selectedLang),
                })}
              </p>
            )}
          </div>
        )}
      </section>
    );
  }

  const volumeSizes = new Map<string, number>();
  for (const c of renderSource)
    if (c.volume) volumeSizes.set(c.volume, (volumeSizes.get(c.volume) ?? 0) + 1);
  const volumeCount = volumeSizes.size;

  const renderListRow = (c: MangaChapter, i: number, source: MangaChapter[], last: boolean) => {
    const cur = isCurrentChapter(progress, c);
    const volumeHead =
      volumeCount > 1 && c.volume && (i === 0 || source[i - 1].volume !== c.volume) ? (
        <div
          key={`vol:${c.volume}:${c.id}`}
          className="flex items-center gap-3 border-b border-edge-soft/60 bg-canvas/50 px-5 py-2"
        >
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-subtle">
            {t("Volume {n}", { n: c.volume })}
          </span>
          <span className="text-[11px] tabular-nums text-ink-subtle">
            {t("{n} chapters", { n: volumeSizes.get(c.volume) ?? 0 })}
          </span>
        </div>
      ) : null;
    const row = (
      <ChapterContextButton
        key={c.id}
        mangaId={mangaId ?? ""}
        mangaTitle={mangaTitle}
        mangaCover={mangaCover}
        chapter={c}
        readThroughChapters={pending ? undefined : rawScoped}
        onClick={() => readChapter(c)}
        className={`group relative flex min-h-[64px] w-full items-center justify-between gap-4 ${last ? "" : "border-b border-edge-soft/60 "}px-5 py-3.5 text-start transition-colors hover:bg-elevated/40 ${
          cur ? "bg-accent/5" : ""
        }`}
      >
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center gap-2">
            <span className={`text-[12px] ${cur ? "text-accent" : "text-ink-subtle"}`}>
              {c.chapter == null ? t("Oneshot") : t("Ch. {n}", { n: c.chapter })}
            </span>
            {c.id === animeEndId && <AnimeEndTag />}
            {!cur && isRead(c) && <ReadTag />}
          </div>
          <span className="truncate text-[16px] font-semibold text-ink">
            {c.title?.trim() ? c.title : chapterLabel(c.chapter)}
          </span>
          {cur && progress && !progress.upNext && (
            <div className="mt-1 w-56">
              <ChapterProgress page={progress.page} total={progress.totalPages} />
            </div>
          )}
        </div>
        <div className="flex max-w-[55%] shrink-0 items-center gap-2.5">
          <ChapterMeta chapter={c} />
          <ChapterDownloadButton
            mangaId={mangaId ?? ""}
            chapterId={c.id}
            altChapterIds={(sameChapterIds.get(chapterGroupKey(c)) ?? [c.id]).filter(
              (id) => id !== c.id,
            )}
            info={{ title: mangaTitle, cover: mangaCover, chapter: c.chapter }}
            serverDownloaded={c.downloaded}
          />
          <BookOpen
            size={18}
            className="shrink-0 text-ink-subtle transition-colors group-hover:text-accent"
          />
        </div>
      </ChapterContextButton>
    );
    return volumeHead ? [volumeHead, row] : row;
  };

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h2 className="text-[22px] font-medium tracking-tight text-ink">{t("Chapters")}</h2>
          <span className="text-[15px] text-ink-subtle">{scoped.length}</span>
          {pending && (
            <span className="flex items-center gap-1.5 text-[12.5px] text-ink-subtle">
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
              {t("checking other sources")}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {refreshButton}
          <div className="flex h-11 items-center gap-1 rounded-xl border border-edge-soft bg-surface/60 p-1">
            {(
              [
                ["list", List],
                ["grid", LayoutGrid],
              ] as const
            ).map(([v, Icon]) => (
              <button
                key={v}
                type="button"
                aria-label={v === "list" ? t("list view") : t("grid view")}
                onClick={() => setView(v)}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  view === v ? "bg-elevated text-ink" : "text-ink-subtle hover:text-ink"
                }`}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
          <div className="flex h-11 items-center gap-1 rounded-xl border border-edge-soft bg-surface/60 p-1">
            {(["newest", "oldest"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={newestFirst === (s === "newest")}
                onClick={() => setMangaReadingPrefs({ newestFirst: s === "newest" })}
                className={`h-9 rounded-lg px-4 text-[13px] font-medium transition-colors ${
                  newestFirst === (s === "newest")
                    ? "bg-elevated text-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {s === "newest" ? t("Newest") : t("Oldest")}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={unreadOnly}
            onClick={() => setUnreadOnly((v) => !v)}
            className={`h-11 rounded-xl border px-4 text-[13px] font-medium transition-colors ${
              unreadOnly
                ? "border-accent bg-accent/12 text-accent"
                : "border-edge-soft bg-surface/60 text-ink-muted hover:bg-elevated/60 hover:text-ink"
            }`}
          >
            {t("Unread only")}
          </button>
          {mangaId && ascending.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (batch.status === "downloading") {
                  pauseMangaDownloadBatch(mangaId);
                  return;
                }
                if (batch.status === "paused") {
                  resumeMangaDownloadBatch(mangaId);
                  return;
                }
                void downloadAllChapters(
                  mangaId,
                  ascending.map((c) => ({
                    chapterId: c.id,
                    info: { title: mangaTitle, cover: mangaCover, chapter: c.chapter },
                  })),
                );
              }}
              aria-label={
                batch.status === "downloading"
                  ? t("Pause downloads")
                  : batch.status === "paused"
                    ? t("Resume downloads")
                    : t("Download all")
              }
              className="flex h-11 items-center gap-2 rounded-xl border border-edge-soft bg-surface/60 px-3.5 text-[13px] font-medium text-ink-muted transition-[color,background-color,transform] hover:bg-elevated/60 hover:text-ink active:scale-[0.96] motion-reduce:active:scale-100"
            >
              {batch.status === "downloading" ? (
                <Pause size={16} />
              ) : batch.status === "paused" ? (
                <Play size={16} />
              ) : (
                <Download size={16} />
              )}
              {batch.status === "downloading"
                ? t("Pause downloads")
                : batch.status === "paused"
                  ? t("Resume downloads")
                  : batch.status === "error"
                    ? t("Retry downloads")
                    : t("Download all")}
              {(batch.status === "downloading" || batch.status === "paused") && batch.total > 0 && (
                <span className="tabular-nums text-ink-subtle">
                  {batch.done}/{batch.total}
                </span>
              )}
            </button>
          )}
          {langs.length > 1 && (
            <LangDropdown langs={langs} selected={selectedLang} onSelect={onSelectLang} />
          )}
        </div>
      </div>

      {sources}

      <div className="relative">
        <Search
          size={18}
          className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-subtle"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Search chapters...")}
          className="h-11 w-full rounded-xl border border-edge-soft bg-surface/60 ps-11 pe-4 text-[14px] text-ink transition-colors placeholder:text-ink-subtle focus:border-edge focus:outline-none"
        />
      </div>

      {scanOptions.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="me-1 text-[13px] font-medium text-ink-subtle">{t("Scanlator")}</span>
          <button
            type="button"
            onClick={() => chooseScan("")}
            className={`h-9 rounded-lg px-3.5 text-[13px] font-medium transition-colors ${
              scanFilter === ""
                ? "bg-accent text-canvas"
                : "bg-elevated/50 text-ink-muted hover:text-ink"
            }`}
          >
            {t("All")}
          </button>
          {scanOptions.map((o) => (
            <button
              key={o.name}
              type="button"
              onClick={() => chooseScan(o.name)}
              className={`h-9 rounded-lg px-3.5 text-[13px] font-medium transition-colors ${
                scanFilter === o.name
                  ? "bg-accent text-canvas"
                  : "bg-elevated/50 text-ink-muted hover:text-ink"
              }`}
            >
              {o.name}
              <span className="ms-1.5 text-[11px] font-normal tabular-nums text-ink-subtle">
                {o.count}
              </span>
            </button>
          ))}
        </div>
      )}

      {showPager && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="me-1 text-[13px] font-medium text-ink-subtle">{t("Jump to")}</span>
          <button
            type="button"
            onClick={() => setRange(null)}
            className={`h-9 rounded-lg px-3.5 text-[13px] font-medium tabular-nums transition-colors ${
              range == null
                ? "bg-accent text-canvas"
                : "bg-elevated/50 text-ink-muted hover:text-ink"
            }`}
          >
            {t("All")}
          </button>
          {ranges.map((r) => (
            <button
              key={r.b}
              type="button"
              onClick={() => setRange(r.b)}
              className={`h-9 rounded-lg px-3.5 text-[13px] font-medium tabular-nums transition-colors ${
                range === r.b
                  ? "bg-accent text-canvas"
                  : "bg-elevated/50 text-ink-muted hover:text-ink"
              }`}
            >
              {r.hi}-{r.lo}
            </button>
          ))}
        </div>
      )}

      {ordered.length === 0 ? (
        <div className="rounded-2xl border border-edge-soft bg-surface/40 px-6 py-14 text-center">
          <p className="text-[15px] text-ink-muted">
            {unreadOnly && !q
              ? t("Every chapter here is read.")
              : t("No chapters match your search.")}
          </p>
        </div>
      ) : view === "list" ? (
        <div className="overflow-hidden rounded-2xl border border-edge-soft bg-surface/40">
          {useVirtual ? (
            <div className="relative w-full" style={{ height: listVirtualizer.getTotalSize() }}>
              {listVirtualizer.getVirtualItems().map((v) => {
                const c = ordered[v.index];
                if (!c) return null;
                return (
                  <div
                    key={v.key}
                    data-index={v.index}
                    ref={listVirtualizer.measureElement}
                    className="absolute start-0 top-0 w-full"
                    style={{ transform: `translateY(${v.start}px)` }}
                  >
                    {renderListRow(c, v.index, ordered, v.index === ordered.length - 1)}
                  </div>
                );
              })}
            </div>
          ) : (
            renderSource.map((c, i) =>
              renderListRow(c, i, renderSource, i === renderSource.length - 1),
            )
          )}
        </div>
      ) : (
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}
        >
          {visible.map((c) => {
            const cur = isCurrentChapter(progress, c);
            return (
              <ChapterContextButton
                key={c.id}
                mangaId={mangaId ?? ""}
                mangaTitle={mangaTitle}
                mangaCover={mangaCover}
                chapter={c}
                readThroughChapters={pending ? undefined : rawScoped}
                onClick={() => readChapter(c)}
                className={`group relative flex min-h-[64px] flex-col justify-between gap-2 rounded-xl border bg-surface/60 px-4 py-3.5 text-start transition-colors hover:bg-elevated/60 ${
                  cur ? "border-accent/70" : "border-edge-soft hover:border-edge"
                }`}
              >
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className={`text-[12px] ${cur ? "text-accent" : "text-ink-subtle"}`}>
                      {c.chapter == null ? t("Oneshot") : t("Ch. {n}", { n: c.chapter })}
                    </span>
                    {c.id === animeEndId && <AnimeEndTag />}
                    {!cur && isRead(c) && <ReadTag />}
                  </div>
                  <span className="line-clamp-1 text-[15px] font-semibold text-ink">
                    {c.title?.trim() ? c.title : chapterLabel(c.chapter)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <ChapterMeta chapter={c} />
                    {cur && progress && !progress.upNext && (
                      <ChapterProgress page={progress.page} total={progress.totalPages} />
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <ChapterDownloadButton
                      mangaId={mangaId ?? ""}
                      chapterId={c.id}
                      altChapterIds={(sameChapterIds.get(chapterGroupKey(c)) ?? [c.id]).filter(
                        (id) => id !== c.id,
                      )}
                      info={{ title: mangaTitle, cover: mangaCover, chapter: c.chapter }}
                      serverDownloaded={c.downloaded}
                    />
                    <BookOpen
                      size={16}
                      className="shrink-0 text-ink-subtle transition-colors group-hover:text-accent"
                    />
                  </div>
                </div>
              </ChapterContextButton>
            );
          })}
        </div>
      )}
      {remaining > 0 && (view === "grid" || !useVirtual) && (
        <button
          type="button"
          onClick={showMore}
          className="h-11 w-full rounded-xl border border-edge-soft bg-surface/60 text-[13.5px] font-semibold text-ink-muted transition-colors hover:border-edge hover:bg-elevated/60 hover:text-ink"
        >
          {t("Show more chapters ({n} remaining)", { n: remaining })}
        </button>
      )}
    </section>
  );
}
