import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen } from "lucide-react";
import type { EBook } from "@/lib/ebook/api";
import { copyNames, nextCopy } from "@/lib/ebook/mixed-library";
import { sourceEBookChapters, sourceEBookDetail, type EBookChapter } from "@/lib/ebook/providers";
import { loadEBookResume } from "@/lib/ebook/reader-state";
import { BpActionRow } from "../bp-action-row";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipRow } from "../bp-library-chips";
import {
  BpPick,
  BpRoom,
  BpRowsLoading,
  bpRootElement,
  BpTextRow,
  focusBpKey,
  HEADING,
  NOTE,
} from "../extensions/bp-room";
import { BpsButton, BpsButtonRow, useBpStudio } from "../studio";
import { bookChapterLabel } from "./bp-book-label";
import { BpBookReader } from "./bp-book-reader";
import { BookCover } from "./bp-book-tile";

/** How many chapters are listed at once. A web novel can have thousands. */
const STEP = 50;

/** A day without a time is the same day everywhere, so it isn't moved to this time zone. */
function dayText(value: string | undefined): string {
  if (!value || Number.isNaN(Date.parse(value))) return "";
  return new Date(value).toLocaleDateString(
    undefined,
    value.length <= 10 || /T00:00:00(\.0+)?Z$/.test(value) ? { timeZone: "UTC" } : undefined,
  );
}

/**
 * One book. It may be in several libraries: the page opens on the copy that is being read,
 * the source can be picked, and when a copy does not open the next one is tried.
 */
export function BpBookPage({
  listed,
  profile,
  returnKey,
  onRead,
  onBack,
}: {
  listed: EBook;
  profile: string;
  returnKey: string;
  onRead: (book: EBook) => void;
  onBack: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const copies = useMemo(() => listed.books ?? [listed], [listed]);
  const names = useMemo(
    () =>
      copyNames(copies).map(({ name, copy }) =>
        copy > 1 ? t("{source}, copy {number}", { source: name, number: copy }) : name,
      ),
    [copies, t],
  );
  // Gutenberg's copies are typed out and checked; the others are often raw scans.
  const [copy, setCopy] = useState<EBook>(
    () =>
      copies
        .map((one) => ({
          one,
          at: loadEBookResume(profile, one.id)?.updatedAt ?? 0,
          clean: one.providerId?.startsWith("gutendex:") ? 1 : 0,
        }))
        .sort((a, b) => b.at - a.at || b.clean - a.clean)[0].one,
  );
  const failedCopies = useRef(new Set<string>());
  const [moved, setMoved] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [about, setAbout] = useState<EBook | null>(null);
  // A catalogue sometimes knows less about its own book than the list did.
  const book: EBook = {
    ...copy,
    title: listed.title,
    authors: listed.authors.length ? listed.authors : (about?.authors ?? copy.authors),
    cover: listed.cover ?? copy.cover ?? about?.cover,
    description: about?.description || copy.description || listed.description,
    year: about?.year ?? copy.year,
  };
  const [chapters, setChapters] = useState<EBookChapter[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [reading, setReading] = useState<{ index: number; fresh?: boolean } | null>(null);
  const [firstShown, setFirstShown] = useState<number | null>(null);
  const root = bpRootElement();

  useEffect(() => {
    let gone = false;
    setAbout(null);
    sourceEBookDetail(copy.id).then(
      (got) => {
        if (!gone && got) setAbout(got);
      },
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [copy]);

  useEffect(() => {
    let gone = false;
    setFailed(false);
    setChapters(null);
    const lost = () => {
      if (gone) return;
      failedCopies.current.add(copy.id);
      const next = nextCopy(copies, failedCopies.current);
      if (!next) return setFailed(true);
      setMoved(names[copies.indexOf(copy)] ?? copy.providerName ?? "");
      setCopy(next);
    };
    sourceEBookChapters(copy.id).then((list) => {
      if (!list.length && copies.length > 1) lost();
      else if (!gone) setChapters(list);
    }, lost);
    return () => {
      gone = true;
    };
    // The names only change with the copies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copy, copies, attempt]);

  // Read again whenever the reader opens or closes.
  const resume = useMemo(() => {
    void reading;
    return loadEBookResume(profile, copy.id);
  }, [profile, copy, reading]);
  const here = resume && chapters ? chapters.findIndex((one) => one.id === resume.chapterId) : -1;
  const total = chapters?.length ?? 0;
  const first = firstShown ?? Math.floor(Math.max(0, here) / STEP) * STEP;
  const read = (index: number, fresh?: boolean) => {
    onRead({ ...book, books: copies });
    setReading({ index, fresh });
  };

  const readLabel = failed ? t("Try again") : here >= 0 ? t("Keep reading") : t("Read");
  const pressRead = () => {
    if (failed) {
      failedCopies.current.clear();
      setMoved(null);
      setAttempt((n) => n + 1);
    } else if (total) read(Math.max(0, here), here < 0);
  };

  const from = t("From {source}", { source: names[copies.indexOf(copy)] ?? "" });

  let rows = 0;
  return (
    <>
      <BpRoom
        title={book.title}
        note={[
          book.authors.join(", "),
          book.year,
          total > 0 && t("{count} chapters", { count: total }),
        ]
          .filter(Boolean)
          .join(" · ")}
        status={
          failed
            ? copies.length > 1
              ? t("None of the copies opened. Try again in a moment.")
              : t("This book did not open. Try again in a moment.")
            : !chapters
              ? studio
                ? null
                : t("Loading…")
              : total
                ? null
                : t("There are no chapters to read here.")
        }
        hidden={!!reading}
        returnKey={returnKey}
        onBack={onBack}
      >
        <div className="flex items-start gap-[clamp(18px,2vw,40px)]">
          <div className="w-[clamp(140px,15vw,300px)] shrink-0 overflow-hidden rounded-[var(--bp-r-md)]">
            <BookCover src={book.cover} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-[clamp(8px,1.1vh,15px)]">
            <div data-bp-rail-row={rows++}>
              {studio ? (
                <BpsButtonRow wrap className="mb-[clamp(6px,1vh,12px)]">
                  <BpsButton
                    tone="primary"
                    icon={<BookOpen size={20} strokeWidth={2.1} />}
                    autofocus
                    disabled={!failed && !total}
                    restoreKey="book-page:read"
                    onSelect={pressRead}
                  >
                    {readLabel}
                  </BpsButton>
                  {here >= 0 && (
                    <BpsButton restoreKey="book-page:start" onSelect={() => read(0, true)}>
                      {t("Start from the beginning")}
                    </BpsButton>
                  )}
                  {copies.length > 1 && (
                    <BpsButton restoreKey="book-page:source" onSelect={() => setPicking(true)}>
                      {from}
                    </BpsButton>
                  )}
                </BpsButtonRow>
              ) : (
                <BpChipRow>
                  <BpChip
                    label={readLabel}
                    selected
                    autofocus
                    disabled={!failed && !total}
                    restoreKey="book-page:read"
                    onSelect={pressRead}
                  />
                  {here >= 0 && (
                    <BpChip
                      label={t("Start from the beginning")}
                      restoreKey="book-page:start"
                      onSelect={() => read(0, true)}
                    />
                  )}
                  {copies.length > 1 && (
                    <BpChip
                      label={from}
                      restoreKey="book-page:source"
                      onSelect={() => setPicking(true)}
                    />
                  )}
                </BpChipRow>
              )}
            </div>
            {moved && !failed && (
              <p role="status" className={NOTE}>
                {t("{source} couldn't open this book, so this is another copy.", {
                  source: moved,
                })}
              </p>
            )}
            {here >= 0 && chapters && (
              <p className={NOTE}>
                {t("You stopped at {chapter}.", {
                  chapter: bookChapterLabel(chapters[here], here, t).replace(/[.\s]+$/, ""),
                })}
              </p>
            )}
            {copies.length < 2 && copy.providerName && <p className={NOTE}>{from}</p>}
            {book.description && (
              <BpTextRow index={rows++} restoreKey="book-page:about" clamp="line-clamp-[8]">
                {book.description}
              </BpTextRow>
            )}
            {studio && !chapters && !failed && <BpRowsLoading />}
            {total > 0 && <h2 className={HEADING}>{t("Chapters")}</h2>}
            {total > STEP && (
              <div data-bp-rail-row={rows++}>
                <BpChipRow>
                  {Array.from({ length: Math.ceil(total / STEP) }, (_, i) => i * STEP).map((at) => (
                    <BpChip
                      key={at}
                      label={`${at + 1}–${Math.min(total, at + STEP)}`}
                      selected={at === first}
                      restoreKey={`book-page:from:${at}`}
                      onSelect={() => setFirstShown(at)}
                    />
                  ))}
                </BpChipRow>
              </div>
            )}
            {chapters?.slice(first, first + STEP).map((chapter, i) => (
              <BpActionRow
                index={rows++}
                key={chapter.id}
                restoreKey={`book-chapter:${chapter.id}`}
                name={bookChapterLabel(chapter, first + i, t)}
                note={[
                  chapter.volumeTitle ||
                    (chapter.volume && t("Volume {volume}", { volume: chapter.volume })),
                  dayText(chapter.publishAt),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                action={first + i === here ? t("Keep reading") : t("Read")}
                onPress={() => read(first + i, first + i !== here)}
              />
            ))}
          </div>
        </div>
      </BpRoom>
      {picking &&
        root &&
        createPortal(
          <BpPick
            title={t("Read this book from")}
            options={copies.map((one, i) => ({ value: one.id, label: names[i] }))}
            value={copy.id}
            onPick={(id) => {
              const next = copies.find((one) => one.id === id);
              if (!next) return;
              failedCopies.current.clear();
              setMoved(null);
              setFirstShown(null);
              if (next === copy) setAttempt((n) => n + 1);
              else setCopy(next);
            }}
            onClose={() => {
              setPicking(false);
              requestAnimationFrame(() => focusBpKey("book-page:source"));
            }}
          />,
          root,
        )}
      {reading &&
        chapters &&
        root &&
        createPortal(
          <BpBookReader
            bookId={copy.id}
            title={book.title}
            profile={profile}
            chapters={chapters}
            start={reading}
            onClose={() => {
              setReading(null);
              setFirstShown(null);
              requestAnimationFrame(() => focusBpKey("book-page:read"));
            }}
          />,
          root,
        )}
    </>
  );
}
