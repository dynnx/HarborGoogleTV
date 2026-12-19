import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { EBook } from "@/lib/ebook/api";
import { useProfiles } from "@/lib/profiles";
import { BpActionRow } from "../bp-action-row";
import { BpGrid } from "../bp-grid";
import { useBpT } from "../bp-i18n";
import { BpChip } from "../bp-library-chips";
import { BP_ROW_TITLE } from "../bp-row-header";
import { BP_STUDIO_GAP, BpCoversLoading, BpRoom, NOTE } from "../extensions/bp-room";
import { BpOnboardField } from "../onboarding/bp-onboard-field";
import { BpsButton, BpsEmptyState, useBpStudio } from "../studio";
import { BpBookPage } from "./bp-book-page";
import { BpBookSources } from "./bp-book-sources";
import { BookRow, BookTile } from "./bp-book-tile";
import { recentBooks, rememberBook, useOpenBooksLocked } from "./bp-books-state";
import { useBookFeeds, useMixedBooks } from "./use-mixed-books";

/** This close to the end of the grid the next books are asked for. */
const AHEAD = 16;
const COLUMNS = "repeat(auto-fill, minmax(clamp(130px, 10.6vw, 212px), 1fr))";

/** Every library as one: what was read last, what is popular, and everything else. */
export function BpBooks() {
  const { activeProfile, activeId } = useProfiles();
  const t = useBpT();
  const studio = useBpStudio();
  const profile = activeId ?? "default";
  const locked = useOpenBooksLocked();
  const feeds = useBookFeeds(locked);
  const [typed, setTyped] = useState("");
  const query = typed.trim();
  const { state, more, retry } = useMixedBooks(feeds, query);
  const [open, setOpen] = useState<{ book: EBook; key: string } | null>(null);
  const [managing, setManaging] = useState(false);
  const [recent, setRecent] = useState(() => recentBooks(profile));

  const kept = useMemo(() => {
    const ids = new Set(feeds?.map((feed) => feed.id));
    return recent.filter((book) => ids.has(book.providerId ?? ""));
  }, [recent, feeds]);

  if (activeProfile?.kid) return null;
  if (feeds && !feeds.length && !managing) return <BpBookSources />;

  const { popular, books, failed, loading, done } = state;
  const none = !popular.length && !books.length;
  const show = (book: EBook, key: string) => setOpen({ book, key });

  let rows = 0;
  return (
    <>
      <BpRoom title={t("Books")} hidden={!!open || managing}>
        <div
          data-bp-rail-row={rows++}
          className="mb-[clamp(8px,1.4vh,16px)] flex items-end gap-[clamp(9px,0.9vw,16px)] [&>:first-child]:min-w-0 [&>:first-child]:flex-1"
        >
          <BpOnboardField
            label={t("Search all books")}
            value={typed}
            placeholder={t("Title or author")}
            onChange={setTyped}
          />
          {studio ? (
            <BpsButton restoreKey="books:sources" onSelect={() => setManaging(true)}>
              {t("Sources")}
            </BpsButton>
          ) : (
            <BpChip
              label={t("Sources")}
              restoreKey="books:sources"
              onSelect={() => setManaging(true)}
            />
          )}
        </div>
        {!query && kept.length > 0 && (
          <BookRow index={rows++} title={t("Continue reading")}>
            {kept.map((book) => (
              <BookTile key={book.id} book={book} profile={profile} row="recent" onOpen={show} />
            ))}
          </BookRow>
        )}
        {popular.length > 0 && (
          <BookRow index={rows++} title={t("Popular eBooks")}>
            {popular.map((book) => (
              <BookTile key={book.id} book={book} profile={profile} row="popular" onOpen={show} />
            ))}
          </BookRow>
        )}
        {books.length > 0 && (
          <section data-bp-rail-row={rows++}>
            {!query && <h2 className={BP_ROW_TITLE}>{t("Browse eBooks")}</h2>}
            <BpGrid columns={COLUMNS} gap={studio ? BP_STUDIO_GAP : undefined}>
              {books.map((book, i) => (
                <BookTile
                  key={book.id}
                  book={book}
                  profile={profile}
                  row="book"
                  fluid
                  onFocus={() => {
                    if (!done && !loading && i >= books.length - AHEAD) more();
                  }}
                  onOpen={show}
                />
              ))}
            </BpGrid>
          </section>
        )}
        {none && loading ? (
          studio ? (
            <BpCoversLoading columns={COLUMNS} />
          ) : (
            <p role="status" className={NOTE}>
              {t("Loading…")}
            </p>
          )
        ) : none && failed.length > 0 ? (
          <Trouble index={rows} name={t("Couldn't load books")} onRetry={retry} />
        ) : none ? (
          <Nothing />
        ) : loading ? (
          <p role="status" className={NOTE}>
            {t("Loading…")}
          </p>
        ) : (
          failed.length > 0 && (
            <Trouble
              index={-1}
              name={t("{source} isn't answering right now.", { source: failed.join(", ") })}
              onRetry={retry}
            />
          )
        )}
      </BpRoom>
      {open && (
        <BpBookPage
          key={open.book.id}
          listed={open.book}
          profile={profile}
          returnKey={open.key}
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

function Nothing() {
  const t = useBpT();
  const studio = useBpStudio();
  const title = t("No matches");
  const note = t("Try fewer words, or the author's name.");
  if (studio)
    return (
      <BpsEmptyState
        icon={<Search size={28} strokeWidth={1.8} />}
        title={title}
        description={note}
      />
    );
  return (
    <p role="status" className={NOTE}>
      {title}. {note}
    </p>
  );
}

function Trouble({ index, name, onRetry }: { index: number; name: string; onRetry: () => void }) {
  const t = useBpT();
  return (
    <BpActionRow
      index={index}
      restoreKey="books:again"
      name={name}
      note=""
      action={t("Try again")}
      onPress={onRetry}
    />
  );
}
