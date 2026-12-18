import { memo, useState, type ReactNode } from "react";
import { BookOpen } from "lucide-react";
import type { MangaListing } from "@/lib/manga/directory";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { SFX } from "@/lib/sfx";
import { BP_TILE_BOX, bpBoxCss } from "../bp-art";
import { BpArt } from "../bp-art-img";
import { BP_ROW_TITLE } from "../bp-row-header";
import { BpsPosterCard, useBpStudio } from "../studio";
import { focusBpManga } from "./use-bp-manga";

type MangaCardProps = {
  listing: MangaListing;
  /** Names the row in the restore key: one title can sit in several. */
  row: string;
  caption?: string;
  /** 0 to 1, drawn as a bar along the bottom. */
  progress?: number;
  fluid?: boolean;
  autofocus?: boolean;
  onOpen: (listing: MangaListing) => void;
};

export const BpMangaCard = memo(function BpMangaCard(props: MangaCardProps) {
  const studio = useBpStudio();
  if (!studio) return <ClassicCard {...props} />;
  const { listing, row, caption, progress, fluid, autofocus, onOpen } = props;
  return (
    <BpsPosterCard
      title={listing.title}
      subtitle={caption}
      image={listing.cover}
      progress={progress == null ? undefined : Math.max(0.03, progress)}
      fluid={fluid}
      autofocus={autofocus}
      restoreKey={`${row}:${listing.key}`}
      onFocus={() => focusBpManga(listing)}
      onSelect={() => onOpen(listing)}
    />
  );
});

function ClassicCard({
  listing,
  row,
  caption,
  progress,
  fluid,
  autofocus,
  onOpen,
}: MangaCardProps) {
  const src = useProxiedImageSrc(listing.cover);
  const [loaded, setLoaded] = useState(false);
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="poster"
      data-bp-autofocus={autofocus ? "true" : undefined}
      data-bp-restore-key={`${row}:${listing.key}`}
      onFocus={() => focusBpManga(listing)}
      onClick={() => {
        SFX.click();
        onOpen(listing);
      }}
      aria-label={caption ? `${listing.title}, ${caption}` : listing.title}
      className={`group relative overflow-hidden rounded-[var(--bp-r-xs)] bg-[var(--bp-panel)] ${
        fluid ? "w-full" : "shrink-0"
      }`}
      style={{ width: fluid ? undefined : bpBoxCss(BP_TILE_BOX.poster), aspectRatio: "2 / 3" }}
    >
      {src ? (
        <BpArt
          src={src}
          onLoad={() => setLoaded(true)}
          className={`object-cover transition-opacity duration-[var(--bp-dur-slow)] ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-ink-subtle">
          <BookOpen size={26} strokeWidth={1.7} />
        </span>
      )}
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-1/2 transition-opacity duration-[var(--bp-focus-fade)] group-data-[bp-focus=true]:opacity-100 ${
          caption || !listing.cover ? "opacity-100" : "opacity-0"
        }`}
        style={{ background: "var(--bp-scrim-up)" }}
      />
      <span
        className={`pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-[2px] px-2.5 text-start text-[clamp(10.5px,1.4vh,16px)] font-semibold leading-tight text-ink ${
          progress != null ? "pb-3" : "pb-2"
        }`}
      >
        <span
          className={`line-clamp-2 transition-opacity duration-[var(--bp-focus-fade)] group-data-[bp-focus=true]:opacity-100 ${
            listing.cover ? "opacity-0" : "opacity-100"
          }`}
        >
          {listing.title}
        </span>
        {caption && <span className="truncate opacity-80">{caption}</span>}
      </span>
      {progress != null && (
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-[4px] bg-black/60">
          <span
            className="block h-full bg-[var(--bp-touch)]"
            style={{ width: `${Math.max(3, Math.min(100, progress * 100))}%` }}
          />
        </span>
      )}
    </button>
  );
}

export function BpMangaRow({
  index,
  title,
  rowKey,
  children,
}: {
  /** Place among the page's rows, counted from the top. */
  index: number;
  title: string;
  rowKey: string;
  children: ReactNode;
}) {
  return (
    <section
      data-bp-row
      data-bp-rail-row={index}
      data-bp-row-key={rowKey}
      data-bp-row-tab="manga"
      className="relative"
    >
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
