import { memo, useEffect, useMemo, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { pushBigPicture } from "@/lib/big-picture";
import type { Meta } from "@/lib/cinemeta";
import { useUiLanguage } from "@/lib/i18n";
import type { MangaListing } from "@/lib/manga/directory";
import type { NewEpisode } from "@/lib/new-episodes";
import { relativeDay } from "@/lib/relative-day";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { bpBoxPx, bpHeroArt } from "./bp-art";
import { BpArt } from "./bp-art-img";
import { forceBpMeta, publishBpMeta, registerBpTarget } from "./bp-focus-meta";
import { useBpT } from "./bp-i18n";
import { restoreKeyOf } from "./bp-restore";
import {
  BP_CARD_LINES,
  BP_CARD_QUIET,
  BP_CARD_TITLE,
  BP_WIDE_BOX,
  BP_WIDE_SIZE,
} from "./bp-mix-cards";
import { BpRowHeader, type BpRowLead } from "./bp-row-header";
import { BpMangaCard } from "./manga/bp-manga-card";
import { useBpArt } from "./use-bp-art";
import { bpOwnRowShown, type BpOwnRow, type BpRead } from "./use-bp-own-rows";
import { publishBpBandArt } from "./use-bp-sections";

/** One of Harbor's own rows under Continue Watching, or nothing while it is empty. Studio only. */
export const BpOwnHomeRow = memo(function BpOwnHomeRow({ row }: { row: BpOwnRow }) {
  const t = useBpT();
  if (!bpOwnRowShown(row)) return null;
  if (row.key === "home-manga")
    return (
      <ReadingRow
        reads={row.reads}
        lead={{
          rowKey: row.key,
          title: row.name ?? t("Continue Reading"),
          action: t("Manga"),
          tab: "manga",
        }}
      />
    );
  const first = row.key === "new-episodes" ? t("New Releases") : t("Coming Up");
  return (
    <Track lead={{ rowKey: row.key, title: row.name ?? first, tab: "shows" }}>
      {row.episodes.map((ep) => (
        <EpisodeCard key={ep.key} ep={ep} row={row.key} />
      ))}
    </Track>
  );
});

function Track({
  lead,
  onFocusCapture,
  children,
}: {
  lead: BpRowLead;
  onFocusCapture?: (event: FocusEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return (
    <section
      data-bp-row
      data-bp-row-key={lead.rowKey}
      data-bp-row-tab={lead.tab}
      aria-label={lead.title}
      onFocusCapture={onFocusCapture}
      className="relative"
    >
      <BpRowHeader title={lead.title} lead={lead} />
      <div
        data-bp-scroll-x
        className="flex gap-[var(--bp-track-gap)] overflow-x-auto px-[var(--bp-gutter)] pt-[clamp(12px,1.5vh,24px)] pb-[60px] -mb-[38px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
    </section>
  );
}

const resume = (listing: MangaListing) =>
  pushBigPicture({ kind: "manga-title", listing, resume: true });

function ReadingRow({ reads, lead }: { reads: BpRead[]; lead: BpRowLead }) {
  useEffect(() => () => publishBpBandArt("reading", null), []);

  // The hero names the title under the ring. The focused film is let go with it, or
  // the quick panel would go on offering actions for a card in another row.
  const onFocus = (event: FocusEvent<HTMLElement>) => {
    const key = restoreKeyOf(event.target as HTMLElement);
    const read = reads.find(({ listing }) => key === `${lead.rowKey}:${listing.key}`);
    publishBpMeta(null);
    if (!read) return;
    publishBpBandArt("reading", {
      key: read.listing.key,
      src: read.listing.cover,
      title: read.listing.title,
      line: read.entry.chapterLabel || undefined,
    });
  };

  return (
    <Track lead={lead} onFocusCapture={onFocus}>
      {reads.map(({ entry, listing }) => (
        <BpMangaCard
          key={listing.key}
          listing={listing}
          row={lead.rowKey}
          caption={entry.chapterLabel}
          progress={entry.totalPages > 0 ? entry.page / entry.totalPages : undefined}
          onOpen={resume}
        />
      ))}
    </Track>
  );
}

function EpisodeCard({ ep, row }: { ep: NewEpisode; row: string }) {
  const t = useBpT();
  const lang = useUiLanguage();
  const boxRef = useRef<HTMLButtonElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const wide = /^tt\d+$/.test(ep.seriesId)
    ? `https://images.metahub.space/background/medium/${ep.seriesId}/img`
    : undefined;
  // An episode that is not out yet often has no still. Its show's wide art stands in,
  // looked up when there is none to hand, and never a poster cut down to fit.
  const art = useBpArt({
    ref: boxRef,
    id: ep.seriesId,
    type: "series",
    shape: "wide",
    pinned: ep.still ?? undefined,
    background: wide,
    targetWidth: bpBoxPx(BP_WIDE_BOX),
  });
  const src = useProxiedImageSrc(art.url);
  const meta = useMemo<Meta>(
    () => ({
      id: ep.seriesId,
      type: "series",
      name: ep.seriesName,
      poster: ep.poster ?? undefined,
      background: bpHeroArt(wide ?? art.url),
    }),
    [ep.seriesId, ep.seriesName, ep.poster, wide, art.url],
  );
  const code = t("Season {season}, Episode {episode}", {
    season: ep.season,
    episode: ep.episode,
  });
  const when = Number.isFinite(ep.released) ? relativeDay(ep.released, lang) : "";

  return (
    <div className="flex min-w-0 shrink-0 flex-col" style={{ width: BP_WIDE_SIZE.width }}>
      <button
        type="button"
        data-bp-focusable
        data-bp-tile="wide"
        data-bp-restore-key={`${row}:${ep.key}`}
        ref={(el) => {
          boxRef.current = el;
          registerBpTarget(el, { meta });
        }}
        onFocus={() => publishBpMeta(meta)}
        onClick={() => {
          forceBpMeta(meta);
          pushBigPicture({
            kind: "detail",
            metaId: `series:${ep.seriesId}`,
            episode: { season: ep.season, episode: ep.episode },
          });
        }}
        aria-label={[ep.seriesName, code, ep.title, when].filter(Boolean).join(", ")}
        className="relative overflow-hidden rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] text-start"
        style={BP_WIDE_SIZE}
      >
        {!loaded && (
          <span className="absolute inset-0 grid place-items-center px-[16px] text-center text-[clamp(14px,2vh,22px)] font-medium leading-tight text-ink-muted">
            <span className="line-clamp-2">{ep.seriesName}</span>
          </span>
        )}
        <BpArt
          src={src}
          onLoad={() => setLoaded(true)}
          onError={art.onError}
          className={`object-cover transition-opacity duration-[var(--bp-dur-slow)] ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      </button>
      <div aria-hidden className={BP_CARD_LINES}>
        <div className={BP_CARD_TITLE}>{ep.seriesName}</div>
        <div className={BP_CARD_QUIET}>{[code, when].filter(Boolean).join(" · ")}</div>
      </div>
    </div>
  );
}
