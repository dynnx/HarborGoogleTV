import { Text } from "lucide-react";
import type { Meta } from "@/lib/cinemeta";
import type { LibraryItem } from "@/lib/stremio";
import type { TmdbDetail } from "@/lib/providers/tmdb/tmdb-details";
import { MovieReleaseCountdowns } from "@/views/detail/movie-release-countdowns";
import type { PlayEpisode } from "@/lib/view";
import { MetaAwardsCorner } from "@/components/meta-awards-corner";
import { useSettings } from "@/lib/settings";
import { BpDetailActions } from "../bp-detail-actions";
import { useBpT } from "../bp-i18n";
import { useBpStudio } from "../studio";
import { BpScoreChips } from "../bp-score-chips";
import { bpFacts } from "../bp-spotlight";
import type { BpCardBadge } from "../use-bp-card-badges";
import type { BpDetailAction } from "../use-bp-detail-actions";
import { BpHeroMarks, BpTmdbKeyNote } from "./bp-hero-notes";
import { BpSynopsis, useBpSynopsis } from "./bp-synopsis";
import { BpStudioHero } from "./bp-studio-hero";
import type { MediaServerConnection } from "@/lib/media-server/types";

// Desktop views/detail/pill.tsx: every fact on its own soft dark pill.
const META_PILL =
  "flex items-center rounded-full bg-[var(--color-canvas)]/85 px-[0.85em] py-[0.34em] leading-none";

export function BpDetailHero({
  meta,
  detail,
  heroLogo,
  badges,
  imdbId,
  inLibrary,
  homeServers,
  mark,
  cwEntry,
  actions,
  onPlay,
}: {
  meta: Meta;
  detail: TmdbDetail | null;
  heroLogo?: string;
  badges: readonly BpCardBadge[];
  imdbId: string | null;
  inLibrary: boolean;
  homeServers: readonly MediaServerConnection[];
  mark: { ep?: PlayEpisode; resumed: boolean };
  cwEntry?: LibraryItem | null;
  actions: BpDetailAction[];
  onPlay: () => void;
}) {
  const t = useBpT();
  const { settings } = useSettings();
  const studio = useBpStudio();

  const logo = heroLogo ?? detail?.logo ?? meta.logo;
  const overview = detail?.overview || meta.description || "";
  const synopsis = useBpSynopsis(overview);
  const offset = cwEntry?.state?.timeOffset ?? 0;
  const duration = cwEntry?.state?.duration ?? 0;
  const playLabel =
    mark.resumed && mark.ep
      ? t("Resume S{s}:E{e}", {
          s: mark.ep.imdbSeason ?? mark.ep.season,
          e: mark.ep.imdbEpisode ?? mark.ep.episode,
        })
      : offset > 60000
        ? t("Resume")
        : t("Play");
  const progress = duration > 0 ? offset / duration : 0;
  const trailing: BpDetailAction | undefined = synopsis.canExpand
    ? {
        key: "synopsis",
        label: synopsis.expanded ? t("Show less") : t("Read more"),
        icon: Text,
        active: synopsis.expanded,
        onPress: synopsis.toggle,
      }
    : undefined;

  if (studio) {
    return (
      <BpStudioHero
        meta={meta}
        detail={detail}
        logo={logo}
        badges={badges}
        imdbId={imdbId}
        inLibrary={inLibrary}
        homeServers={homeServers}
        actions={actions}
        trailing={trailing}
        playLabel={playLabel}
        onPlay={onPlay}
        progress={progress}
        overview={overview}
        synopsis={synopsis}
        showKeyNote={!settings.tmdbKey}
      />
    );
  }

  return (
    <div className="relative flex min-h-[clamp(420px,58vh,760px)] flex-col justify-end px-[var(--bp-gutter)] pb-[clamp(16px,2.2vh,38px)] [animation:bp-rise_var(--bp-dur-slow)_var(--bp-ease)_both] motion-reduce:[animation:none]">
      {logo ? (
        <img
          src={logo}
          alt={meta.name}
          data-bp-detail-logo
          className="max-h-[clamp(107px,19vh,190px)] w-auto max-w-[min(34vw,440px)] self-start object-contain drop-shadow-[0_5px_22px_rgba(0,0,0,0.7)]"
        />
      ) : (
        <h1 className="line-clamp-2 max-w-[min(36vw,410px)] font-display text-[clamp(52px,8.1vh,84px)] font-semibold leading-[1.06] tracking-[-0.028em] text-ink">
          {meta.name}
        </h1>
      )}

      {detail?.tagline && (
        <p
          data-bp-detail-tagline
          className="mt-[12px] max-w-[min(36vw,410px)] text-[13.4px] font-medium italic leading-snug text-ink-muted"
        >
          {detail.tagline}
        </p>
      )}

      <div
        data-bp-hero-meta
        className="mt-[clamp(12px,1.8vh,20px)] flex flex-wrap items-center gap-[clamp(6px,0.6vw,10px)] text-[clamp(12.5px,1.75vh,18px)] font-medium text-ink-muted"
      >
        {/* showDetailRatings and every per-provider detail flag are resolved
            inside useBpCardBadges, so an empty set here means the user turned
            them off, not that the hero forgot to ask. */}
        <BpScoreChips badges={badges} />
        {bpFacts(meta, detail).map((f) => (
          <span key={f} className={META_PILL}>
            {f}
          </span>
        ))}
        <BpHeroMarks meta={meta} inLibrary={inLibrary} homeServers={homeServers} />
      </div>

      <MovieReleaseCountdowns detail={detail} />
      <div className="mt-[14px]">
        <BpDetailActions
          playLabel={playLabel}
          onPlay={onPlay}
          actions={actions}
          progress={progress}
          trailing={trailing}
        />
      </div>

      <BpSynopsis text={overview} state={synopsis} />
      {!settings.tmdbKey && <BpTmdbKeyNote />}

      <div
        data-bp-detail-awards
        className="pointer-events-none absolute inset-y-0 start-0 end-[calc(var(--bp-gutter)_-_40px)]"
      >
        <MetaAwardsCorner meta={meta} imdbId={imdbId} />
      </div>
    </div>
  );
}
