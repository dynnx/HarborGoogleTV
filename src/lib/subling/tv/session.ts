import { useEffect, useRef } from "react";
import { subling, useSublingEngine } from "./engine";
import { SUBLING_LANGUAGES, sublingTvOf, type SublingTv } from "./config";

type Update = (patch: { sublingTv: SublingTv }) => void;
type Stored = { sublingTv?: Partial<SublingTv> };

/**
 * The engine, with the languages in step. They are part of what Subling syncs, so while it is
 * connected another device's choice wins, unless one was just made here.
 */
export function useSublingSession(
  needed: boolean,
  settings: Stored,
  update: Update,
  /** Another value looks at the languages again, as after signing in. */
  look = 0,
): void {
  useSublingEngine(needed);
  const { learning, native, changed } = sublingTvOf(settings);
  const latest = useRef({ settings, update });
  latest.current = { settings, update };

  useEffect(() => {
    if (!needed) return;
    let live = true;
    const save = (patch: Partial<SublingTv>) =>
      latest.current.update({
        sublingTv: { ...sublingTvOf(latest.current.settings), ...patch },
      });
    const settle = async () => {
      const theirs = await subling.languages();
      if (!live || (theirs.target === learning && theirs.native === native)) {
        if (live && changed) save({ changed: false });
        return;
      }
      const { connected } = await subling.sync.status();
      if (!live) return;
      const known = [theirs.target, theirs.native].every((l) => SUBLING_LANGUAGES.includes(l));
      if (connected && !changed && known) {
        save({ learning: theirs.target, native: theirs.native });
        return;
      }
      await subling.configure(learning, native);
      if (live && changed) save({ changed: false });
    };
    void settle().catch(() => {});
    return () => {
      live = false;
    };
  }, [needed, learning, native, changed, look]);

  useEffect(() => {
    if (!needed) return;
    let live = true;
    void subling.sync
      .start()
      .then(async (pulled) => {
        if (!pulled || !live) return;
        const now = sublingTvOf(latest.current.settings);
        const theirs = await subling.languages();
        if (!live || now.changed || !SUBLING_LANGUAGES.includes(theirs.target)) return;
        if (theirs.target === now.learning && theirs.native === now.native) return;
        latest.current.update({
          sublingTv: { ...now, learning: theirs.target, native: theirs.native },
        });
      })
      .catch(() => {});
    const leave = () => void subling.sync.leave().catch(() => {});
    const hidden = () => document.visibilityState === "hidden" && leave();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", hidden);
      leave();
    };
  }, [needed]);
}

// What the viewer asks for in the panel reaches the player's layer through here.
let asked = false;
let before: { id: string | null } | null = null;

/** The viewer turned Subling on or changed the language: its subtitles may replace their choice. */
export const askForSublingTrack = () => {
  asked = true;
};
export const takeSublingAsk = () => {
  const was = asked;
  asked = false;
  return was;
};

/** The subtitles that were on before Subling picked its own, to put back when it is turned off. */
export const rememberTrackBefore = (id: string | null) => {
  before ??= { id };
};
export const takeTrackBefore = () => {
  const was = before;
  before = null;
  return was;
};
