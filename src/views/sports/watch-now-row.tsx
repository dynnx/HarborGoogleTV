import { useEffect, useMemo, useState } from "react";
import { Play } from "@/components/icons/play-filled";
import { useT } from "@/lib/i18n";
import { getLeagueLabel, type SportsGame } from "@/lib/sports/espn";
import { hubLeague } from "@/lib/sports/hub-data";
import { findWatchableGames, gamesToWatch, type WatchableGame } from "@/lib/sports/watch-now";
import { EventLogo, useEventDate } from "./hub-cards";
import { useAttachments } from "./source-store";
import { SportsRail } from "./sports-rail";
import { fixtureLabelOf, useChannelPlayer, useWatchGame } from "./watch-flow";
import { useSportsChannelIndex } from "./watch-sources";
import "./home-rows.css";

/** Live and about-to-start games the viewer's own Live TV channels should be showing. */
export function WatchNowRow({ games, active }: { games: SportsGame[]; active: boolean }) {
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setMinute((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, [active]);
  const due = useMemo(() => gamesToWatch(games), [games, minute]);
  // The channel index reads every playlist, so it is only built when a game could use it.
  return active && due.length ? <MatchedGames games={due} /> : null;
}

function MatchedGames({ games }: { games: SportsGame[] }) {
  const t = useT();
  const date = useEventDate();
  const index = useSportsChannelIndex();
  const attachments = useAttachments();
  const watchGame = useWatchGame(index);
  const playChannel = useChannelPlayer();
  const [found, setFound] = useState<WatchableGame[]>([]);
  useEffect(() => {
    if (!index.channels.length) return;
    const controller = new AbortController();
    findWatchableGames(games, index, attachments.channels, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setFound(next);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [games, index, attachments.channels]);
  const current = found.filter((item) => games.some((game) => game.id === item.game.id));
  if (!current.length) return null;
  return (
    <SportsRail
      title={t("Watch now")}
      description={t("Games your own Live TV channels should be showing.")}
      count={current.length}
    >
      {current.map(({ game, match }) => {
        const league = hubLeague(game.league);
        const sides = game.away.name ? [game.away, game.home] : [game.home];
        return (
          <button
            key={`${game.league}:${game.id}`}
            type="button"
            className="sh-watch-card"
            onClick={() => {
              if (!watchGame(game)) playChannel(match.channel, fixtureLabelOf(game));
            }}
            aria-label={`${t("Watch")} · ${fixtureLabelOf(game)} · ${match.label}`}
          >
            <span className="sh-card-meta">
              <span>{league ? getLeagueLabel(league) : game.league}</span>
              <span className={game.state === "in" ? "sh-live" : ""}>
                {game.state === "in" ? t("Live") : date(game.startMs, true)}
              </span>
            </span>
            <span className="sh-watch-sides">
              {sides.map((side) => (
                <span key={side.id || side.name}>
                  <EventLogo side={side} fallback={league?.logo} sport={league?.group} />
                  <strong>{side.name}</strong>
                  {game.state === "in" && <b>{side.score}</b>}
                </span>
              ))}
            </span>
            <span className="sh-watch-channel">
              <Play size={14} />
              <strong>{match.label || match.channel.name}</strong>
              <small>
                {match.tier === "exact"
                  ? t("Showing this game")
                  : match.reasons.some((reason) => reason.kind === "listing")
                    ? t("Listed for this game")
                    : t("Usually carries it")}
              </small>
            </span>
          </button>
        );
      })}
    </SportsRail>
  );
}
