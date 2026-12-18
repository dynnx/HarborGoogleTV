import { useState, type CSSProperties } from "react";
import type { Meta } from "@/lib/cinemeta";
import type { TmdbDetail } from "@/lib/providers/tmdb/tmdb-details";
import type { MediaServerConnection } from "@/lib/media-server/types";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { MetaAwardsCorner } from "@/components/meta-awards-corner";
import { MovieReleaseCountdowns } from "@/views/detail/movie-release-countdowns";
import { bpBoxCss, bpBoxPx, bpCardArt, type BpArtBox } from "../bp-art";
import { BpArt } from "../bp-art-img";
import { BpDetailActions } from "../bp-detail-actions";
import { useBpT } from "../bp-i18n";
import { BpScoreChips } from "../bp-score-chips";
import { bpFacts } from "../bp-spotlight";
import type { BpCardBadge } from "../use-bp-card-badges";
import type { BpDetailAction } from "../use-bp-detail-actions";
import { BpHeroMarks, BpTmdbKeyNote } from "./bp-hero-notes";
import { BpSynopsis, type BpSynopsisState } from "./bp-synopsis";

const POSTER: BpArtBox = { min: 136, vw: 14.5, max: 260 };
const COLUMN = { "--bpd-text": "min(58vw, 900px)" } as CSSProperties;

function Poster({ url }: { url: string | undefined }) {
  const src = useProxiedImageSrc(bpCardArt(url, bpBoxPx(POSTER)));
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return null;
  return (
    <div
      aria-hidden
      className="relative shrink-0 overflow-hidden rounded-[8px] bg-elevated ring-1 ring-ink/10"
      style={{ width: bpBoxCss(POSTER), aspectRatio: "2 / 3" }}
    >
      <BpArt src={src} onError={() => setFailed(src)} className="object-cover" />
    </div>
  );
}

/** The top of a title page: the poster, and everything about the title beside it. */
export function BpStudioHero({
  meta,
  detail,
  logo,
  badges,
  imdbId,
  inLibrary,
  homeServers,
  actions,
  trailing,
  playLabel,
  onPlay,
  progress,
  overview,
  synopsis,
  showKeyNote,
}: {
  meta: Meta;
  detail: TmdbDetail | null;
  logo?: string;
  badges: readonly BpCardBadge[];
  imdbId: string | null;
  inLibrary: boolean;
  homeServers: readonly MediaServerConnection[];
  actions: BpDetailAction[];
  trailing?: BpDetailAction;
  playLabel: string;
  onPlay: () => void;
  progress: number;
  overview: string;
  synopsis: BpSynopsisState;
  showKeyNote: boolean;
}) {
  const t = useBpT();
  const [badLogo, setBadLogo] = useState<string | null>(null);
  const anime = meta.type === "anime" || meta.id.startsWith("kitsu:") || meta.id.startsWith("mal:");
  const kind = anime ? t("Anime") : meta.type === "movie" ? t("Movie") : t("Series");
  const facts = [kind, ...bpFacts(meta, detail)].join(" · ");
  const hasMarks =
    badges.length > 0 || inLibrary || homeServers.length > 0 || !!meta.addonOrigin?.name;

  return (
    <div className="relative flex min-h-[clamp(400px,62vh,820px)] items-end gap-[clamp(22px,2.4vw,48px)] px-[var(--bp-gutter)] pb-[clamp(8px,1.2vh,20px)] [animation:bp-rise_var(--bp-dur-slow)_var(--bp-ease)_both] motion-reduce:[animation:none]">
      <Poster url={meta.poster ?? detail?.poster} />

      <div style={COLUMN} className="flex min-w-0 flex-1 flex-col">
        {logo && badLogo !== logo ? (
          <img
            src={logo}
            alt={meta.name}
            onError={() => setBadLogo(logo)}
            className="max-h-[clamp(72px,14vh,160px)] w-auto max-w-[min(38vw,520px)] self-start object-contain object-left-bottom rtl:object-right-bottom"
          />
        ) : (
          <h1 className="line-clamp-2 max-w-[var(--bpd-text)] text-[clamp(34px,5.8vh,64px)] font-semibold leading-[1.1] tracking-[-0.02em] text-ink">
            {meta.name}
          </h1>
        )}

        <p className="mt-[clamp(10px,1.6vh,20px)] line-clamp-1 max-w-[var(--bpd-text)] text-[clamp(14.5px,2.05vh,22px)] font-medium text-ink-muted">
          {facts}
        </p>

        {hasMarks && (
          <div className="mt-[clamp(8px,1.3vh,16px)] flex flex-wrap items-center gap-[8px] text-[clamp(13px,1.85vh,20px)] font-medium">
            <BpScoreChips badges={badges} pill />
            <BpHeroMarks meta={meta} inLibrary={inLibrary} homeServers={homeServers} />
          </div>
        )}

        <MovieReleaseCountdowns detail={detail} />

        <div className="mt-[clamp(14px,2.2vh,28px)]">
          <BpDetailActions
            playLabel={playLabel}
            onPlay={onPlay}
            actions={actions}
            progress={progress}
            trailing={trailing}
          />
        </div>

        <div className="flex items-end">
          <div className="flex min-w-0 flex-1 flex-col">
            {detail?.tagline && (
              <p className="mt-[clamp(4px,0.8vh,12px)] max-w-[var(--bpd-text)] text-[clamp(14px,1.95vh,21px)] font-medium leading-snug text-ink">
                {detail.tagline}
              </p>
            )}
            <BpSynopsis text={overview} state={synopsis} />
            {showKeyNote && <BpTmdbKeyNote />}
          </div>
          {/* The corner is made to float over a page. Here it stands beside the text instead. */}
          <div className="pointer-events-none max-w-[min(26vw,360px)] shrink-0 [&>div:not(:empty)]:ps-[clamp(20px,2.4vw,44px)] [&>div]:static [&>div]:max-w-none">
            <MetaAwardsCorner meta={meta} imdbId={imdbId} />
          </div>
        </div>
      </div>
    </div>
  );
}
