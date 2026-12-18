import type { CSSProperties, ReactNode } from "react";
import {
  ArrowDownToLine,
  Check,
  Download,
  ExternalLink,
  HardDrive,
  History,
  Loader2,
  Share2,
  Users,
} from "lucide-react";
import { Play } from "@/components/icons/play-filled";
import { AddonLogo } from "@/components/addon-logo";
import { LocalVersionBadges } from "@/components/local-version-badges";
import { MediaServerBrand } from "@/components/media-server-brand";
import { MediaServerVersionBadges } from "@/components/media-server-version-badges";
import { DubSubPill, streamDubSub } from "@/components/dub-sub-pill";
import { FlagStack } from "@/components/flag";
import {
  FormatBadge,
  RuleBadges,
  qualityConfidence,
  streamBadges,
  type BadgeKind,
} from "@/components/format-badge";
import { HostMatchChip } from "@/components/host-match-chip";
import { QUALITY_LABEL, qualityKey } from "@/components/player/stream-switcher/quality";
import type { LocalEntry } from "@/lib/local-library";
import type { MediaServerConnection, PlayableCopy } from "@/lib/media-server/types";
import type { MediaServerHealth } from "@/lib/media-server/health";
import { episodeLabel } from "@/lib/local-library/player-src";
import { useSettings } from "@/lib/settings";
import { formatBytes } from "@/lib/together/source-descriptor";
import { SFX } from "@/lib/sfx";
import type { ScoredStream } from "@/lib/streams/types";
import type { PlayEpisode } from "@/lib/view";
import {
  contributorLabel,
  displayTitle,
  formatSize,
  streamSummaryParts,
  torrentFilename,
} from "@/views/play-picker/picker-utils";
import { knownSeeders, knownSize } from "@/views/play-picker/modern/modern-rules";
import { useBpT } from "./bp-i18n";
import { bpsFocus, useBpStudio } from "./studio";

const LIFT = { "--bp-focus-lift-wide": "1.012" } as CSSProperties;

const ROW =
  "group flex w-full gap-[clamp(12px,1.2vw,22px)] rounded-[var(--bp-r-md)] border bg-[var(--bp-panel)] px-[clamp(14px,1.3vw,24px)] py-[clamp(11px,1.4vh,20px)] text-start data-[bp-focus=true]:bg-[var(--bp-panel-2)] data-[bp-focus=true]:shadow-[0_1px_0_0_color-mix(in_oklab,var(--color-ink)_22%,transparent)_inset,0_18px_40px_-16px_rgba(0,0,0,0.9)]";

const SLOT = "flex shrink-0 items-center justify-center bg-[var(--bp-glass)]";

const ACTION = `${SLOT} h-[clamp(44px,5vh,58px)] w-[clamp(44px,5vh,58px)] rounded-full`;

const META = "flex flex-wrap items-center gap-[clamp(5px,0.5vw,10px)]";

const PILL_BASE =
  "flex shrink-0 items-center gap-[clamp(4px,0.4vw,7px)] rounded-full border px-[clamp(9px,0.8vw,15px)] py-[clamp(4px,0.5vh,8px)] text-[clamp(11px,1.45vh,16px)] font-bold";

const PILL = `${PILL_BASE} border-[var(--bp-edge)] text-ink-muted`;

const PILL_STATE = `${PILL_BASE} border-[var(--bp-edge-2)] uppercase tracking-[0.12em] text-ink`;

const TAG = "text-[clamp(11px,1.45vh,16px)] font-bold uppercase tracking-[0.13em] text-ink-muted";

function editionText(edition: string): string {
  if (/director/i.test(edition)) return "Director's Cut";
  if (/open[\s.]?matte/i.test(edition)) return "Open Matte";
  return edition;
}

// AIOStreams and most of its peers prefix every line of a description with a
// coloured pictograph, and the headline often carries one too. Rendered raw that
// is six to eight saturated glyphs per row on three visible rows, which on a
// near black canvas is the loudest thing on the sources page and the whole of
// what "too harsh" means here. The words after them already carry the meaning,
// so this drops the glyph and keeps the sentence.
// Escapes, never the literal characters. The last three are invisible in a
// source file and an editor that normalises them silently breaks the strip.
// Skin tone, VS16, ZWJ and the keycap are each outside Extended_Pictographic,
// so dropping them leaves an invisible orphan behind the removed glyph.
const PICTOGRAPH =
  /\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}]|\u{FE0F}|\u{200D}|\u{20E3}/gu;

function plainLine(text: string): string {
  return text
    .replace(PICTOGRAPH, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function detailLine(description: string, summary: string[], headline: string): string {
  const seen = new Set([headline]);
  const parts = [...summary];
  for (const raw of description.split("\n")) {
    const line = plainLine(raw);
    if (!line || seen.has(line)) continue;
    seen.add(line);
    parts.push(line);
  }
  return parts.join(" · ");
}

// Studio draws the resolution as its own column, so its badge would say it twice.
const RESOLUTION_BADGES: ReadonlySet<BadgeKind> = new Set([
  "8k",
  "4k-uhd",
  "uhd",
  "2k-qhd",
  "1080p",
  "1080i",
  "720p",
  "576p",
  "480p",
  "360p",
  "hd",
  "sd",
  "no-label",
  "unknown",
]);

const FACT = "text-[clamp(14px,2vh,22px)] leading-[1.4] tabular-nums";

/** One source in Studio: logo, what it is, resolution, size, where it plays from. */
function StudioSourceRow({
  label,
  logo,
  title,
  badges,
  lines,
  quality,
  size,
  under,
  state,
  action,
  disabled,
  failed,
  autofocus,
  onPick,
}: {
  label: string;
  logo: ReactNode;
  title: ReactNode;
  badges: ReactNode;
  lines?: ReactNode;
  quality?: string | null;
  size?: string | null;
  /** A quiet line under the size. */
  under?: ReactNode;
  state?: ReactNode;
  action: ReactNode;
  disabled?: boolean;
  failed?: boolean;
  autofocus?: boolean;
  onPick: () => void;
}) {
  const t = useBpT();
  return (
    <button
      {...bpsFocus({ onSelect: onPick, disabled, autofocus })}
      data-bp-tile="wide"
      style={LIFT}
      aria-label={label}
      className={`group flex w-full items-center gap-[clamp(14px,1.4vw,26px)] rounded-[8px] bg-[var(--bp-panel)] px-[clamp(14px,1.3vw,24px)] py-[clamp(11px,1.7vh,20px)] text-start text-ink data-[bp-focus=true]:bg-[var(--bp-panel-2)] ${
        disabled ? "opacity-45" : ""
      }`}
    >
      <span className="flex h-[clamp(44px,6vh,64px)] w-[clamp(44px,6vh,64px)] shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-raised">
        {logo}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[4px]">
        <span className={`flex min-w-0 flex-col gap-[4px] ${failed ? "opacity-60" : ""}`}>
          <span className="line-clamp-2 text-[clamp(16px,2.3vh,25px)] font-semibold leading-[1.3] [overflow-wrap:anywhere]">
            {title}
          </span>
          <span className="flex flex-wrap items-center gap-x-[clamp(8px,0.7vw,14px)] gap-y-[4px]">
            {badges}
          </span>
          {lines}
        </span>
        {failed && (
          <span className="text-[clamp(13.5px,1.9vh,21px)] font-medium leading-[1.4] text-danger">
            {t("Unavailable, try another.")}
          </span>
        )}
      </span>
      {quality && (
        <span
          className={`w-[clamp(84px,7.4vw,140px)] shrink-0 text-end font-semibold leading-none tracking-[-0.02em] tabular-nums ${
            quality.length > 5 ? "text-[clamp(15px,2.1vh,23px)]" : "text-[clamp(21px,3.2vh,36px)]"
          } ${failed ? "opacity-60" : ""}`}
        >
          {quality}
        </span>
      )}
      <span className="flex w-[clamp(92px,8.2vw,150px)] shrink-0 flex-col items-end">
        {size && <span className={`${FACT} font-medium text-ink`}>{size}</span>}
        {under}
      </span>
      <span className="flex w-[clamp(120px,11vw,210px)] shrink-0 flex-col items-start gap-[2px]">
        {state}
      </span>
      <span className="grid h-[clamp(40px,5.6vh,58px)] w-[clamp(40px,5.6vh,58px)] shrink-0 place-items-center rounded-full bg-raised text-ink group-data-[bp-focus=true]:bg-ink group-data-[bp-focus=true]:text-canvas">
        {action}
      </span>
    </button>
  );
}

function StudioState({
  icon,
  strong,
  children,
}: {
  icon?: ReactNode;
  strong?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={`flex max-w-full items-center gap-[7px] text-[clamp(13.5px,1.9vh,21px)] leading-[1.35] ${
        strong ? "font-medium text-ink" : "text-ink-muted"
      }`}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span className="line-clamp-2 min-w-0">{children}</span>
    </span>
  );
}

const StudioPlay = <Play size={20} className="fill-current" strokeWidth={0} />;

export function BpLocalRow({
  entry,
  autofocus,
  onPick,
}: {
  entry: LocalEntry;
  autofocus?: boolean;
  onPick: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();
  const ep = episodeLabel(entry);

  if (studio) {
    return (
      <StudioSourceRow
        label={`${t("Local Library")} ${entry.filename}`}
        logo={<HardDrive size={22} strokeWidth={2} className="text-ink-muted" />}
        title={entry.filename}
        badges={
          <>
            <span className={`${FACT} text-ink-muted`}>
              {[t("Local Library"), ep].filter(Boolean).join(" · ")}
            </span>
            <LocalVersionBadges entry={entry} size="md" showSize={false} />
          </>
        }
        size={entry.size != null ? formatBytes(entry.size) : null}
        state={
          <StudioState strong icon={<HardDrive size={16} strokeWidth={2.2} />}>
            {t("Local")}
          </StudioState>
        }
        action={StudioPlay}
        autofocus={autofocus}
        onPick={onPick}
      />
    );
  }

  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-autofocus={autofocus ? "true" : undefined}
      style={LIFT}
      onClick={() => {
        SFX.click();
        onPick();
      }}
      aria-label={`${t("Local Library")} ${entry.filename}`}
      className={`${ROW} items-center border-transparent text-ink`}
    >
      <span
        className={`${SLOT} h-[clamp(46px,5.2vh,64px)] w-[clamp(46px,5.2vh,64px)] rounded-[var(--bp-r-sm)]`}
      >
        <HardDrive size={21} strokeWidth={2} className="text-[var(--bp-live)]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[clamp(3px,0.4vh,7px)]">
        <span className={`${META} ${TAG}`}>
          {t("Local Library")}
          {ep && <span className="tracking-normal">{ep}</span>}
          <LocalVersionBadges entry={entry} size="md" showSize={false} />
        </span>
        <span className="line-clamp-1 text-[clamp(12.5px,1.65vh,18px)] font-medium leading-snug text-ink-muted [overflow-wrap:anywhere]">
          {entry.filename}
        </span>
        {entry.size != null && (
          <span className="text-[clamp(11.5px,1.5vh,17px)] font-medium tabular-nums text-ink-subtle">
            {formatBytes(entry.size)}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-[clamp(7px,0.7vw,13px)] self-center">
        <span className={PILL}>
          <HardDrive size={14} strokeWidth={2.4} />
          {t("Local")}
        </span>
        <span className={ACTION}>
          <Play size={19} className="fill-current" strokeWidth={0} />
        </span>
      </span>
    </button>
  );
}

export function BpHomeServerRow({
  copy,
  connection,
  status,
  unavailable,
  autofocus,
  onPick,
}: {
  copy: PlayableCopy;
  connection: MediaServerConnection;
  status: MediaServerHealth;
  unavailable?: boolean;
  autofocus?: boolean;
  onPick: () => void;
}) {
  const t = useBpT();
  const studio = useBpStudio();

  if (studio) {
    return (
      <StudioSourceRow
        label={`${connection.name} ${copy.label}`}
        logo={<MediaServerBrand provider={connection.provider} name={connection.name} compact />}
        title={copy.label}
        badges={
          <>
            <span className={`${FACT} text-ink-muted`}>{connection.name}</span>
            <MediaServerVersionBadges
              version={copy.version}
              filename={copy.label}
              size="md"
              showSize={false}
            />
          </>
        }
        size={copy.version.sizeBytes != null ? formatBytes(copy.version.sizeBytes) : null}
        state={
          unavailable && (
            <StudioState>{status === "checking" ? t("Checking…") : t("Offline")}</StudioState>
          )
        }
        action={StudioPlay}
        disabled={unavailable}
        autofocus={autofocus}
        onPick={onPick}
      />
    );
  }

  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-autofocus={autofocus ? "true" : undefined}
      disabled={unavailable}
      style={LIFT}
      onClick={() => {
        SFX.click();
        onPick();
      }}
      aria-label={`${connection.name} ${copy.label}`}
      className={`${ROW} items-center border-transparent text-ink disabled:cursor-not-allowed disabled:opacity-45`}
    >
      <span
        className={`${SLOT} h-[clamp(46px,5.2vh,64px)] w-[clamp(46px,5.2vh,64px)] rounded-[var(--bp-r-sm)]`}
      >
        <MediaServerBrand provider={connection.provider} name={connection.name} compact />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[clamp(3px,0.4vh,7px)]">
        <span className={META}>
          <span className={TAG}>{connection.name}</span>
          <MediaServerVersionBadges
            version={copy.version}
            filename={copy.label}
            size="md"
            showSize={false}
          />
        </span>
        <span className="line-clamp-1 text-[clamp(12.5px,1.65vh,18px)] font-medium leading-snug text-ink-muted [overflow-wrap:anywhere]">
          {copy.label}
        </span>
        {copy.version.sizeBytes != null && (
          <span className="text-[clamp(11.5px,1.5vh,17px)] font-medium tabular-nums text-ink-subtle">
            {formatBytes(copy.version.sizeBytes)}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-[clamp(7px,0.7vw,13px)] self-center">
        <span className={PILL}>
          <MediaServerBrand provider={connection.provider} name={connection.name} />
        </span>
        {unavailable && (
          <span className={PILL_STATE}>
            {status === "checking" ? t("Checking…") : t("Offline")}
          </span>
        )}
        <span className={ACTION}>
          <Play size={19} className="fill-current" strokeWidth={0} />
        </span>
      </span>
    </button>
  );
}

export function BpStreamRow({
  stream,
  logo,
  cachedOn,
  cached,
  isAnime,
  isCurrent,
  remembered,
  resolving,
  failed,
  hostMatch,
  showName,
  episode,
  autofocus,
  download,
  onPick,
}: {
  stream: ScoredStream;
  logo: string | null;
  cachedOn: { name: string; owned: boolean } | null;
  cached: boolean;
  isAnime: boolean;
  isCurrent: boolean;
  remembered: boolean;
  resolving: boolean;
  failed: boolean;
  hostMatch: "same" | "close" | null;
  showName: string;
  episode?: PlayEpisode;
  autofocus?: boolean;
  download?: boolean;
  onPick: () => void;
}) {
  const t = useBpT();
  const { settings } = useSettings();
  const studio = useBpStudio();
  const confidence = qualityConfidence(stream);
  const quality =
    confidence === "unlabeled"
      ? t("No Label")
      : confidence === "unverified"
        ? t("Unverified")
        : QUALITY_LABEL[qualityKey(stream)];
  const addonName = contributorLabel(stream) || stream.addonId;
  const headline = plainLine(displayTitle(stream, showName, episode) || addonName);
  const rawDescription = stream.title?.trim() || stream.description?.trim() || "";
  const fullDescription = rawDescription.split("\n").map(plainLine).filter(Boolean).join("\n");
  const filename = settings.pickerShowFilename ? torrentFilename(stream) : "";
  const badges = settings.showQualityBadge ? streamBadges(stream) : [];
  const dubSub = settings.showDubBadge ? streamDubSub(stream.audioLanguages, isAnime) : null;
  const languages = stream.audioLanguages.filter((l) => l.toLowerCase() !== "unknown");
  const detail = detailLine(rawDescription, streamSummaryParts(stream), headline);
  const external = !stream.url && !stream.infoHash && Boolean(stream.externalUrl);
  const p2p = !cached && !external && stream.infoHash != null;
  const needsCache = !cached && !external && !stream.url && stream.infoHash == null;
  const label = `${download ? t("Download") : t("Play")} ${quality} ${headline}`;

  if (studio) {
    const size = knownSize(stream);
    const seeders = knownSeeders(stream);
    const sizeText = size != null ? formatSize(size) : null;
    const facts = streamSummaryParts(stream).filter((p) => p !== sizeText && !/seed/i.test(p));
    const line = detailLine(rawDescription, facts, headline);
    const small = "text-[clamp(13.5px,1.9vh,21px)] leading-[1.4] text-ink-muted";
    return (
      <StudioSourceRow
        label={label}
        logo={
          <AddonLogo
            addonId={stream.addonId}
            addonName={stream.addonName ?? stream.addonId}
            manifestLogo={logo}
            size="tile"
          />
        }
        title={headline}
        badges={
          <>
            <span className={`max-w-[clamp(130px,16vw,300px)] truncate ${small}`}>{addonName}</span>
            <HostMatchChip match={hostMatch} />
            {dubSub && <DubSubPill kind={dubSub} size="md" />}
            {badges
              .filter((b) => !RESOLUTION_BADGES.has(b))
              .map((b) => (
                <FormatBadge key={b} kind={b} size="md" />
              ))}
            <RuleBadges stream={stream} size="md" />
            {stream.edition && !(/imax/i.test(stream.edition) && badges.includes("imax")) && (
              <span className={small}>{editionText(stream.edition)}</span>
            )}
            {languages.length > 0 && <FlagStack languages={languages} max={4} size="md" />}
          </>
        }
        lines={
          <>
            {settings.fullStreamDescription && fullDescription ? (
              <span className={`whitespace-pre-line [overflow-wrap:anywhere] ${small}`}>
                {fullDescription}
              </span>
            ) : (
              line && (
                <span className={`line-clamp-1 [overflow-wrap:anywhere] ${small}`}>{line}</span>
              )
            )}
            {filename && filename !== headline && !fullDescription.includes(filename) && (
              <span className={`line-clamp-1 [overflow-wrap:anywhere] ${small}`}>{filename}</span>
            )}
          </>
        }
        quality={settings.showQualityBadge ? (quality === "4K UHD" ? "4K" : quality) : null}
        size={sizeText}
        under={
          seeders != null &&
          seeders > 0 && (
            <span className="flex items-center gap-[5px] text-[clamp(13px,1.85vh,20px)] tabular-nums text-ink-muted">
              <Users size={14} strokeWidth={2.2} />
              {seeders}
            </span>
          )
        }
        state={
          <>
            {isCurrent ? (
              <StudioState strong>{t("Now playing")}</StudioState>
            ) : remembered ? (
              <StudioState icon={<History size={16} strokeWidth={2.2} />}>
                {t("Played last")}
              </StudioState>
            ) : null}
            {cached ? (
              <StudioState strong icon={<Check size={17} strokeWidth={2.6} />}>
                {cachedOn
                  ? cachedOn.owned
                    ? t("In {name}", { name: cachedOn.name })
                    : t("Cached on {name}", { name: cachedOn.name })
                  : t("Cached")}
              </StudioState>
            ) : external ? (
              <StudioState icon={<ExternalLink size={16} strokeWidth={2.2} />}>
                {t("External")}
              </StudioState>
            ) : p2p ? (
              <StudioState icon={<Share2 size={16} strokeWidth={2.2} />}>{t("P2P")}</StudioState>
            ) : needsCache ? (
              <StudioState icon={<Download size={16} strokeWidth={2.2} />}>
                {t("Cache")}
              </StudioState>
            ) : null}
          </>
        }
        action={
          resolving ? (
            <Loader2
              size={20}
              className="animate-spin motion-reduce:[animation-duration:2.4s]"
              strokeWidth={2.4}
            />
          ) : download ? (
            <ArrowDownToLine size={20} strokeWidth={2.2} />
          ) : external ? (
            <ExternalLink size={20} strokeWidth={2.2} />
          ) : (
            StudioPlay
          )
        }
        failed={failed}
        autofocus={autofocus}
        onPick={onPick}
      />
    );
  }

  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-autofocus={autofocus ? "true" : undefined}
      style={LIFT}
      onClick={() => {
        SFX.click();
        onPick();
      }}
      aria-label={label}
      className={`${ROW} items-stretch text-ink ${
        failed
          ? "border-[var(--bp-edge)] opacity-70"
          : isCurrent
            ? "border-[var(--bp-edge-2)]"
            : "border-transparent"
      }`}
    >
      <span
        className={`${SLOT} h-[clamp(46px,5.2vh,64px)] w-[clamp(46px,5.2vh,64px)] overflow-hidden rounded-[var(--bp-r-sm)]`}
      >
        <AddonLogo
          addonId={stream.addonId}
          addonName={stream.addonName ?? stream.addonId}
          manifestLogo={logo}
          size="tile"
        />
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-[clamp(4px,0.5vh,8px)]">
        <span className={META}>
          {settings.showQualityBadge && (
            <span className="shrink-0 rounded-[var(--bp-r-xs)] bg-[var(--bp-glass)] px-[clamp(8px,0.7vw,13px)] py-[2px] text-[clamp(12.5px,1.7vh,19px)] font-extrabold tracking-[0.01em] text-ink">
              {quality}
            </span>
          )}
          <span className={`max-w-[clamp(120px,13vw,240px)] truncate ${TAG}`}>{addonName}</span>
          <HostMatchChip match={hostMatch} />
          {dubSub && <DubSubPill kind={dubSub} size="md" />}
          {badges.map((b) => (
            <FormatBadge key={b} kind={b} size="md" />
          ))}
          <RuleBadges stream={stream} size="md" />
          {stream.edition && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--bp-glass)] px-[clamp(8px,0.7vw,13px)] py-[3px] text-[clamp(10.5px,1.35vh,15px)] font-bold uppercase tracking-[0.12em] text-ink-muted">
              {editionText(stream.edition)}
            </span>
          )}
          {languages.length > 0 && <FlagStack languages={languages} max={4} size="md" />}
        </span>

        <span className="line-clamp-2 text-[clamp(14.5px,2.05vh,24px)] font-semibold leading-snug [overflow-wrap:anywhere]">
          {headline}
        </span>

        {settings.fullStreamDescription && fullDescription ? (
          <span className="whitespace-pre-line text-[clamp(12px,1.65vh,18px)] font-medium leading-snug text-ink-muted [overflow-wrap:anywhere]">
            {fullDescription}
          </span>
        ) : (
          detail && (
            <span className="line-clamp-1 text-[clamp(12px,1.65vh,18px)] font-medium text-ink-muted [overflow-wrap:anywhere]">
              {detail}
            </span>
          )
        )}

        {filename && filename !== headline && (
          <span className="line-clamp-1 font-mono text-[clamp(11px,1.45vh,16px)] leading-snug text-ink-subtle [overflow-wrap:anywhere]">
            {filename}
          </span>
        )}

        {failed && (
          <span className="text-[clamp(12px,1.6vh,18px)] font-bold text-ink">
            {t("Unavailable, try another.")}
          </span>
        )}
      </span>

      <span className="flex shrink-0 items-center gap-[clamp(7px,0.7vw,13px)] self-center">
        {isCurrent ? (
          <span className={PILL_STATE}>{t("Now playing")}</span>
        ) : remembered ? (
          <span className={PILL}>
            <History size={14} strokeWidth={2.4} />
            {t("Played last")}
          </span>
        ) : null}
        {cached ? (
          <span className="flex shrink-0 items-center gap-[clamp(5px,0.45vw,8px)] text-[clamp(11.5px,1.5vh,17px)] font-bold text-ink">
            <Check size={16} strokeWidth={3} className="text-[var(--bp-live)]" />
            {cachedOn
              ? cachedOn.owned
                ? t("In {name}", { name: cachedOn.name })
                : t("Cached on {name}", { name: cachedOn.name })
              : t("Cached")}
          </span>
        ) : external ? (
          <span className={PILL}>
            <ExternalLink size={14} strokeWidth={2.4} />
            {t("External")}
          </span>
        ) : p2p ? (
          <span className={PILL}>
            <Share2 size={14} strokeWidth={2.4} />
            {t("P2P")}
          </span>
        ) : needsCache ? (
          <span className={PILL}>
            <Download size={14} strokeWidth={2.4} />
            {t("Cache")}
          </span>
        ) : null}
        <span className={ACTION}>
          {resolving ? (
            <Loader2
              size={19}
              className="animate-spin motion-reduce:[animation-duration:2.4s]"
              strokeWidth={2.4}
            />
          ) : download ? (
            <ArrowDownToLine size={19} strokeWidth={2.2} />
          ) : external ? (
            <ExternalLink size={19} strokeWidth={2.2} />
          ) : (
            <Play size={19} className="fill-current" strokeWidth={0} />
          )}
        </span>
      </span>
    </button>
  );
}
