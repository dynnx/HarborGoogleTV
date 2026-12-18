import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MangaListing } from "@/lib/manga/directory";
import { carriedPage, type SourceRow } from "@/lib/manga/source-match";
import {
  defaultMode,
  looksLikeStrip,
  nextPick,
  readsRightToLeft,
  spreadsOf,
  startFrom,
  tvMode,
  type PageSize,
  type ReaderMode,
  type ReadingStart,
} from "@/lib/manga/tv-reader";
import {
  noteStrip,
  setTitleLayout,
  type PageBackground,
  type TitleLayout,
} from "@/lib/manga/reading-prefs";
import { afterChapterFinished, sweepReadDownloads } from "@/lib/manga/save-ahead";
import { getMangaMatchEntry, normalizeTitle, setMangaMatch } from "@/lib/manga-match";
import { recordMangaProgress, useReadMangaChapterIds } from "@/lib/manga-progress";
import { clearMangaReading, setMangaReading } from "@/lib/manga-reading-state";
import { useProfiles } from "@/lib/profiles";
import { SFX } from "@/lib/sfx";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { setBpFocus } from "../use-bp-focus";
import { bpChapterLabel } from "./bp-manga-label";
import { setBpMangaPrefs, useBpMangaPrefs } from "./bp-manga-prefs";
import { BpMangaPage } from "./bp-manga-page";
import { BpMangaReaderMenu } from "./bp-manga-reader-menu";
import { BpMangaStrip, SCROLL_SPEEDS, type StripHandle } from "./bp-manga-strip";
import { setBpReaderKeyHandler } from "./bp-reader-key";
import { chapterPages, fetchPage } from "./use-bp-manga-pages";
import type { BpMangaSourceChoice } from "./use-bp-manga-title";

const PRELOAD = 4;
const SAVE_MS = 600;
const TOAST_MS = 2_600;
const LAST_PAGE = Number.MAX_SAFE_INTEGER;
const NO_PAGES: string[] = [];
const BACKGROUND: Record<PageBackground, string> = {
  black: "bg-black text-white",
  dark: "bg-[#0b0b0d] text-white",
  gray: "bg-[#262626] text-white",
  light: "bg-[#f5f5f5] text-black",
};

export function BpMangaReader({
  listing,
  source: opened,
  start,
  rows,
  choiceFor,
  onSource,
  describeSource,
  onClose,
}: {
  listing: MangaListing;
  source: BpMangaSourceChoice;
  start: ReadingStart;
  rows: SourceRow[];
  choiceFor: (id: string) => BpMangaSourceChoice | null;
  onSource: (id: string) => void;
  describeSource: (row: SourceRow) => string;
  onClose: () => void;
}) {
  const t = useBpT();
  const pid = useProfiles().activeId ?? "default";
  const prefs = useBpMangaPrefs();
  const [source, setSource] = useState(opened);
  // Where to open a chapter, in the pages of the copy it was last read in.
  const [target, setTarget] = useState<ReadingStart>(start);
  const index = target.index;
  const chapter = source.chapters[index];
  const [urls, setUrls] = useState<string[]>(NO_PAGES);
  const [page, setPage] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [sizes, setSizes] = useState<Map<number, PageSize>>(new Map());
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [scrolling, setScrolling] = useState(false);
  const [isPrivate, setPrivate] = useState(false);
  const read = useReadMangaChapterIds(source.manga.id);
  const strip = useRef<StripHandle | null>(null);
  const surface = useRef<HTMLButtonElement | null>(null);
  const asking = useRef(false);

  // Private reading leaves no trace, so what is picked then lasts until the reader closes.
  const [privateLayout, setPrivateLayout] = useState<TitleLayout>({});
  const layout: TitleLayout = {
    mode: prefs.modes[listing.key],
    direction: prefs.directions[listing.key],
    ...(isPrivate ? privateLayout : null),
  };
  const pickLayout = (patch: TitleLayout) => {
    if (isPrivate) setPrivateLayout((held) => ({ ...held, ...patch }));
    else setTitleLayout(listing.key, patch);
  };
  const tall = looksLikeStrip([...sizes.values()]);
  useEffect(() => {
    if (tall && !isPrivate) noteStrip(listing.key);
  }, [tall, isPrivate, listing.key]);
  const picked = layout.mode && tvMode(layout.mode);
  const automatic: ReaderMode =
    tall || prefs.strips.includes(listing.key) ? "strip" : defaultMode(listing.country);
  const mode: ReaderMode = picked ?? automatic;
  const rtl = (layout.direction ?? (readsRightToLeft(listing.country) ? "rtl" : "ltr")) === "rtl";
  const label = useCallback(
    (one: Parameters<typeof bpChapterLabel>[0]) => bpChapterLabel(one, t),
    [t],
  );

  const toastTimer = useRef(0);
  const say = useCallback((text: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = window.setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  // The chapter's pages.
  useEffect(() => {
    if (!chapter) return;
    let stopped = false;
    asking.current = false;
    setUrls(NO_PAGES);
    setSizes(new Map());
    setFailed(false);
    chapterPages(source.provider, chapter.id, attempt > 0)
      .then((list) => {
        if (stopped) return;
        setPage(
          target.page === LAST_PAGE
            ? list.length - 1
            : carriedPage(target.page, target.total, list.length),
        );
        setUrls(list);
      })
      .catch(() => {
        if (stopped) return;
        setFailed(true);
        setMenu(true);
      });
    return () => {
      stopped = true;
    };
  }, [source, chapter, target, attempt]);

  const spreads = useMemo(
    () =>
      mode === "double"
        ? spreadsOf(
            urls.length,
            (i) => {
              const size = sizes.get(i);
              return !!size && size.w > size.h;
            },
            prefs.singleCover,
          )
        : [],
    [mode, urls.length, sizes, prefs.singleCover],
  );
  const spread = spreads.find((s) => s.includes(page)) ?? [page];
  // Two pages up means the second one has been seen as well.
  const seen = mode === "double" ? spread[spread.length - 1] : page;

  // Pages ahead, and the next chapter once this one is nearly done.
  useEffect(() => {
    if (urls.length === 0) return;
    let stopped = false;
    void (async () => {
      for (const url of urls.slice(seen + 1, seen + 1 + PRELOAD)) {
        if (stopped) return;
        await fetchPage(url, true).catch(() => null);
      }
      const next = source.chapters[index + 1];
      if (stopped || !next || seen < urls.length - 3) return;
      const ahead = await chapterPages(source.provider, next.id).catch(() => NO_PAGES);
      for (const url of ahead.slice(0, 2)) {
        if (stopped) return;
        await fetchPage(url, true).catch(() => null);
      }
    })();
    return () => {
      stopped = true;
    };
  }, [urls, seen, source, index]);

  // The reading place. Titles go by one name whatever source they are read in,
  // so AniList is matched once, by the id the catalogue already knows.
  useEffect(() => {
    const key = normalizeTitle(listing.title);
    if (!key) return;
    for (const [tracker, id] of [
      ["anilist", listing.id],
      ["mal", listing.malId],
    ] as const) {
      if (id && !getMangaMatchEntry(pid, tracker, key)?.confirmed)
        setMangaMatch(pid, tracker, key, String(id), listing.title);
    }
  }, [pid, listing]);

  const finished = useRef("");
  const save = useRef<() => void>(() => {});
  save.current = () => {
    if (isPrivate || !chapter || urls.length === 0) return;
    const number = Math.min(seen + 1, urls.length);
    recordMangaProgress(pid, {
      id: source.manga.id,
      title: listing.title,
      cover: listing.cover ?? source.manga.cover,
      sourceId: source.id,
      chapterId: chapter.id,
      chapterNumber: chapter.chapter,
      chapterLabel: label(chapter),
      page: number,
      totalPages: urls.length,
      completed: number >= urls.length,
      updatedAt: Date.now(),
    });
    if (number < urls.length || finished.current === chapter.id) return;
    finished.current = chapter.id;
    afterChapterFinished(
      pid,
      { id: source.manga.id, title: listing.title, cover: listing.cover ?? source.manga.cover },
      source.chapters,
      chapter.id,
    );
  };
  useEffect(() => {
    if (isPrivate || !chapter || urls.length === 0) {
      clearMangaReading();
      return;
    }
    setMangaReading({
      mangaId: source.manga.id,
      title: listing.title,
      cover: listing.cover,
      chapter: chapter.chapter,
      chapterLabel: label(chapter),
      page: seen + 1,
      totalPages: urls.length,
    });
    const timer = window.setTimeout(() => save.current(), SAVE_MS);
    return () => window.clearTimeout(timer);
  }, [isPrivate, chapter, urls, seen, source, listing, label]);
  useEffect(
    () => () => {
      save.current();
      clearMangaReading();
      void sweepReadDownloads();
    },
    [],
  );

  const openChapter = useCallback(
    (next: number, at = 0) => {
      const one = source.chapters[next];
      if (!one) return;
      save.current();
      setMenu(false);
      setAttempt(0);
      setTarget({ index: next, page: at, total: 0 });
      say(label(one));
    },
    [source, say, label],
  );

  const forward = useCallback(() => {
    if (urls.length === 0) return;
    const after = mode === "double" ? spread[spread.length - 1] + 1 : page + 1;
    if (mode !== "strip" && after < urls.length) {
      setPage(after);
      SFX.pageTurn("next");
      return;
    }
    const next = source.chapters[index + 1];
    if (!next) {
      say(t("That's the newest chapter."));
      return;
    }
    if (!prefs.autoNext && !asking.current) {
      asking.current = true;
      say(t("End of chapter. Press again for {chapter}", { chapter: label(next) }));
      return;
    }
    openChapter(index + 1);
  }, [urls, mode, spread, page, source, index, prefs.autoNext, say, t, label, openChapter]);

  const backward = useCallback(() => {
    if (urls.length === 0) return;
    const first = mode === "double" ? spread[0] : page;
    asking.current = false;
    if (mode !== "strip" && first > 0) {
      setPage(first - 1);
      SFX.pageTurn("prev");
      return;
    }
    if (index > 0) openChapter(index - 1, LAST_PAGE);
    else say(t("That's the first page."));
  }, [urls, mode, spread, page, index, openChapter, say, t]);

  const move = (id: string) => {
    const next = choiceFor(id);
    if (!next || id === source.id || !chapter) {
      setMenu(false);
      return;
    }
    const place = {
      id: "",
      title: "",
      chapterId: "",
      chapterNumber: chapter.chapter,
      chapterLabel: "",
      page: page + 1,
      totalPages: urls.length,
      updatedAt: 0,
    };
    const there = startFrom(next.chapters, place);
    if (
      chapter.chapter == null ||
      Number(next.chapters[there.index].chapter) !== Number(chapter.chapter)
    ) {
      say(t("{name} doesn't have {chapter}.", { name: next.name, chapter: label(chapter) }));
      return;
    }
    save.current();
    setSource(next);
    setTarget(there);
    setAttempt(0);
    setMenu(false);
    onSource(id);
    say(next.name);
  };

  useEffect(() => {
    setBpReaderKeyHandler((key, repeat) => {
      if (key === "menu") {
        setScrolling(false);
        setMenu((open) => !open);
        return true;
      }
      if (menu) return key === "previous" || key === "next";
      if (key === "next" || key === "previous") {
        if (!repeat) openChapter(index + (key === "next" ? 1 : -1));
        return true;
      }
      setScrolling(false);
      if (mode === "strip") {
        if (key === "up" || key === "down") {
          const way = key === "down" ? 1 : -1;
          // Holding the key runs through a chapter, never past its end.
          if (!strip.current?.scroll(way) && !repeat) (way > 0 ? forward : backward)();
          return true;
        }
        const way = key === "right" ? 1 : -1;
        if (!strip.current?.jump(way) && !repeat) (way > 0 ? forward : backward)();
        return true;
      }
      const ahead = key === "down" || key === (rtl ? "left" : "right");
      const end = ahead ? seen >= urls.length - 1 : page === 0;
      if (repeat && end) return true;
      (ahead ? forward : backward)();
      return true;
    });
    return () => setBpReaderKeyHandler(null);
  }, [menu, mode, rtl, page, seen, index, urls.length, forward, backward, openChapter]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.key.startsWith("MediaPlay") && e.key !== "MediaPause") return;
      e.preventDefault();
      e.stopPropagation();
      setScrolling(false);
      setMenu((open) => !open);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(
    () =>
      pushBpBack(() => {
        close.current();
        return true;
      }),
    [],
  );

  useEffect(() => {
    if (!menu && surface.current) setBpFocus(surface.current, { silent: true });
  }, [menu]);

  const onSize = useCallback((i: number, size: PageSize) => {
    setSizes((held) => {
      const was = held.get(i);
      if (was?.w === size.w && was.h === size.h) return held;
      return new Map(held).set(i, size);
    });
  }, []);
  const onPage = useCallback((next: number) => {
    asking.current = false;
    setPage(next);
  }, []);
  const onEnd = useCallback(() => {
    setScrolling(false);
    forward();
  }, [forward]);
  const hide = useCallback(() => setMenu(false), []);

  // The next page is drawn out of sight, so turning to it is immediate.
  const waiting = mode === "paged" ? page + 1 : spread[spread.length - 1] + 1;
  const ahead =
    mode === "strip"
      ? []
      : (mode === "double" ? (spreads.find((s) => s.includes(waiting)) ?? []) : [waiting]).filter(
          (i) => i < urls.length,
        );
  const drawn = [...spread.map((i) => ({ i, on: true })), ...ahead.map((i) => ({ i, on: false }))];

  return (
    <div
      data-bp-dialog
      role="dialog"
      aria-label={listing.title}
      className={`absolute inset-0 z-[80] ${BACKGROUND[prefs.background] ?? BACKGROUND.black}`}
    >
      <button
        ref={surface}
        type="button"
        data-bp-focusable
        aria-label={t("Reader menu")}
        onClick={() => {
          setScrolling(false);
          setMenu(true);
        }}
        className="absolute inset-0 outline-none"
      />
      <div className="pointer-events-none absolute inset-0">
        {urls.length === 0 ? (
          <div className="grid h-full place-items-center text-[clamp(14px,2vh,24px)] opacity-70">
            {failed
              ? t("{name} didn't send this chapter.", { name: source.name })
              : t("Opening {chapter}…", { chapter: chapter ? label(chapter) : "" })}
          </div>
        ) : mode === "strip" ? (
          <BpMangaStrip
            ref={strip}
            urls={urls}
            first={page}
            sizes={sizes}
            gap={prefs.gap}
            attempt={attempt}
            speed={scrolling && !menu ? SCROLL_SPEEDS[prefs.speed] : 0}
            onSize={onSize}
            onPage={onPage}
            onEnd={onEnd}
          />
        ) : (
          <div
            dir={rtl ? "rtl" : "ltr"}
            className="relative flex h-full w-full items-center justify-center"
          >
            {drawn.map(({ i, on }) => (
              <div
                key={urls[i]}
                className={
                  on
                    ? `flex h-full items-center justify-center ${spread.length > 1 ? "max-w-[50%]" : "max-w-full"}`
                    : "invisible absolute inset-0"
                }
              >
                <BpMangaPage
                  url={urls[i]}
                  index={i}
                  attempt={attempt}
                  onSize={onSize}
                  className="block max-h-full max-w-full object-contain"
                  style={{ height: "100vh" }}
                />
              </div>
            ))}
          </div>
        )}
        {prefs.warmth > 0 && (
          <div
            aria-hidden
            className="absolute inset-0 mix-blend-multiply"
            style={{ background: `rgba(255, 176, 92, ${prefs.warmth * 0.6})` }}
          />
        )}
        {prefs.dim > 0 && (
          <div
            aria-hidden
            className="absolute inset-0"
            style={{ background: `rgba(0, 0, 0, ${prefs.dim * 0.7})` }}
          />
        )}
        {toast && !menu && (
          <p
            role="status"
            className="absolute bottom-[7vh] left-1/2 -translate-x-1/2 rounded-full bg-black/85 px-[clamp(18px,1.6vw,32px)] py-[clamp(9px,1.2vh,16px)] text-[clamp(14px,2vh,24px)] font-semibold text-white [[data-bp-studio]_&]:font-medium"
          >
            {toast}
          </p>
        )}
      </div>
      {menu && (
        <BpMangaReaderMenu
          title={listing.title}
          chapters={source.chapters}
          index={index}
          page={page}
          total={urls.length}
          mode={mode}
          automatic={!picked}
          rtl={rtl}
          prefs={prefs}
          failed={failed || (urls.length > 0 && !sizes.has(page))}
          isPrivate={isPrivate}
          read={read}
          rows={rows}
          sourceId={source.id}
          label={label}
          describeSource={describeSource}
          onMode={() => pickLayout({ mode: nextPick(picked, automatic) })}
          onDirection={() => pickLayout({ direction: rtl ? "ltr" : "rtl" })}
          onPrefs={setBpMangaPrefs}
          onPrivate={() => setPrivate((v) => !v)}
          onAutoScroll={() => {
            setMenu(false);
            setScrolling(true);
          }}
          onRetry={() => {
            setMenu(false);
            setTarget({ index, page, total: urls.length });
            setAttempt((n) => n + 1);
          }}
          onChapter={openChapter}
          onSource={move}
          onHide={hide}
          onClose={() => close.current()}
        />
      )}
    </div>
  );
}
