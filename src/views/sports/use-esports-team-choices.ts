import { useEffect, useMemo, useState } from "react";
import { fetchEsportsFeed, type EsportsGameId, type EsportsMatch } from "@/lib/sports/esports-feeds";
import {
  fetchPowerRanking,
  POWER_RANKED_GAMES,
  type PowerRankedGame,
  type PowerRankedTeam,
} from "@/lib/sports/esports-power-rankings";
import { esportsTeamChoices } from "@/lib/sports/esports-team-picks";

/** Teams to offer for one game. Either source may fail; the other, or the known names, still show. */
export function useEsportsTeamChoices(game: EsportsGameId | undefined) {
  const [found, setFound] = useState<{
    game?: EsportsGameId;
    ranked: PowerRankedTeam[];
    matches: EsportsMatch[];
    pending: number;
  }>({ ranked: [], matches: [], pending: 0 });
  useEffect(() => {
    if (!game) return;
    const controller = new AbortController();
    const ranks = POWER_RANKED_GAMES.includes(game as PowerRankedGame);
    setFound({ game, ranked: [], matches: [], pending: ranks ? 2 : 1 });
    const settle = (part: { ranked?: PowerRankedTeam[]; matches?: EsportsMatch[] }) => {
      if (!controller.signal.aborted)
        setFound((prev) => ({ ...prev, ...part, pending: prev.pending - 1 }));
    };
    if (ranks)
      fetchPowerRanking(game as PowerRankedGame).then(
        (ranking) => settle({ ranked: ranking.teams }),
        () => settle({}),
      );
    fetchEsportsFeed(game, { signal: controller.signal }).then(
      (feed) => settle({ matches: feed.matches }),
      () => settle({}),
    );
    return () => controller.abort();
  }, [game]);
  const teams = useMemo(
    () =>
      game
        ? found.game === game
          ? esportsTeamChoices(game, found.ranked, found.matches)
          : esportsTeamChoices(game, [], [])
        : [],
    [game, found],
  );
  return { teams, loading: found.game !== game || found.pending > 0 };
}
