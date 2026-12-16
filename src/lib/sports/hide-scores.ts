import { useCallback, useMemo, useSyncExternalStore } from "react";
import { loadStoredSettings } from "@/lib/settings/load";
import { useSettings } from "@/lib/settings";
import type { SportsGame, SportsSide } from "./espn-types";
import { gameKey } from "./hub-cache";

/** What stands where a covered score would be. */
export const COVERED_SCORE = "•";

// Asking to see a score counts until the app is closed, not for good.
let revealed: ReadonlySet<string> = new Set();
const subs = new Set<() => void>();

const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
};
const snapshot = () => revealed;

export function revealScore(key: string): void {
  if (revealed.has(key)) return;
  revealed = new Set(revealed).add(key);
  for (const cb of subs) cb();
}

/** For code outside React, such as notifications. */
export function scoresAreHidden(): boolean {
  return loadStoredSettings().sportsHideScores === true;
}

function coverSide(side: SportsSide): SportsSide {
  return {
    ...side,
    score: COVERED_SCORE,
    winner: false,
    periods: undefined,
    currentPoint: undefined,
    serving: undefined,
  };
}

const covered = new WeakMap<SportsGame, SportsGame>();
const originals = new WeakMap<SportsGame, SportsGame>();

/**
 * The game without its score, winner or running order. Pages read the copy, so a page that
 * was never told about this setting cannot give a result away.
 */
export function coverScore<T extends SportsGame>(game: T): T {
  if (game.state === "pre" || game.scoreCovered) return game;
  const held = covered.get(game);
  if (held) return held as T;
  const next = {
    ...game,
    home: coverSide(game.home),
    away: coverSide(game.away),
    field: undefined,
    detail: game.state === "post" ? "" : game.detail,
    scoreCovered: true as const,
  };
  covered.set(game, next);
  originals.set(next, game);
  return next as T;
}

export function coverScores(
  games: SportsGame[],
  hidden: boolean,
  shown: ReadonlySet<string> = revealed,
): SportsGame[] {
  if (!hidden) return games;
  let changed = false;
  const next = games.map((game) => {
    if (shown.has(gameKey(game))) return game;
    const cover = coverScore(game);
    if (cover !== game) changed = true;
    return cover;
  });
  return changed ? next : games;
}

/** Covers the scores of a list while "Hide scores until I ask" is on. */
export function useCoveredScores(games: SportsGame[]): SportsGame[] {
  const { settings } = useSettings();
  const shown = useSyncExternalStore(subscribe, snapshot, snapshot);
  const hidden = settings.sportsHideScores;
  return useMemo(() => coverScores(games, hidden, shown), [games, hidden, shown]);
}

/** One game on its own page: covered until its score is asked for, then as it really is. */
export function useGameCover(game: SportsGame): {
  game: SportsGame;
  covered: boolean;
  reveal: () => void;
} {
  const { covered: hide, reveal } = useScoreCover(gameKey(game));
  const real = originals.get(game) ?? game;
  const shown = hide ? coverScore(real) : real;
  return { game: shown, covered: shown.scoreCovered === true, reveal };
}

/** Whether the score under `key` is covered right now, and the way to see it. */
export function useScoreCover(key: string): { covered: boolean; reveal: () => void } {
  const { settings } = useSettings();
  const shown = useSyncExternalStore(subscribe, snapshot, snapshot);
  const reveal = useCallback(() => revealScore(key), [key]);
  return { covered: settings.sportsHideScores && !shown.has(key), reveal };
}
