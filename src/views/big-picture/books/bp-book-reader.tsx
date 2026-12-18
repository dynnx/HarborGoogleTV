import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ebookParagraphs, ebookTextIdentity } from "@/lib/ebook/chapter-locations";
import {
  prefetchSourceEBookContent,
  sourceEBookContent,
  type EBookChapter,
  type EBookChapterContent,
} from "@/lib/ebook/providers";
import { loadEBookProgress, saveEBookProgress, saveEBookResume } from "@/lib/ebook/reader-state";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { SFX } from "@/lib/sfx";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { setBpReaderKeyHandler } from "../manga/bp-reader-key";
import { setBpFocus } from "../use-bp-focus";
import { BpBookMenu } from "./bp-book-menu";
import { bookChapterLabel } from "./bp-book-label";
import { BOOK_PAPERS, BOOK_SIZES, bookPrefs, saveBookPrefs } from "./bp-books-state";

const SAVE_MS = 600;
const TOAST_MS = 2_600;
/** Only this much text is laid out at a time, so a huge chapter opens as fast as a short one. */
const PART = 24_000;

/** Where to stand once the pages are known: on a paragraph, or at either end. */
type Place = { line: number } | "start" | "end";
type Unit = { from: number; to: number } | { image: string };

function unitsOf(lines: string[], images: string[]): Unit[] {
  const units: Unit[] = [];
  let from = 0;
  let size = 0;
  lines.forEach((line, i) => {
    size += line.length;
    if (size < PART && i < lines.length - 1) return;
    units.push({ from, to: i + 1 });
    from = i + 1;
    size = 0;
  });
  return [...units, ...images.map((image) => ({ image }))];
}

export function BpBookReader({
  bookId,
  title,
  profile,
  chapters,
  start,
  onClose,
}: {
  bookId: string;
  title: string;
  profile: string;
  chapters: EBookChapter[];
  start: { index: number; fresh?: boolean };
  onClose: (index: number) => void;
}) {
  const t = useBpT();
  const [index, setIndex] = useState(start.index);
  const chapter = chapters[index];
  const [content, setContent] = useState<EBookChapterContent | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [unit, setUnit] = useState(0);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [prefs, setPrefs] = useState(bookPrefs);
  const surface = useRef<HTMLButtonElement | null>(null);
  const sheet = useRef<HTMLDivElement | null>(null);
  const place = useRef<Place>(start.fresh ? "start" : { line: -1 });
  /** The page each paragraph on the sheet starts on. */
  const starts = useRef<number[]>([]);
  const label = useCallback((one: EBookChapter, at: number) => bookChapterLabel(one, at, t), [t]);

  const toastTimer = useRef(0);
  const say = useCallback((text: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = window.setTimeout(() => setToast(null), TOAST_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  // A PDF page comes with its words as well. The picture is the page, the words would repeat it.
  const pdf = !!content?.pdf;
  const text = pdf ? "" : (content?.text ?? "");
  const lines = useMemo(() => ebookParagraphs(text), [text]);
  const units = useMemo(() => unitsOf(lines, content?.images ?? []), [lines, content]);
  const shown = units[unit];

  useEffect(() => {
    if (!chapter) return;
    let gone = false;
    setContent(null);
    setFailed(false);
    sourceEBookContent(bookId, chapter.id, chapter.title)
      .then((got) => {
        if (gone) return;
        const found = unitsOf(got.pdf ? [] : ebookParagraphs(got.text ?? ""), got.images ?? []);
        if (!found.length) throw new Error("empty");
        if (typeof place.current === "object" && place.current.line < 0)
          place.current = { line: loadEBookProgress(profile, bookId, `${chapter.id}:harbor`) };
        const at = place.current;
        setUnit(
          at === "end"
            ? found.length - 1
            : at === "start"
              ? 0
              : "image" in found[0]
                ? Math.min(at.line, found.length - 1)
                : Math.max(
                    0,
                    found.findIndex((one) => "to" in one && at.line < one.to),
                  ),
        );
        setPage(0);
        setContent(got);
      })
      .catch(() => {
        if (gone) return;
        setFailed(true);
        setMenu(true);
      });
    return () => {
      gone = true;
    };
  }, [bookId, profile, chapter, attempt]);

  // The sheet is one long row of columns, each as wide as the page.
  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el || !shown || "image" in shown) {
      starts.current = [];
      setPages(1);
      setPage(0);
      return;
    }
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const step = el.clientWidth + gap;
    const count = Math.max(1, Math.round((el.scrollWidth + gap) / step));
    const left = el.getBoundingClientRect().left - el.scrollLeft;
    starts.current = Array.from(el.children, (child) => {
      const box = child.getClientRects()[0];
      return box ? Math.max(0, Math.round((box.left - left) / step)) : 0;
    });
    const at = place.current;
    const to =
      at === "start"
        ? 0
        : at === "end"
          ? count - 1
          : (starts.current[Math.max(0, at.line - shown.from)] ?? 0);
    const next = Math.min(count - 1, to);
    el.scrollLeft = next * step;
    setPages(count);
    setPage(next);
  }, [shown, prefs.size]);

  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    el.scrollLeft = page * (el.clientWidth + gap);
  }, [page]);

  const last = unit >= units.length - 1 && page >= pages - 1;
  // The first paragraph that starts on this page, or the one that runs through it.
  const lineHere = (): number => {
    if (!shown || "image" in shown) return Math.max(0, lines.length - 1);
    if (last) return shown.to - 1;
    const fresh = starts.current.indexOf(page);
    if (fresh >= 0) return shown.from + fresh;
    const through = starts.current.filter((at) => at < page).length - 1;
    return shown.from + Math.max(0, through);
  };
  const share = (): number => {
    if (!units.length) return 0;
    if (last) return 100;
    return Math.floor(((unit + page / Math.max(1, pages)) / units.length) * 100);
  };

  const save = useRef<() => void>(() => {});
  save.current = () => {
    if (!chapter || !content || !units.length) return;
    const done = share();
    saveEBookProgress(profile, bookId, `${chapter.id}:harbor`, lines.length ? lineHere() : unit);
    saveEBookResume(profile, bookId, {
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      chapterLabel: chapter.chapter,
      volumeLabel:
        chapter.volumeTitle ||
        (chapter.volume ? t("Volume {volume}", { volume: chapter.volume }) : undefined),
      chapterProgress: done,
      bookProgress: Math.round(((index + done / 100) / chapters.length) * 100),
      chapterIndex: index,
      totalChapters: chapters.length,
      ...(lines.length && { textIdentity: ebookTextIdentity(text) }),
    });
  };
  useEffect(() => {
    if (!content) return;
    const timer = window.setTimeout(() => save.current(), SAVE_MS);
    return () => window.clearTimeout(timer);
  }, [content, unit, page, pages]);
  useEffect(() => () => save.current(), []);

  // The next chapter is fetched on the way there, so the last page turns like any other.
  const nearEnd = !!content && unit >= units.length - 1 && page >= pages - 4;
  useEffect(() => {
    const next = chapters[index + 1];
    if (nearEnd && next) void prefetchSourceEBookContent(bookId, next.id).catch(() => undefined);
  }, [nearEnd, chapters, index, bookId]);

  const openChapter = useCallback(
    (next: number, at: Place = "start") => {
      const one = chapters[next];
      if (!one) return;
      save.current();
      place.current = at;
      setMenu(false);
      setContent(null);
      setIndex(next);
      if (next === index) setAttempt((n) => n + 1);
      say(label(one, next));
    },
    [chapters, index, label, say],
  );

  const turn = (way: 1 | -1, repeat: boolean) => {
    if (!content) return;
    if (way > 0 ? page < pages - 1 : page > 0) {
      setPage(page + way);
      if (!repeat) SFX.pageTurn(way > 0 ? "next" : "prev");
      return;
    }
    if (units[unit + way]) {
      place.current = way > 0 ? "start" : "end";
      setUnit(unit + way);
      return;
    }
    // Holding the key runs through a chapter, never past its end.
    if (repeat) return;
    if (chapters[index + way]) openChapter(index + way, way > 0 ? "start" : "end");
    else say(way > 0 ? t("You have reached the end.") : t("That's the first page."));
  };

  useEffect(() => {
    setBpReaderKeyHandler((key, repeat) => {
      if (key === "menu") {
        setMenu((open) => !open);
        return true;
      }
      if (menu) return key === "previous" || key === "next";
      if (key === "next" || key === "previous") {
        if (!repeat) openChapter(index + (key === "next" ? 1 : -1));
        return true;
      }
      turn(key === "right" || key === "down" ? 1 : -1, repeat);
      return true;
    });
    return () => setBpReaderKeyHandler(null);
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.key.startsWith("MediaPlay") && e.key !== "MediaPause") return;
      e.preventDefault();
      e.stopPropagation();
      setMenu((open) => !open);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const close = useRef(() => {});
  close.current = () => onClose(index);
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

  const change = (patch: Partial<typeof prefs>) => {
    // Bigger words move to other pages, so the place is held by its paragraph.
    place.current = last && !("size" in patch) ? "end" : { line: lineHere() };
    const next = { ...prefs, ...patch };
    saveBookPrefs(next);
    setPrefs(next);
  };
  const hide = useCallback(() => setMenu(false), []);

  return (
    <div
      data-bp-dialog
      role="dialog"
      aria-label={title}
      className={`absolute inset-0 z-[80] ${BOOK_PAPERS[prefs.paper].className}`}
    >
      <button
        ref={surface}
        type="button"
        data-bp-focusable
        aria-label={t("Reader menu")}
        onClick={() => setMenu(true)}
        className="absolute inset-0 outline-none"
      />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center px-[7vw] pb-[3.4vh] pt-[6vh]">
        {!content || !shown ? (
          <p className="grid flex-1 place-items-center text-[clamp(14px,2.2vh,26px)] opacity-70">
            {failed
              ? t("This chapter did not open.")
              : t("Opening {chapter}…", { chapter: chapter ? label(chapter, index) : "" })}
          </p>
        ) : "image" in shown ? (
          <BookPicture key={shown.image} src={shown.image} headers={content.imageHeaders} />
        ) : (
          <div
            ref={sheet}
            dir="ltr"
            data-book-sheet
            className="min-h-0 w-full max-w-[31em] flex-1 overflow-hidden font-serif leading-[1.6]"
            style={{
              fontSize: `${BOOK_SIZES[prefs.size]}vh`,
              columnCount: 1,
              columnGap: "4vw",
              columnFill: "auto",
            }}
          >
            {lines.slice(shown.from, shown.to).map((line, i) => (
              <p
                key={shown.from + i}
                dir="auto"
                className="mb-[0.8em] break-words text-start"
                style={{ orphans: 2, widows: 2 }}
              >
                {line}
              </p>
            ))}
          </div>
        )}
        <p className="flex w-full max-w-[86vw] shrink-0 justify-between gap-[3vw] pt-[2.2vh] text-[clamp(12px,1.75vh,20px)] opacity-60">
          <span dir="auto" className="truncate">
            {chapter ? label(chapter, index) : title}
          </span>
          <span className="shrink-0 tabular-nums">{content ? `${share()}%` : ""}</span>
        </p>
      </div>
      {toast && !menu && (
        <p
          role="status"
          className="absolute bottom-[9vh] left-1/2 max-w-[80vw] -translate-x-1/2 truncate rounded-full bg-black/85 px-[clamp(18px,1.6vw,32px)] py-[clamp(9px,1.2vh,16px)] text-[clamp(14px,2vh,24px)] font-semibold text-white [[data-bp-studio]_&]:font-medium"
        >
          {toast}
        </p>
      )}
      {menu && (
        <BpBookMenu
          title={title}
          chapters={chapters}
          index={index}
          share={content ? share() : 0}
          failed={failed}
          prefs={prefs}
          label={label}
          onPrefs={change}
          onRetry={() => {
            setMenu(false);
            setAttempt((n) => n + 1);
          }}
          onChapter={openChapter}
          onHide={hide}
          onClose={() => close.current()}
        />
      )}
    </div>
  );
}

function BookPicture({ src, headers }: { src: string; headers?: Record<string, string> }) {
  const t = useBpT();
  const shown = useProxiedImageSrc(src, { originalSize: true, headers });
  const [bad, setBad] = useState(false);
  return (
    <span className="flex min-h-0 w-full flex-1 items-center justify-center">
      {bad ? (
        <span className="text-[clamp(14px,2.2vh,26px)] opacity-70">
          {t("This picture did not load.")}
        </span>
      ) : (
        shown && (
          <img
            src={shown}
            alt=""
            onError={() => setBad(true)}
            className="h-full w-full object-contain"
          />
        )
      )}
    </span>
  );
}
