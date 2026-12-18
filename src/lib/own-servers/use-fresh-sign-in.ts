import { useEffect, type RefObject } from "react";
import type { PlayerBridge, PlayerSnapshot } from "@/lib/player/bridge";
import { getPlaybackPosition } from "@/lib/player/playback-clock";
import type { PlayerSrc } from "@/lib/view";
import { makeAudiobookshelfClient } from "./audiobookshelf";
import { ownServer } from "./store";

const CHECK_MS = 15_000;

/** The sign-in the player was last given. It is only kept while that book is open. */
let given: { url: string; signIn: string } | null = null;

const signInOf = (headers: Record<string, string> | undefined) => headers?.Authorization ?? "";

/**
 * A book made of many files plays from an address that needs a sign-in, and newer Audiobookshelf
 * servers end that sign-in after a while. Gives back one that still works.
 */
export async function freshHeadersFor(src: PlayerSrc): Promise<Record<string, string> | undefined> {
  const server = src.ownServer && src.headers && ownServer(src.ownServer.serverId);
  if (!server) return src.headers;
  const headers = await makeAudiobookshelfClient(server).freshHeaders();
  given = { url: src.url, signIn: signInOf(headers) };
  return headers;
}

export function useFreshSignIn({
  bridgeRef,
  src,
  snap,
}: {
  bridgeRef: RefObject<PlayerBridge | null>;
  src: PlayerSrc;
  snap: PlayerSnapshot;
}) {
  const needed = !!src.ownServer && !!src.headers;
  const playing = needed && snap.status === "playing";

  useEffect(() => {
    if (!needed) return;
    given = { url: src.url, signIn: signInOf(src.headers) };
    return () => {
      given = null;
    };
  }, [needed, src.url, src.headers]);

  useEffect(() => {
    if (!playing) return;
    let stopped = false;
    const check = async () => {
      const before = given;
      const headers = await freshHeadersFor(src);
      if (stopped || !headers || before?.signIn === signInOf(headers)) return;
      // The player keeps the sign-in it started with, so the book is opened again at the same place.
      const position = getPlaybackPosition();
      await bridgeRef.current?.load({
        url: src.url,
        headers,
        subtitles: src.subtitles,
        notWebReady: src.notWebReady,
        title: [src.title, src.subtitle].filter(Boolean).join(" - "),
        startAtSec: position > 1 ? position : undefined,
      });
    };
    const run = () => void check().catch(() => undefined);
    run();
    const timer = window.setInterval(run, CHECK_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [playing, src, bridgeRef]);
}
