import type { ReactNode } from "react";
import { BookOpen } from "lucide-react";
import type { EBook } from "@/lib/ebook/api";
import { loadEBookResume } from "@/lib/ebook/reader-state";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { SFX } from "@/lib/sfx";
import { BP_TILE_BOX, bpBoxCss } from "../bp-art";
import { BpArt } from "../bp-art-img";
import { BP_ROW_TITLE } from "../bp-row-header";
import { BpsPosterCard, useBpStudio } from "../studio";

export function BookCover({ src }: { src: string | undefined }) {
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
  /** Names the row in the restore key: one book can sit in several. */
  row: string;
  /** Fills its column in a grid. In a row the width is fixed. */
  fluid?: boolean;
  onFocus?: () => void;
  onOpen: (book: EBook, key: string) => void;
};

export function BookTile(props: TileProps) {
  const studio = useBpStudio();
  if (!studio) return <ClassicTile {...props} />;
  const { book, profile, row, fluid, onFocus, onOpen } = props;
  const done = loadEBookResume(profile, book.id)?.bookProgress;
  const key = `${row}:${book.id}`;
  return (
    <BpsPosterCard
      fluid={fluid}
      title={book.title}
      subtitle={book.authors.join(", ")}
      image={book.cover}
      progress={done ? done / 100 : undefined}
      restoreKey={key}
      onFocus={onFocus}
      onSelect={() => onOpen(book, key)}
    />
  );
}

function ClassicTile({ book, profile, row, fluid, onFocus, onOpen }: TileProps) {
  const done = loadEBookResume(profile, book.id)?.bookProgress;
  const key = `${row}:${book.id}`;
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-restore-key={key}
      onFocus={onFocus}
      onClick={() => {
        SFX.click();
        onOpen(book, key);
      }}
      className={`group flex min-w-0 flex-col overflow-hidden rounded-[var(--bp-r-sm)] bg-[var(--bp-panel)] text-start ${fluid ? "" : "shrink-0"}`}
      style={
        fluid
          ? { contentVisibility: "auto", containIntrinsicSize: "auto 380px" }
          : { width: bpBoxCss(BP_TILE_BOX.poster) }
      }
    >
      <span className="relative block w-full">
        <BookCover src={book.cover} />
        {done != null && done > 0 && (
          <span className="absolute inset-x-0 bottom-0 block h-[5px] bg-black/60">
            <span
              className="block h-full bg-[var(--bp-touch)]"
              style={{ width: `${Math.min(100, done)}%` }}
            />
          </span>
        )}
      </span>
      <span className="flex w-full flex-col gap-[2px] px-[clamp(10px,0.8vw,16px)] py-[clamp(7px,1vh,12px)]">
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
          {book.authors.join(", ")}
        </span>
      </span>
    </button>
  );
}

/** One row of books that scrolls sideways. */
export function BookRow({
  index,
  title,
  children,
}: {
  /** Place among the page's rows, counted from the top. */
  index: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section data-bp-row data-bp-rail-row={index} className="relative">
      <h2 className={`mb-[clamp(4px,0.5vh,10px)] ${BP_ROW_TITLE}`}>{title}</h2>
      <div
        data-bp-scroll-x
        className="-mx-[var(--bp-gutter)] -mb-[38px] flex gap-[var(--bp-track-gap)] overflow-x-auto px-[var(--bp-gutter)] pb-[60px] [[data-bp-studio]_&]:mb-0 [[data-bp-studio]_&]:pb-[12px] pt-[clamp(12px,1.5vh,24px)] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
    </section>
  );
}
