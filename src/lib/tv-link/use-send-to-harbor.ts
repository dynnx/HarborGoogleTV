import { useCallback, useEffect, useRef, useState } from "react";
import { getPlaybackPosition } from "@/lib/player/playback-clock";
import { readRemotePlayback } from "@/lib/remote/session";
import {
  harborPlay,
  harborSender,
  type Harbor,
  type HarborPlay,
  type HarborResult,
} from "./harbors";
import type { PlayerSrc } from "@/lib/view";

export type SendToHarborOptions = {
  src: PlayerSrc;
  /** Where the film is now, when something other than this player shows it. */
  position?: () => number;
  pause: () => void;
  resume: () => void;
  /** It plays over there now, so it ends here. */
  onSent: () => void;
};

/**
 * Finds the Harbors on the Wi-Fi and moves what plays here to one of them. The first time, that
 * one shows a code to type here.
 */
export function useSendToHarbor(options: SendToHarborOptions) {
  const live = useRef(options);
  live.current = options;
  const [harbors, setHarbors] = useState<Harbor[]>([]);
  const [looking, setLooking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<Harbor | null>(null);
  const [asksCode, setAsksCode] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const turn = useRef(0);
  const sending = useRef(false);

  const look = useCallback(() => {
    const mine = ++turn.current;
    setLooking(true);
    setProblem(null);
    void harborSender
      .find()
      .catch(() => [])
      .then((found) => {
        if (mine !== turn.current) return;
        setHarbors(found);
        setLooking(false);
      });
  }, []);
  useEffect(look, [look]);

  const askCode = async (harbor: Harbor, why: string | null) => {
    const asked = await harborSender.askCode(harbor);
    setAsksCode(asked.ok);
    setProblem(asked.ok ? why : asked.message);
  };

  const send = async (harbor: Harbor, title: HarborPlay) => {
    const playing = readRemotePlayback()?.snap.status === "playing";
    live.current.pause();
    const sent = await harborSender.play(harbor, title);
    const now = readRemotePlayback();
    const same = now?.src?.meta.id === live.current.src.meta.id;
    if (sent.ok) {
      if (same) live.current.onSent();
      return;
    }
    if (playing && same) live.current.resume();
    if (sent.problem === "pair") return askCode(harbor, sent.message);
    setAsksCode(false);
    setProblem(sent.message);
  };

  const title = () =>
    harborPlay(live.current.src, live.current.position?.() ?? getPlaybackPosition());

  /** One thing at a time: a second press while waiting does nothing. */
  const alone = async (work: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const pick = (harbor: Harbor) =>
    alone(async () => {
      const what = title();
      if (!what) return;
      setTarget(harbor);
      setProblem(null);
      if (harborSender.paired(harbor)) await send(harbor, what);
      else await askCode(harbor, null);
    });

  const enterCode = (code: string) =>
    alone(async () => {
      const what = title();
      if (!what || !target) return;
      const given: HarborResult = await harborSender.enterCode(target, code);
      if (!given.ok) {
        setProblem(given.message);
        if (given.problem !== "code") setAsksCode(false);
        return;
      }
      setProblem(null);
      setAsksCode(false);
      await send(target, what);
    });

  const back = () => {
    setAsksCode(false);
    setProblem(null);
  };

  return { harbors, looking, busy, target, asksCode, problem, look, pick, enterCode, back };
}

/** What another Harbor is, under its name. */
export const HARBOR_KINDS = {
  appletv: "Apple TV",
  googletv: "Google TV",
  mac: "Computer",
  iphone: "iPhone",
} as const;
