import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Search } from "lucide-react";
import type { EBook } from "@/lib/ebook/api";
import { subscribeEBookExtensions } from "@/lib/ebook/extensions";
import {
  listEBookProviders,
  loadSourceEBookCatalogPage,
  loadSourceEBookPage,
  sourceEBookChapters,
  sourceEBookDetail,
  type EBookChapter,
  type EBookCursor,
  type EBookProvider,
} from "@/lib/ebook/providers";
import { loadEBookResume } from "@/lib/ebook/reader-state";
import { subscribeEBookSources } from "@/lib/ebook/sources";
import { useProfiles } from "@/lib/profiles";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { SFX } from "@/lib/sfx";
import { BpActionRow } from "../bp-action-row";
import { BpArt } from "../bp-art-img";
import { BpGrid } from "../bp-grid";
import { useBpT } from "../bp-i18n";
import { BpChip, BpChipDivider, BpChipRow } from "../bp-library-chips";
import {
  BP_STUDIO_GAP,
  BpCoversLoading,
  BpField,
  BpRoom,
  BpRowsLoading,
  bpRootElement,
  BpTextRow,
  focusBpKey,
  HEADING,
  NOTE,
} from "../extensions/bp-room";
import { BpsButton, BpsButtonRow, BpsEmptyState, BpsPosterCard, useBpStudio } from "../studio";
import { bookChapterLabel } from "./bp-book-label";
import { BpBookReader } from "./bp-book-reader";
import { BpBookSources } from "./bp-book-sources";
import { recentBooks, rememberBook } from "./bp-books-state";

const AHEAD = 12;
/** How many chapters are listed at once. A web novel can have thousands. */
const STEP = 50;
const COLUMNS = "repeat(auto-fill, minmax(clamp(130px, 10.6vw, 212px), 1fr))";
const RECENT = "recent";

const providerOf = (book: EBook): string | undefined => {
  const name = /^source:([^:]+):/.exec(book.id)?.[1];
  try {
    return name && decodeURIComponent(name);
  } catch {
    return name;
  }
};

/** A day without a time is the same day everywhere, so it isn't moved to this time zone. */
function dayText(value: string | undefined): string {
  if (!value || Number.isNaN(Date.parse(value))) return "";
  return new Date(value).toLocaleDateString(
    undefined,
    value.length <= 10 || /T00:00:00(\.0+)?Z$/.test(value) ? { timeZone: "UTC" } : undefined,
  );
}

export function BpBooks() {
  const { activeProfile, activeId } = useProfiles();
  const t = useBpT();
  const studio = useBpStudio();
  const profile = activeId ?? "default";
  const [providers, setProviders] = useState<EBookProvider[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<EBook | null>(null);
  const [managing, setManaging] = useState(false);
  const [recent, setRecent] = useState(() => recentBooks(profile));
  const known = useRef<string | null>(null);

  useEffect(() => {
    let gone = false;
    const look = () =>
      void listEBookProviders()
        .catch(() => [])
        .then((list) => {
          if (!gone) setProviders(list);
        });
    look();
    const offSources = subscribeEBookSources(look);
    const offExtensions = subscribeEBookExtensions(() => {
      // Reading the list loads the extensions once more, so only a real change counts.
      void import("@/lib/ebook/extensions").then((m) => {
        const now = m
          .installedEBookPlugins()
          .map((plugin) => `${plugin.id}:${plugin.enabled}`)
          .join();
        if (now !== known.current) {
          known.current = now;
          look();
        }
      });
    });
    return () => {
      gone = true;
      offSources();
      offExtensions();
    };
  }, []);

  const kept = useMemo(() => {
    const ids = new Set(providers?.map((one) => one.id));
    return recent.filter((book) => ids.has(providerOf(book) ?? ""));
  }, [recent, providers]);

  if (activeProfile?.kid) return null;
  if (providers && !providers.length) return <BpBookSources />;

  // Asking every source at once is slow on a TV, so it is there to pick but never first.
  const real = providers?.filter((one) => one.id !== "all") ?? [];
  const at =
    picked && (picked === RECENT || providers?.some((one) => one.id === picked))
      ? picked
      : kept.length
        ? RECENT
        : real[0]?.id;
  const source = providers?.find((one) => one.id === at);

  let rows = 0;
  return (
    <>
      <BpRoom
        title={t("Books")}
        status={providers === null && !studio ? t("Loading…") : null}
        hidden={!!open || managing}
      >
        <div data-bp-rail-row={rows++}>
          <BpChipRow>
            <BpChip
              label={t("Sources")}
              autofocus
              restoreKey="books:sources"
              onSelect={() => setManaging(true)}
            />
            {providers && <BpChipDivider />}
            {kept.length > 0 && (
              <BpChip
                label={t("Keep reading")}
                selected={at === RECENT}
                restoreKey="books:recent"
                onSelect={() => setPicked(RECENT)}
              />
            )}
            {[...real, ...(providers?.filter((one) => one.id === "all") ?? [])].map((one) => (
              <BpChip
                key={one.id}
                label={one.id === "all" ? t("All sources") : one.name}
                selected={one.id === at}
                restoreKey={`books:${one.id}`}
                onSelect={() => setPicked(one.id)}
              />
            ))}
          </BpChipRow>
        </div>
        {studio && providers === null && <BpCoversLoading columns={COLUMNS} />}
        {at === RECENT && (
          <BpGrid columns={COLUMNS} gap={studio ? BP_STUDIO_GAP : undefined}>
            {kept.map((book) => (
              <BookTile key={book.id} book={book} profile={profile} onOpen={setOpen} />
            ))}
          </BpGrid>
        )}
        {source && (
          <>
            <BpField
              index={rows++}
              label={t("Search {name}", {
                name: source.id === "all" ? t("All sources") : source.name,
              })}
              value={query}
              placeholder={t("Title or author")}
              onChange={setQuery}
            />
            <Shelf
              key={`${source.id}\n${query.trim()}`}
              providerId={source.id}
              query={query.trim()}
              profile={profile}
              onOpen={setOpen}
            />
          </>
        )}
      </BpRoom>
      {open && (
        <BookPage
          key={open.id}
          listed={open}
          profile={profile}
          onRead={(book) => {
            rememberBook(profile, book);
            setRecent(recentBooks(profile));
          }}
          onBack={() => setOpen(null)}
        />
      )}
      {managing && <BpBookSources returnKey="books:sources" onBack={() => setManaging(false)} />}
    </>
  );
}

function Shelf({
  providerId,
  query,
  profile,
  onOpen,
}: {
  providerId: string;
  query: string;
  profile: string;
  onOpen: (book: EBook) => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const [books, setBooks] = useState<EBook[]>([]);
  const [more, setMore] = useState(true);
  const [waiting, setWaiting] = useState(true);
  const cursor = useRef<EBookCursor>({});
  const loading = useRef(false);
  const gone = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    setWaiting(true);
    const page = await (
      query
        ? loadSourceEBookPage(query, providerId, cursor.current)
        : loadSourceEBookCatalogPage(providerId, cursor.current)
    ).catch(() => null);
    loading.current = false;
    if (gone.current) return;
    if (page) cursor.current = page.cursor;
    setBooks((list) => {
      const known = new Set(list.map((book) => book.id));
      return [...list, ...(page?.items ?? []).filter((book) => !known.has(book.id))];
    });
    setMore(!!page?.hasMore);
    setWaiting(false);
  }, [providerId, query]);

  useEffect(() => {
    gone.current = false;
    const timer = window.setTimeout(() => void load(), query ? 500 : 0);
    return () => {
      gone.current = true;
      window.clearTimeout(timer);
    };
  }, [load, query]);

  return (
    <>
      {books.length > 0 && (
        <BpGrid columns={COLUMNS} gap={studio ? BP_STUDIO_GAP : undefined}>
          {books.map((book, i) => (
            <BookTile
              key={book.id}
              book={book}
              profile={profile}
              onFocus={() => {
                if (more && i >= books.length - AHEAD) void load();
              }}
              onOpen={onOpen}
            />
          ))}
        </BpGrid>
      )}
      {studio && !books.length ? (
        waiting ? (
          <BpCoversLoading columns={COLUMNS} />
        ) : query ? (
          <BpsEmptyState
            icon={<Search size={28} strokeWidth={1.8} />}
            title={t("Nothing matches that search.")}
          />
        ) : (
          <BpsEmptyState
            icon={<BookOpen size={28} strokeWidth={1.8} />}
            title={t("Nothing came back from this source.")}
            description={t("It may be turned off or out of reach right now.")}
            action={
              <BpsButton tone="primary" restoreKey="books:again" onSelect={() => void load()}>
                {t("Try again")}
              </BpsButton>
            }
          />
        )
      ) : !books.length && !waiting && !query ? (
        <BpActionRow
          index={-1}
          restoreKey="books:again"
          name={t("Nothing came back from this source.")}
          note={t("It may be turned off or out of reach right now.")}
          action={t("Try again")}
          onPress={() => void load()}
        />
      ) : (
        <p role="status" className={NOTE}>
          {waiting ? t("Loading…") : books.length ? "" : t("Nothing matches that search.")}
        </p>
      )}
    </>
  );
}

function Cover({ src }: { src: string | undefined }) {
  const shown = useProxiedImageSrc(src);
  return (
    <span className="relative grid aspect-[2/3] w-full shrink-0 place-items-center overflow-hidden bg-[var(--bp-panel-2)] text-ink-subtle">
      <BookOpen size={40} strokeWidth={1.6} />
      {shown && <BpArt src={shown} className="object-cover" />}
    </span>
  );
}

type TileProps = {
  book: EBook;
  profile: string;
  onFocus?: () => void;
  onOpen: (book: EBook) => void;
};

function BookTile(props: TileProps) {
  const studio = useBpStudio();
  if (!studio) return <ClassicTile {...props} />;
  const { book, profile, onFocus, onOpen } = props;
  const done = loadEBookResume(profile, book.id)?.bookProgress;
  return (
    <BpsPosterCard
      fluid
      title={book.title}
      subtitle={book.authors.join(", ") || book.providerName}
      image={book.cover}
      progress={done ? done / 100 : undefined}
      restoreKey={`book:${book.id}`}
      onFocus={onFocus}
      onSelect={() => onOpen(book)}
    />
  );
}

function ClassicTile({ book, profile, onFocus, onOpen }: TileProps) {
  const done = loadEBookResume(profile, book.id)?.bookProgress;
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-restore-key={`book:${book.id}`}
      onFocus={onFocus}
      onClick={() => {
        SFX.click();
        onOpen(book);
      }}
      className="group flex min-w-0 flex-col overflow-hidden rounded-[var(--bp-r-sm)] bg-[var(--bp-panel)] text-start"
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 380px" }}
    >
      <span className="relative block w-full">
        <Cover src={book.cover} />
        {done != null && done > 0 && (
          <span className="absolute inset-x-0 bottom-0 block h-[5px] bg-black/60">
            <span
              className="block h-full bg-[var(--bp-touch)]"
              style={{ width: `${Math.min(100, done)}%` }}
            />
          </span>
        )}
      </span>
      <span className="flex flex-col gap-[2px] px-[clamp(10px,0.8vw,16px)] py-[clamp(7px,1vh,12px)]">
        <span
          dir="auto"
          className="line-clamp-2 min-h-[2.5em] text-[clamp(13px,1.75vh,20px)] font-semibold leading-[1.25] text-ink"
        >
          {book.title}
        </span>
        <span
          dir="auto"
          className="min-h-[1.4em] truncate text-[clamp(11.5px,1.5vh,17px)] text-ink-subtle group-data-[bp-focus=true]:text-ink"
        >
          {book.authors.join(", ") || book.providerName}
        </span>
      </span>
    </button>
  );
}

function BookPage({
  listed,
  profile,
  onRead,
  onBack,
}: {
  listed: EBook;
  profile: string;
  onRead: (book: EBook) => void;
  onBack: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const [book, setBook] = useState(listed);
  const [chapters, setChapters] = useState<EBookChapter[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [reading, setReading] = useState<{ index: number; fresh?: boolean } | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const root = bpRootElement();

  useEffect(() => {
    let gone = false;
    sourceEBookDetail(listed.id).then(
      (got) => {
        if (!gone && got) setBook({ ...got, cover: got.cover ?? listed.cover });
      },
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [listed]);

  useEffect(() => {
    let gone = false;
    setFailed(false);
    sourceEBookChapters(listed.id).then(
      (list) => !gone && setChapters(list),
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [listed, attempt]);

  // Read again whenever the reader opens or closes.
  const resume = useMemo(() => {
    void reading;
    return loadEBookResume(profile, listed.id);
  }, [profile, listed, reading]);
  const here = resume && chapters ? chapters.findIndex((one) => one.id === resume.chapterId) : -1;
  const total = chapters?.length ?? 0;
  const first = from ?? Math.floor(Math.max(0, here) / STEP) * STEP;
  const read = (index: number, fresh?: boolean) => {
    onRead(book);
    setReading({ index, fresh });
  };

  const readLabel = failed ? t("Try again") : here >= 0 ? t("Keep reading") : t("Read");
  const pressRead = () => {
    if (failed) setAttempt((n) => n + 1);
    else if (total) read(Math.max(0, here), here < 0);
  };

  let rows = 0;
  return (
    <>
      <BpRoom
        title={book.title}
        note={[
          book.authors.join(", "),
          book.year,
          book.providerName,
          total > 0 && t("{count} chapters", { count: total }),
        ]
          .filter(Boolean)
          .join(" · ")}
        status={
          failed
            ? t("The chapters did not load.")
            : !chapters
              ? studio
                ? null
                : t("Loading…")
              : total
                ? null
                : t("There are no chapters to read here.")
        }
        hidden={!!reading}
        returnKey={`book:${listed.id}`}
        onBack={onBack}
      >
        <div className="flex items-start gap-[clamp(18px,2vw,40px)]">
          <div className="w-[clamp(140px,15vw,300px)] shrink-0 overflow-hidden rounded-[var(--bp-r-md)]">
            <Cover src={book.cover} />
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
                </BpChipRow>
              )}
            </div>
            {here >= 0 && chapters && (
              <p className={NOTE}>
                {t("You stopped at {chapter}.", {
                  chapter: bookChapterLabel(chapters[here], here, t),
                })}
              </p>
            )}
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
                      onSelect={() => setFrom(at)}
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
      {reading &&
        chapters &&
        root &&
        createPortal(
          <BpBookReader
            bookId={listed.id}
            title={book.title}
            profile={profile}
            chapters={chapters}
            start={reading}
            onClose={() => {
              setReading(null);
              setFrom(null);
              requestAnimationFrame(() => focusBpKey("book-page:read"));
            }}
          />,
          root,
        )}
    </>
  );
}
