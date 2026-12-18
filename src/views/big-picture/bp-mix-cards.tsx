import { memo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Meta } from "@/lib/cinemeta";
import { useUiLanguage } from "@/lib/i18n";
import { LOGO_FILTER, useLogoTone } from "@/lib/logo-tone";
import { useProxiedImageSrc } from "@/lib/remote-image-proxy";
import { useSettings } from "@/lib/settings";
import { bpAnimeAired, bpAnimeWhen, type BpAnimeDate } from "./bp-anime-dates";
import { BP_TILE_BOX, bpBoxCss, bpBoxPx, type BpArtBox } from "./bp-art";
import { BpArt } from "./bp-art-img";
import { BpCardMarks } from "./bp-card-marks";
import { bpCardZones, BpCardStateMarks, useBpCardState } from "./bp-card-state-marks";
import { publishBpMeta, registerBpTarget } from "./bp-focus-meta";
import { useBpT } from "./bp-i18n";
import { useBpArt } from "./use-bp-art";
import { useBpCardBadges } from "./use-bp-card-badges";
import { useBpCardLogo } from "./use-bp-card-logo";

/** The wide card of Studio's Home: Continue Watching, Streaming and episodes all use it. */
export const BP_WIDE_BOX: BpArtBox = { min: 200, vw: 21.1, max: 420 };

// Heights are written out: the television's browser is older than aspect-ratio.
export const BP_WIDE_SIZE = {
  width: bpBoxCss(BP_WIDE_BOX),
  height: `calc(${bpBoxCss(BP_WIDE_BOX)} * 9 / 16)`,
};
const POSTER = bpBoxCss(BP_TILE_BOX.poster);
/** As high as a poster beside it, and 16:9. */
const BIG_SIZE = { width: `calc(${POSTER} * 8 / 3)`, height: `calc(${POSTER} * 3 / 2)` };
const bigWidthPx = () => (bpBoxPx(BP_TILE_BOX.poster) * 8) / 3;

export const BP_CARD_TITLE = "truncate text-[clamp(14.5px,2.1vh,22px)] font-medium text-ink";
export const BP_CARD_QUIET = "truncate text-[clamp(14px,1.95vh,21px)] text-ink-muted";
/** The text under a wide card. */
export const BP_CARD_LINES = "mt-[clamp(7px,1.25vh,13px)] min-w-0 text-start leading-[1.4]";

// A black logo turns white and keeps its own inner contrast.
const LIGHT_LOGO = "grayscale(1) invert(1) contrast(1.15)";
const FADE = "linear-gradient(to bottom, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.78))";

/** The soft dark fade at the foot of a wide picture, with the title's logo or its name on it. */
export function BpCardFace({
  name,
  logo,
  onLogoError,
}: {
  name: string;
  logo: string | undefined;
  onLogoError: () => void;
}) {
  // Asked once the logo itself has come in, so a card far off the screen asks for nothing.
  const [shown, setShown] = useState<string>();
  const tone = useLogoTone(logo && shown === logo ? logo : null);
  return (
    <>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[65%]"
        style={{ background: FADE }}
      />
      {logo ? (
        <img
          key={logo}
          src={logo}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setShown(logo)}
          onError={onLogoError}
          data-bp-card-logo
          style={
            tone === "dark"
              ? { filter: LIGHT_LOGO }
              : tone === "mixed"
                ? { filter: LOGO_FILTER.mixed }
                : undefined
          }
          className="pointer-events-none absolute bottom-[15px] start-[16px] max-h-[40%] max-w-[54%] object-contain"
        />
      ) : (
        <span
          data-bp-card-name
          className="pointer-events-none absolute inset-x-[16px] bottom-[13px] line-clamp-2 text-start text-[clamp(15px,2.2vh,24px)] font-semibold leading-[1.2] text-white"
        >
          {name}
        </span>
      )}
    </>
  );
}

function Picture({ src, onError }: { src: string | undefined; onError: () => void }) {
  const [loaded, setLoaded] = useState<string>();
  return (
    <BpArt
      src={src}
      onLoad={() => setLoaded(src)}
      onError={onError}
      className={`object-cover transition-opacity duration-[var(--bp-dur-slow)] ${
        src && loaded === src ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}

type CardProps = {
  meta: Meta;
  index: number;
  onSelect: (meta: Meta) => void;
  autofocus?: boolean;
  corner?: ReactNode;
};

/** One title as a wide picture with its logo. `size="big"` is exactly as high as a poster. */
export const BpLogoCard = memo(function BpLogoCard({
  meta,
  index,
  onSelect,
  autofocus,
  corner,
  size = "wide",
}: CardProps & { size?: "wide" | "big" }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const { settings } = useSettings();
  const art = useBpArt({
    ref,
    id: meta.id,
    type: meta.type,
    shape: "wide",
    background: meta.background,
    poster: meta.poster,
    targetWidth: size === "big" ? bigWidthPx() : bpBoxPx(BP_WIDE_BOX),
  });
  const src = useProxiedImageSrc(art.url);
  const { logo, onError } = useBpCardLogo(meta, ref, index);
  const { badges, imdbId } = useBpCardBadges(meta, ref, undefined, "tile");
  const zones = bpCardZones(settings);
  const state = useBpCardState(meta, imdbId, zones);

  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-autofocus={autofocus ? "true" : undefined}
      data-bp-restore-key={meta.id}
      ref={(el) => {
        ref.current = el;
        registerBpTarget(el, { meta });
      }}
      onFocus={() => publishBpMeta(meta)}
      onClick={() => onSelect(meta)}
      aria-label={meta.name}
      className="group relative shrink-0 overflow-hidden bg-[var(--bp-panel)]"
      style={size === "big" ? BIG_SIZE : BP_WIDE_SIZE}
    >
      <Picture src={src} onError={art.onError} />
      <BpCardFace name={meta.name} logo={logo} onLogoError={onError} />
      {corner ?? <BpCardMarks meta={meta} />}
      <BpCardStateMarks zones={zones} state={state} badges={badges} limit={0} lift="none" />
    </button>
  );
});

/** The wide art of an anime, once its dates are in: its banner, or what a lookup by id finds. */
function AnimePicture({
  meta,
  date,
  boxRef,
}: {
  meta: Meta;
  date: BpAnimeDate | undefined;
  boxRef: RefObject<HTMLButtonElement | null>;
}) {
  const art = useBpArt({
    ref: boxRef,
    id: meta.id,
    type: "series",
    shape: "wide",
    // The lists these rows come from repeat the poster as the background.
    background: date?.banner ?? (meta.background === meta.poster ? undefined : meta.background),
    fallback: meta.poster,
    targetWidth: bpBoxPx(BP_WIDE_BOX),
  });
  return <Picture src={useProxiedImageSrc(art.url)} onError={art.onError} />;
}

/** New anime episodes: a wide picture, the title, and which episode came out when. */
export const BpAnimeEpisodeCard = memo(function BpAnimeEpisodeCard({
  meta,
  date,
  settled,
  onSelect,
  autofocus,
  corner,
}: CardProps & { date: BpAnimeDate | undefined; settled: boolean }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const t = useBpT();
  const lang = useUiLanguage();
  // The year stands in only once the dates are known to be missing, so the line never changes twice.
  const line = bpAnimeAired(date, t, lang) || (settled && meta.releaseInfo) || "";

  return (
    <div className="flex min-w-0 shrink-0 flex-col" style={{ width: BP_WIDE_SIZE.width }}>
      <button
        type="button"
        data-bp-focusable
        data-bp-tile="wide"
        data-bp-autofocus={autofocus ? "true" : undefined}
        data-bp-restore-key={meta.id}
        ref={(el) => {
          ref.current = el;
          registerBpTarget(el, { meta });
        }}
        onFocus={() => publishBpMeta(meta)}
        onClick={() => onSelect(meta)}
        aria-label={[meta.name, line].filter(Boolean).join(", ")}
        className="group relative overflow-hidden bg-[var(--bp-panel)]"
        style={BP_WIDE_SIZE}
      >
        {settled && <AnimePicture meta={meta} date={date} boxRef={ref} />}
        {corner ?? <BpCardMarks meta={meta} />}
      </button>
      <div aria-hidden className={BP_CARD_LINES}>
        <div className={BP_CARD_TITLE}>{meta.name}</div>
        <div className={`min-h-[1.4em] ${BP_CARD_QUIET}`}>{line}</div>
      </div>
    </div>
  );
});

const DAY_POSTER: BpArtBox = { min: 70, vw: 6.1, max: 124 };
const DAY_SIZE = {
  width: bpBoxCss(DAY_POSTER),
  height: `calc(${bpBoxCss(DAY_POSTER)} * 3 / 2)`,
};

/** Upcoming anime: a small poster beside the day, the title and the time. One stop for the remote. */
export const BpAnimeDayCard = memo(function BpAnimeDayCard({
  meta,
  date,
  settled,
  onSelect,
  autofocus,
}: CardProps & { date: BpAnimeDate | undefined; settled: boolean }) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const t = useBpT();
  const lang = useUiLanguage();
  const art = useBpArt({
    ref,
    id: meta.id,
    type: meta.type,
    shape: "poster",
    poster: meta.poster,
    targetWidth: bpBoxPx(DAY_POSTER),
  });
  const when = bpAnimeWhen(date, meta.releaseInfo, t, lang);
  const day = settled ? when.day : "";

  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile="wide"
      data-bp-day
      data-bp-autofocus={autofocus ? "true" : undefined}
      data-bp-restore-key={meta.id}
      ref={(el) => {
        ref.current = el;
        registerBpTarget(el, { meta });
      }}
      onFocus={() => publishBpMeta(meta)}
      onClick={() => onSelect(meta)}
      aria-label={[meta.name, day, when.line].filter(Boolean).join(", ")}
      className="relative flex w-[clamp(250px,21.1vw,420px)] shrink-0 items-center gap-[clamp(12px,1.1vw,22px)] p-[8px] text-start data-[bp-focus=true]:bg-[var(--bp-panel-2)]"
    >
      <span
        className="relative block shrink-0 overflow-hidden rounded-[8px] bg-[var(--bp-panel)]"
        style={DAY_SIZE}
      >
        <Picture src={useProxiedImageSrc(art.url)} onError={art.onError} />
      </span>
      <span className="min-w-0 flex-1 leading-[1.35]">
        <span className="block min-h-[1.35em] truncate text-[clamp(15px,2.2vh,24px)] font-semibold text-ink">
          {day}
        </span>
        <span className="mt-[2px] line-clamp-2 text-[clamp(14.5px,2.1vh,22px)] text-ink">
          {meta.name}
        </span>
        {settled && when.line && (
          <span className={`mt-[2px] block ${BP_CARD_QUIET}`}>{when.line}</span>
        )}
      </span>
    </button>
  );
});
