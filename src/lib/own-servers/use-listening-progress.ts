import { useEffect, useMemo, useRef } from "react";
import type { PlayerSnapshot } from "@/lib/player/bridge";
import { getPlaybackPosition, subscribePlaybackClock } from "@/lib/player/playback-clock";
import type { PlayerSrc } from "@/lib/view";
import { makeListeningReport } from "./audiobook-playback";
import { makeAudiobookshelfClient } from "./audiobookshelf";
import { ownServer } from "./store";

const SAVE_EVERY_MS = 15_000;

/** Keeps Audiobookshelf up to date while one of its books or episodes plays. */
export function useListeningProgress({ src, snap }: { src: PlayerSrc; snap: PlayerSnapshot }) {
  const listening = src.ownServer;
  const key = listening
    ? [listening.serverId, listening.sessionId, listening.itemId, listening.episodeId].join("\n")
    : "";
  const report = useMemo(() => {
    const server = listening && ownServer(listening.serverId);
    return server ? makeListeningReport(listening, makeAudiobookshelfClient(server)) : null;
  }, [key]);
  // The clock is set back to zero while the player closes, so the last real place is kept here.
  const place = useRef({ position: 0, duration: 0, loaded: false });
  useEffect(() => {
    place.current = { position: 0, duration: 0, loaded: false };
  }, [report]);

  useEffect(() => {
    if (snap.status === "loading" || snap.status === "idle") place.current.loaded = true;
    if (snap.durationSec > 0) place.current.duration = snap.durationSec;
  }, [snap.status, snap.durationSec]);

  useEffect(() => {
    if (!report) return;
    return subscribePlaybackClock(() => {
      const position = getPlaybackPosition();
      if (place.current.loaded && position > 0) place.current.position = position;
    }, true);
  }, [report]);

  useEffect(() => {
    if (!report) return;
    const playing = snap.status === "playing" && !snap.buffering;
    report.playing(playing);
    if (snap.status === "paused" || snap.status === "ended")
      void report.save(place.current.position, place.current.duration);
    if (!playing) return;
    const timer = window.setInterval(
      () => void report.save(place.current.position, place.current.duration),
      SAVE_EVERY_MS,
    );
    return () => window.clearInterval(timer);
  }, [report, snap.status, snap.buffering]);

  useEffect(() => {
    if (!report) return;
    return () => void report.save(place.current.position, place.current.duration, true);
  }, [report]);
}
