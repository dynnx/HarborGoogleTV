import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  AudioLines,
  Captions,
  Check,
  Gauge,
  ListOrdered,
  LoaderCircle,
  MonitorSmartphone,
  Timer,
} from "lucide-react";
import { AllAddonsIcon } from "@/components/icons/harbor-glyphs";
import type { SubtitleMenuProps } from "@/components/player/subtitle-menu/types";
import type { PlayerBridge, PlayerSnapshot } from "@/lib/player/bridge";
import { hasOneSource } from "@/lib/player/one-source";
import { writePlayerPrefs } from "@/lib/player-prefs";
import { useSettings } from "@/lib/settings";
import type { SkipSegment } from "@/lib/skip-intro";
import type { SpoilerMask } from "@/lib/spoilers";
import type { ScoredStream } from "@/lib/streams/types";
import { rememberedChoiceFromLoad, type SubChoiceInput } from "@/lib/subtitles/subtitle-memory";
import type { EngineStats } from "@/lib/torrent/engine-stats";
import { useView, type PlayerSrc, type PlayEpisode } from "@/lib/view";
import { MEDIA_SERVER_QUALITIES } from "@/lib/media-server/quality";
import { switchMediaServerQuality } from "@/lib/media-server/playback";
import type { MediaServerQuality } from "@/lib/media-server/types";
import { useBpT } from "@/views/big-picture/bp-i18n";
import { BpConnecting } from "@/views/big-picture/player/bp-connecting";
import { pushBpBack } from "@/views/big-picture/bp-back";
import { BpLeaveConfirm } from "@/views/big-picture/player/bp-leave-confirm";
import { useBpPlayer } from "@/views/big-picture/player/bp-player-context";
import {
  S_CARD,
  S_ROW,
  S_SCRIM,
  S_TEXT,
  S_TITLE,
} from "@/views/big-picture/player/bp-player-studio";
import { useBpStudio } from "@/views/big-picture/studio";
import { BpPlayerChapters } from "@/views/big-picture/player/bp-player-chapters";
import { BpPlayerCast, canCastFrom, castLabel } from "@/views/big-picture/player/bp-player-cast";
import { BpPlayerAudio, BpPlayerSources } from "@/views/big-picture/player/bp-player-sources";
import { BpPlayerShell } from "@/views/big-picture/player/bp-player-shell";
import { BpPlayerTime, type BpPlayerTimeProps } from "@/views/big-picture/player/bp-player-time";
import { BpPlayerSlot } from "@/views/big-picture/player/bp-player-slots";
import { BpPlayerSubtitles } from "@/views/big-picture/player/bp-player-subtitles";
import { BpResumePrompt } from "@/views/big-picture/player/bp-resume-prompt";
import { BpSubling } from "@/views/big-picture/player/bp-subling";
import type { PlayerOverlayLayersProps } from "./player-overlay-layers";
import { requestPlayerClose } from "./request-player-close";
import { SkipPillContainer } from "./skip-pill-container";

const RESUME_PANEL = "resume";

export type BpTenFootProps = {
  src: PlayerSrc;
  snap: PlayerSnapshot;
  engine: "html5" | "mpv";
  bridgeRef: RefObject<PlayerBridge | null>;
  snapRef: RefObject<PlayerSnapshot>;
  rememberSubChoice: (t: SubChoiceInput | null | undefined) => void;
  metaImdbId: string | null;
  metaReleaseDate: string | null;
  isLocalSrc: boolean;
  sourceFailed: boolean;
  loaderForceShow: boolean;
  roomHolding: boolean;
  engineStats: EngineStats | null;
  onCancelLoad: () => void;
  onLoaderRetry: () => void;
  onLoaderShowingChange: (showing: boolean) => void;
  currentUrl: string;
  currentInfoHash: string | null;
  currentFileIdx: number | null;
  onSwitchStream: (stream: ScoredStream) => void | Promise<void>;
  skipSegments: SkipSegment[];
  hasNextEpisode: boolean;
  hasNextEpDisplay: boolean;
  nextEp: PlayEpisode | null;
  nextEpMask?: SpoilerMask;
  pillsVisible: boolean;
  allowAutoSkip: boolean;
  onSkip: (sec: number) => void;
  onNextEpisode: () => void;
  onCancelAutoNext: () => void;
  pendingResumeSec: number | null;
  onResume: () => void;
  onStartOver: () => void;
  onRate: (rate: number) => void;
  onSentToHarbor: () => void;
  sleep: PlayerOverlayLayersProps["sleep"];
};

/**
 * Everything Big Picture puts on screen during playback.
 *
 * It exists because BpPlayerShell reads its panels from its own children, and
 * those panels need the player's live state. Mounting the shell from
 * bp-shell.tsx put it in a tree that has none of it, so the shell rendered with
 * no children and every finished surface in views/big-picture/player was
 * unreachable code. This is the seam: player state in, ten-foot surfaces out.
 *
 * The mouse-era chrome is suppressed while this is up. See the tenFoot gates in
 * player-overlay-layers.tsx: two transports fading on two independent timers is
 * the failure this replaced.
 */
function BpTenFoot(props: BpTenFootProps) {
  const t = useBpT();
  const { src, snap, engine, bridgeRef, snapRef, rememberSubChoice } = props;
  const metaId = src.meta.id;
  const resuming = props.pendingResumeSec != null;

  const onSubtitle = useCallback(
    (id: string | null) => {
      bridgeRef.current?.setSubtitleTrack(id);
      rememberSubChoice(snapRef.current.subtitleTracks.find((x) => x.id === id));
    },
    [bridgeRef, snapRef, rememberSubChoice],
  );

  const onSubDelay = useCallback(
    (sec: number) => {
      bridgeRef.current?.setSubDelay(sec);
      writePlayerPrefs(metaId, { subDelaySec: sec });
    },
    [bridgeRef, metaId],
  );

  const onAddSubtitle = useCallback<SubtitleMenuProps["onAddSubtitle"]>(
    (url, lang, title, metadata) => {
      const p =
        bridgeRef.current?.addSubtitle(url, lang, title, true, metadata) ?? Promise.resolve(false);
      void p.then((ok) => {
        if (!ok) return;
        rememberSubChoice(rememberedChoiceFromLoad(url, lang, title, metadata));
      });
      return p;
    },
    [bridgeRef, rememberSubChoice],
  );

  const onAudio = useCallback(
    (id: string) => {
      bridgeRef.current?.setAudioTrack(id);
      const track = snapRef.current.audioTracks.find((x) => x.id === id);
      if (track?.lang) writePlayerPrefs(metaId, { audioLang: track.lang });
    },
    [bridgeRef, snapRef, metaId],
  );

  const onAudioDelay = useCallback(
    (sec: number) => {
      bridgeRef.current?.setAudioDelay(sec);
    },
    [bridgeRef],
  );

  const subtitleProps = useMemo<SubtitleMenuProps>(
    () => ({
      tracks: snap.subtitleTracks,
      selectedId: snap.subtitleTracks.find((x) => x.selected)?.id ?? null,
      delaySec: snap.subDelaySec,
      onSelect: onSubtitle,
      onDelay: onSubDelay,
      onAddSubtitle,
      metaImdbId: props.metaImdbId,
      metaTitle: src.meta.name ?? null,
      metaReleaseDate: props.metaReleaseDate,
      season: src.episode?.season ?? null,
      episode: src.episode?.episode ?? null,
    }),
    [
      snap.subtitleTracks,
      snap.subDelaySec,
      onSubtitle,
      onSubDelay,
      onAddSubtitle,
      props.metaImdbId,
      props.metaReleaseDate,
      src.meta.name,
      src.episode,
    ],
  );

  return (
    <>
      {/* The resume fork blocks everything, so it takes the shell over rather
          than sitting beside panels the viewer could still drive behind it. */}
      <BpPlayerShell src={src} forcePanel={resuming ? RESUME_PANEL : null}>
        <BpPlayerSlot area="stage">
          <SkipPillContainer
            tenFoot
            engine={engine}
            skipSegments={props.skipSegments}
            durationSec={snap.durationSec}
            hasNextEpisode={props.hasNextEpisode}
            hasNextEpDisplay={props.hasNextEpDisplay}
            nextEp={props.nextEp}
            nextEpMask={props.nextEpMask}
            visible={props.pillsVisible && !resuming}
            allowAutoSkip={props.allowAutoSkip}
            onSkip={props.onSkip}
            onNextEpisode={props.onNextEpisode}
            onCancelAutoNext={props.onCancelAutoNext}
          />
        </BpPlayerSlot>
        <BpPlayerSlot area="stage">
          <BpSubling
            src={src}
            snap={snap}
            bridgeRef={bridgeRef}
            metaImdbId={props.metaImdbId}
            hidden={resuming || props.loaderForceShow || props.sourceFailed}
          />
        </BpPlayerSlot>

        {resuming && (
          <BpPlayerSlot area="panel" id={RESUME_PANEL} shellNav>
            <BpResumePrompt
              resumeSec={props.pendingResumeSec ?? 0}
              totalSec={snap.durationSec}
              title={src.meta.name ?? src.title}
              subtitle={src.subtitle}
              onResume={props.onResume}
              onStartOver={props.onStartOver}
            />
          </BpPlayerSlot>
        )}

        {!resuming && (
          <BpPlayerSlot
            area="panel"
            id="subtitles"
            label={t("Subtitles")}
            icon={<Captions size={21} strokeWidth={2.2} />}
            shellNav
          >
            <SubtitlesPanel {...subtitleProps} />
          </BpPlayerSlot>
        )}

        {!resuming && (
          <BpPlayerSlot
            area="panel"
            id="audio"
            label={t("Audio")}
            icon={<AudioLines size={21} strokeWidth={2.2} />}
            shellNav
          >
            <AudioPanel
              tracks={snap.audioTracks}
              selectedId={snap.audioTracks.find((x) => x.selected)?.id ?? null}
              delaySec={snap.audioDelaySec}
              engine={engine}
              title={src.meta.name ?? src.title}
              onSelect={onAudio}
              onDelay={onAudioDelay}
            />
          </BpPlayerSlot>
        )}

        {!resuming && snap.chapters.length > 1 && (
          <BpPlayerSlot
            area="panel"
            id="chapters"
            label={t("Chapters")}
            icon={<ListOrdered size={21} strokeWidth={2.2} />}
            shellNav
          >
            <ChaptersPanel
              chapters={snap.chapters}
              positionSec={snap.positionSec}
              onSeek={props.onSkip}
            />
          </BpPlayerSlot>
        )}

        {!resuming && !src.isLive && !hasOneSource(src.meta.id) && (
          <BpPlayerSlot
            area="panel"
            id="sources"
            label={t("Sources")}
            icon={<AllAddonsIcon size={21} />}
            shellNav
          >
            <SourcesPanel
              meta={src.meta}
              episode={src.episode}
              currentUrl={props.currentUrl}
              currentInfoHash={props.currentInfoHash}
              currentFileIdx={props.currentFileIdx}
              onPick={props.onSwitchStream}
            />
          </BpPlayerSlot>
        )}

        {!resuming && props.sleep && (
          <BpPlayerSlot
            area="panel"
            id="time"
            label={t("Speed and sleep timer")}
            icon={<Timer size={21} strokeWidth={2.2} />}
            shellNav
          >
            <TimePanel
              rate={snap.rate}
              onRate={props.onRate}
              sleep={props.sleep}
              live={!!src.isLive}
            />
          </BpPlayerSlot>
        )}

        {!resuming && canCastFrom(src) && (
          <BpPlayerSlot
            area="panel"
            id="harbor"
            label={t(castLabel())}
            icon={<MonitorSmartphone size={21} strokeWidth={2.2} />}
            shellNav
          >
            <CastPanel
              src={src}
              url={props.currentUrl}
              subtitles={snap.subtitleTracks.some((x) => x.selected)}
              pause={() => bridgeRef.current?.pause()}
              resume={() => void bridgeRef.current?.play()}
              onSent={props.onSentToHarbor}
            />
          </BpPlayerSlot>
        )}

        {!resuming && src.homeServer && (
          <BpPlayerSlot
            area="panel"
            id="home-server-quality"
            label={t("Quality")}
            icon={<Gauge size={21} strokeWidth={2.2} />}
            shellNav
          >
            <HomeServerQualityPanel
              src={src}
              positionMs={Math.max(0, snap.positionSec * 1000)}
              playing={snap.status === "playing"}
            />
          </BpPlayerSlot>
        )}
      </BpPlayerShell>

      {/* Its own portal above the shell, and it declares data-bp-overlay, which
          is what stands the shell's key listener down so exactly one listener
          acts on arrows while it is up. */}
      <BpConnecting
        src={src}
        snap={snap}
        forceShow={props.loaderForceShow}
        held={props.roomHolding}
        failed={props.sourceFailed && !props.isLocalSrc}
        engineStats={props.engineStats}
        onCancel={props.onCancelLoad}
        onRetry={props.onLoaderRetry}
        onShowingChange={props.onLoaderShowingChange}
      />
      <BpLeaveConfirm />
    </>
  );
}

// The adapter, so the overlay list stays a list. The back edge to
// PlayerOverlayLayersProps is type-only and erases at compile time.
export function BpTenFootLayer({ p }: { p: PlayerOverlayLayersProps }) {
  const { settings, update } = useSettings();
  const closeRef = useRef<() => void>(() => {});
  closeRef.current = () => {
    if (p.src.sportsDocked === false && !p.drawMode) {
      p.onBack();
      return;
    }
    void requestPlayerClose({
      drawMode: p.drawMode,
      setDrawMode: (v) => p.setDrawMode(() => v),
      closePlayer: p.closePlayer,
      playerEscExitsFullscreen: false,
      playerConfirmLeave: settings.playerConfirmLeave,
      onRememberConfirmLeave: () => update({ playerConfirmLeave: false }),
    });
  };

  useEffect(
    () =>
      pushBpBack(() => {
        closeRef.current();
        return true;
      }),
    [],
  );

  return (
    <BpTenFoot
      src={p.src}
      snap={p.snap}
      engine={p.engine}
      bridgeRef={p.bridgeRef}
      snapRef={p.snapRef}
      rememberSubChoice={p.rememberSubChoice}
      metaImdbId={p.resolvedImdbId}
      metaReleaseDate={p.src.meta.releaseDate ?? null}
      isLocalSrc={p.isLocalSrc}
      sourceFailed={p.sourceFailed}
      loaderForceShow={p.swappingEp || p.swapResolvingKey != null}
      roomHolding={p.showWaiting && p.snap.videoWidth > 0 && p.snap.durationSec > 0}
      engineStats={p.engineStats ?? null}
      onCancelLoad={p.cancelToPicker}
      onLoaderRetry={p.onLoaderRetry}
      onLoaderShowingChange={p.setLoaderShowing}
      currentUrl={p.liveUrl}
      currentInfoHash={p.currentInfoHash ?? null}
      currentFileIdx={p.currentFileIdx ?? null}
      onSwitchStream={p.onSwitchStream}
      skipSegments={p.skipSegments}
      hasNextEpisode={p.hasNextEpisode}
      hasNextEpDisplay={p.hasNextEpDisplay}
      nextEp={p.nextEp}
      nextEpMask={p.nextEpMask}
      pillsVisible={p.pillsVisible}
      allowAutoSkip={p.allowAutoSkip}
      onSkip={p.seekTo}
      onNextEpisode={p.playNext}
      onCancelAutoNext={() => p.setAutoNextCancelled(true)}
      pendingResumeSec={p.pendingResumeSec}
      onResume={() => p.acknowledgeResume("resume")}
      onStartOver={() => p.acknowledgeResume("start-over")}
      onRate={(rate) => {
        p.bridgeRef.current?.setRate(rate);
        writePlayerPrefs(p.src.meta.id, { rate });
      }}
      onSentToHarbor={() => void p.closePlayer()}
      sleep={p.sleep}
    />
  );
}

// Panel bodies render inside BpPlayerProvider, so they read closePanel from the
// shell rather than having it threaded down from the player.
function SubtitlesPanel(props: SubtitleMenuProps) {
  const { closePanel } = useBpPlayer();
  return <BpPlayerSubtitles {...props} onClose={closePanel} />;
}

function AudioPanel(props: Omit<Parameters<typeof BpPlayerAudio>[0], "onClose">) {
  const { closePanel } = useBpPlayer();
  return <BpPlayerAudio {...props} onClose={closePanel} />;
}

function TimePanel(props: Omit<BpPlayerTimeProps, "onClose">) {
  const { closePanel } = useBpPlayer();
  return <BpPlayerTime {...props} onClose={closePanel} />;
}

function ChaptersPanel(props: Omit<Parameters<typeof BpPlayerChapters>[0], "onClose">) {
  const { closePanel } = useBpPlayer();
  return <BpPlayerChapters {...props} onClose={closePanel} />;
}

function CastPanel(props: Omit<Parameters<typeof BpPlayerCast>[0], "onClose">) {
  const { closePanel } = useBpPlayer();
  return <BpPlayerCast {...props} onClose={closePanel} />;
}

function SourcesPanel(props: Omit<Parameters<typeof BpPlayerSources>[0], "onClose">) {
  const { closePanel } = useBpPlayer();
  const openedWith = useRef(props.currentUrl);

  // The only success signal a swap gives. onSwitchStream returns void and
  // swallows a failed resolve, so closing when the promise settles would close
  // the list on failure too and look like nothing happened. liveUrl only moves
  // once the new stream is actually loaded.
  useEffect(() => {
    if (props.currentUrl !== openedWith.current) closePanel();
  }, [props.currentUrl, closePanel]);

  return <BpPlayerSources {...props} onClose={closePanel} />;
}

function HomeServerQualityPanel({
  src,
  positionMs,
  playing,
}: {
  src: PlayerSrc;
  positionMs: number;
  playing: boolean;
}) {
  const t = useBpT();
  const { closePanel } = useBpPlayer();
  const studio = useBpStudio();
  const claim = useCallback(() => {
    closePanel();
    return true;
  }, [closePanel]);
  useEffect(() => pushBpBack(claim), [claim]);
  const { replacePlayerSrc } = useView();
  const [switching, setSwitching] = useState<MediaServerQuality | null>(null);
  const [error, setError] = useState("");
  const select = async (quality: MediaServerQuality) => {
    if (quality === src.homeServer?.quality) {
      closePanel();
      return;
    }
    setSwitching(quality);
    setError("");
    try {
      replacePlayerSrc(await switchMediaServerQuality({ src, quality, positionMs, playing }));
      closePanel();
    } catch (cause) {
      setError(
        `${cause instanceof Error ? cause.message : String(cause)} ${t("The current stream is still playing. Original remains available.")}`,
      );
    } finally {
      setSwitching(null);
    }
  };
  if (studio) {
    return (
      <div data-bp-dialog className={S_SCRIM}>
        <div
          className={`${S_CARD} max-h-full w-[min(92vw,820px)] gap-[clamp(10px,1.6vh,22px)] p-[clamp(18px,2.8vh,38px)]`}
        >
          <div>
            <h2 className={S_TITLE}>{t("Home server quality")}</h2>
            <p className={`${S_TEXT} mt-[4px]`}>{t("Switch quality without losing your place.")}</p>
          </div>
          <div
            data-bp-scroll-y
            className="-m-[6px] grid min-h-0 grid-cols-2 gap-[clamp(6px,0.8vw,12px)] overflow-y-auto p-[6px]"
          >
            {MEDIA_SERVER_QUALITIES.map((quality, index) => {
              const active = quality.id === src.homeServer?.quality;
              return (
                <button
                  key={quality.id}
                  type="button"
                  data-bp-focusable
                  data-bp-chip
                  data-bp-autofocus={index === 0 ? "true" : undefined}
                  aria-pressed={active}
                  disabled={switching != null}
                  onClick={() => void select(quality.id)}
                  className={`${S_ROW} min-h-[clamp(52px,7vh,78px)] justify-between text-[clamp(15px,2.1vh,23px)] font-medium`}
                >
                  <span>{t(quality.label)}</span>
                  {switching === quality.id ? (
                    <LoaderCircle
                      className="shrink-0 animate-spin motion-reduce:[animation-duration:2.4s]"
                      size={22}
                    />
                  ) : active ? (
                    <Check className="shrink-0" size={22} />
                  ) : null}
                </button>
              );
            })}
          </div>
          {error && (
            <p role="alert" className="text-[clamp(14px,1.95vh,21px)] leading-[1.45] text-danger">
              {error}
            </p>
          )}
        </div>
      </div>
    );
  }
  return (
    <div
      data-bp-dialog
      className="flex h-full flex-col justify-center gap-[clamp(14px,2vh,28px)] px-[var(--bp-gutter)]"
    >
      <div>
        <h2 className="font-display text-[clamp(24px,4vh,52px)] font-semibold text-ink">
          {t("Home server quality")}
        </h2>
        <p className="mt-2 text-[clamp(13px,1.8vh,20px)] text-ink-subtle">
          {t("Switch quality without losing your place.")}
        </p>
      </div>
      <div
        data-bp-scroll-y
        className="grid max-h-[58vh] grid-cols-2 gap-[clamp(8px,1vw,16px)] overflow-y-auto"
      >
        {MEDIA_SERVER_QUALITIES.map((quality, index) => {
          const active = quality.id === src.homeServer?.quality;
          return (
            <button
              key={quality.id}
              type="button"
              data-bp-focusable
              data-bp-chip
              data-bp-autofocus={index === 0 ? "true" : undefined}
              disabled={switching != null}
              onClick={() => void select(quality.id)}
              className={`flex min-h-[clamp(64px,8vh,92px)] items-center justify-between rounded-[var(--bp-r-md)] px-[clamp(18px,2vw,30px)] text-[clamp(15px,2.1vh,23px)] font-semibold ${active ? "bg-[var(--bp-on)] text-ink" : "border border-[var(--bp-edge)] bg-[var(--bp-panel)] text-ink-subtle"}`}
            >
              <span>{t(quality.label)}</span>
              {switching === quality.id ? (
                <LoaderCircle className="animate-spin" size={22} />
              ) : active ? (
                <Check size={22} />
              ) : null}
            </button>
          );
        })}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-[var(--bp-r-sm)] bg-red-950/80 px-5 py-4 text-[clamp(13px,1.7vh,19px)] text-red-100 ring-1 ring-red-400/30"
        >
          {error}
        </p>
      )}
    </div>
  );
}
