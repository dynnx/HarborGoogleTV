import { useEffect, type RefObject } from "react";
import { CastHarbors } from "@/components/player/cast-harbors";
import { CastMenu } from "@/components/player/cast-menu";
import { CastSystemPickers } from "@/components/player/cast-system";
import { castMenuNote, castNetworkScan, harborsNote, type CastEnv } from "@/lib/cast/system-cast";
import { isAndroid, isMacDesktop, isWeb } from "@/lib/platform";
import { linkAvailable } from "@/lib/tv-link/port";
import type { PlayerBridge, TrackInfo } from "@/lib/player/bridge";
import { getPlaybackPosition } from "@/lib/player/playback-clock";
import { useT } from "@/lib/i18n";
import type { PlayerSrc } from "@/lib/view";
import { CastErrorModal } from "./cast-error-modal";
import { CastSessionBar, SpeakerAudioBar } from "./cast-session-bar";
import { CastingOverlay } from "./casting-overlay";
import type { PlayerCastController } from "./hooks/use-player-cast";

export function CastLayer({
  cast,
  chromeVisible,
  src,
  durationSec,
  hasActiveSub,
  audioTracks,
  subtitleTracks,
  onPickAnother,
  bridgeRef,
  onSentToHarbor,
}: {
  cast: PlayerCastController;
  chromeVisible: boolean;
  src: PlayerSrc;
  durationSec: number;
  hasActiveSub: boolean;
  audioTracks: TrackInfo[];
  subtitleTracks: TrackInfo[];
  onPickAnother: () => void;
  bridgeRef: RefObject<PlayerBridge | null>;
  /** The film plays on another Harbor now. */
  onSentToHarbor: () => void;
}) {
  const t = useT();
  useEffect(() => {
    if (!chromeVisible && cast.audioRouting && cast.castMenuOpen) cast.closeCastMenu();
  }, [chromeVisible, cast.audioRouting, cast.castMenuOpen, cast.closeCastMenu]);
  const videoCast = cast.castDevice && !cast.audioRouting ? cast.castDevice : null;
  const env: CastEnv = { web: isWeb(), android: isAndroid(), macos: isMacDesktop() };
  const mediaElement = () => bridgeRef.current?.mediaElement?.() ?? null;
  const notes = cast.castMenuOpen
    ? [castMenuNote(env, mediaElement() !== null), harborsNote(env, linkAvailable())]
    : [];
  return (
    <>
      <CastMenu
        open={cast.castMenuOpen && !cast.audioRouting}
        anchor={cast.castMenuAnchor}
        onClose={cast.closeCastMenu}
        onPick={cast.onPickDevice}
        networkScan={castNetworkScan(env)}
        notes={notes}
        system={<CastSystemPickers video={mediaElement} onPicked={cast.closeCastMenu} />}
        hasActiveSub={hasActiveSub}
        burnSubsOnTv={cast.burnSubsOnTv}
        setBurnSubsOnTv={cast.setBurnSubsOnTv}
        panel={cast.panelFor(audioTracks, subtitleTracks)}
        openWithSettings={cast.castMenuSettings}
        activeDevice={videoCast}
        onStop={() => {
          cast.setCastTranscoding(false);
          cast.closeCastMenu();
          void cast.stopCast().catch(() => {});
        }}
        harbors={
          <CastHarbors
            src={src}
            position={() => (videoCast && cast.castPositionSec) || getPlaybackPosition()}
            pause={() => bridgeRef.current?.pause()}
            resume={() => void bridgeRef.current?.play()}
            onSent={onSentToHarbor}
          />
        }
      />
      {chromeVisible &&
        cast.castMenuOpen &&
        cast.audioRouting &&
        (cast.castDevice ?? cast.pendingCastDevice) && (
          <SpeakerAudioBar
            device={(cast.castDevice ?? cast.pendingCastDevice)!}
            anchor={cast.castMenuAnchor}
            onClose={cast.closeCastMenu}
            phase={cast.audioPhase}
            error={cast.castError}
            onTogglePlay={cast.togglePlayCast}
            onStop={cast.stopCast}
            onReturn={cast.returnAudioToComputer}
          />
        )}
      {cast.pendingCastDevice && !cast.castDevice && !cast.audioRouting && (
        <CastingOverlay
          device={cast.pendingCastDevice}
          title={src.title}
          poster={src.meta.poster}
          playing={false}
          connecting
        />
      )}
      {videoCast && (
        <>
          <CastingOverlay
            device={videoCast}
            title={src.title}
            poster={src.meta.poster}
            playing={cast.castPlaying}
            trouble={cast.castTrouble}
            summary={cast.castSummary}
          />
          <CastSessionBar
            device={videoCast}
            playing={cast.castPlaying}
            positionSec={cast.castPositionSec || getPlaybackPosition()}
            durationSec={durationSec}
            onTogglePlay={cast.togglePlayCast}
            onStop={() => {
              cast.setCastTranscoding(false);
              return cast.stopCast();
            }}
            onSeek={cast.seekCast}
            transcoding={cast.castTranscoding}
            stats={cast.castStats}
            summary={cast.castSummary}
            trouble={cast.castTrouble}
            applying={cast.castApplying}
            onRestart={() => void cast.restartCast()}
            onOpenSettings={() => cast.openCastMenu(cast.castMenuAnchor, { settings: true })}
          />
        </>
      )}
      {cast.castError && !cast.audioRouting && (
        <div className="pointer-events-none absolute end-6 top-20 z-20 rounded-xl border border-rose-300/40 bg-rose-400/15 px-4 py-2 text-[12.5px] text-rose-100">
          {t(cast.castError)}
        </div>
      )}
      <CastErrorModal error={cast.castErrorInfo} onDismiss={cast.dismissCastErrorInfo} />
      {cast.castIncompatError && (
        <div className="pointer-events-auto absolute left-1/2 top-20 z-30 flex max-w-[520px] -translate-x-1/2 items-start gap-3 rounded-2xl border border-amber-300/40 bg-amber-400/15 px-4 py-3 text-[12.5px] leading-relaxed text-amber-50 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.6)] backdrop-blur-md">
          <span className="flex-1">{cast.castIncompatError}</span>
          <button
            type="button"
            onClick={() => {
              cast.setCastIncompatError(null);
              onPickAnother();
            }}
            className="shrink-0 rounded-full bg-amber-300/30 px-3 py-1 text-[11.5px] font-semibold text-amber-50 hover:bg-amber-300/50"
          >
            {t("Pick another")}
          </button>
          <button
            type="button"
            onClick={() => cast.setCastIncompatError(null)}
            className="shrink-0 rounded-full px-2 py-1 text-[11.5px] font-medium text-amber-50/80 hover:text-amber-50"
          >
            {t("Dismiss")}
          </button>
        </div>
      )}
    </>
  );
}
